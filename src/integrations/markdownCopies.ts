import type { AstroIntegration } from 'astro';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import TurndownService from 'turndown';
import { localeFromPath, type LocaleKey } from '../i18n/locales.ts';
import { llmsIndex, markdownCopyPath, markdownDocument, orderPages, pageTitle, type MarkdownPage } from '../lib/markdownCopy.ts';

interface Options {
	siteName: string;
	/** The translated languages. Their pages get no Markdown copy. */
	locales: readonly LocaleKey[];
}

const unescapeHtml = (text: string) =>
	text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function converter(site: string) {
	const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
	const hasClass = (node: any, name: string) => typeof node.getAttribute === 'function' && (node.getAttribute('class') ?? '').split(/\s+/).includes(name);
	const absolute = (href: string) => (href.startsWith('/') && !href.startsWith('//') ? `${site}${href}` : href);

	turndown.keep(['table']);
	// Controls, icons and Starlight's page furniture carry no text of the page itself.
	turndown.remove(['script', 'style', 'svg', 'button', 'footer', 'nav', 'figcaption', 'link']);
	// A rule and not `remove`, which loses to the built-in rules for paragraphs and links.
	// Code blocks sit in a <figure class="not-content"> and must stay.
	turndown.addRule('furniture', {
		filter: (node: any) =>
			node.nodeName !== 'FIGURE' && ['sl-anchor-link', 'sr-only', 'not-content', 'starlight-aside__title', 'copy', 'post-footer'].some((name) => hasClass(node, name)),
		replacement: () => '',
	});

	turndown.addRule('codeBlock', {
		filter: (node: any) => node.nodeName === 'PRE',
		replacement: (_content: string, node: any) => {
			const lines = [...node.querySelectorAll('.ec-line')].map((line: any) => line.textContent);
			const code = lines.length > 0 ? lines.join('\n') : node.textContent;
			return `\n\n\`\`\`${node.getAttribute('data-language') ?? ''}\n${code.replace(/\n+$/, '')}\n\`\`\`\n\n`;
		},
	});
	turndown.addRule('aside', {
		filter: (node: any) => node.nodeName === 'ASIDE',
		replacement: (content: string, node: any) => {
			const label = node.getAttribute('aria-label');
			return `\n\n${`${label ? `**${label}**\n\n` : ''}${content.trim()}`.replace(/^/gm, '> ')}\n\n`;
		},
	});
	turndown.addRule('faqQuestion', {
		filter: (node: any) => node.nodeName === 'SUMMARY',
		replacement: (content: string) => `\n\n### ${content.trim()}\n\n`,
	});
	turndown.addRule('video', {
		filter: (node: any) => node.nodeName === 'IFRAME',
		replacement: (_content: string, node: any) => {
			const id = /youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/.exec(node.getAttribute('src') ?? '')?.[1];
			const title = node.getAttribute('title') || 'Video';
			return id ? `\n\n[${title}](https://www.youtube.com/watch?v=${id})\n\n` : '';
		},
	});
	turndown.addRule('link', {
		filter: (node: any) => node.nodeName === 'A' && node.getAttribute('href'),
		replacement: (content: string, node: any) => {
			const href = absolute(node.getAttribute('href'));
			const heading = node.querySelector('h2, h3, h4')?.textContent.trim();
			const text = content.replace(/^#+ /gm, '').trim().replace(/\s*\n\s*/g, ' ');
			if (!text) return '';
			if (!heading) return `[${text}](${href})`;
			// A card: a whole block with its own heading inside one link.
			const rest = text.replace(heading, '').replace(/\s+/g, ' ').trim();
			return `\n\n- [${heading}](${href})${rest ? `: ${rest}` : ''}\n\n`;
		},
	});
	turndown.addRule('image', {
		filter: 'img',
		replacement: (_content: string, node: any) => {
			const alt = node.getAttribute('alt') ?? '';
			const src = node.getAttribute('src');
			return src && alt ? `![${alt}](${absolute(src)})` : '';
		},
	});
	return turndown;
}

function readPage(html: string, url: string, markdownUrl: string, siteName: string, turndown: TurndownService): MarkdownPage | undefined {
	const main = /<main[^>]*>([\s\S]*)<\/main>/.exec(html)?.[1];
	if (!main) return undefined;
	const head = html.slice(0, html.indexOf('</head>'));
	const meta = (pattern: RegExp) => unescapeHtml(pattern.exec(head)?.[1] ?? '');
	const title = pageTitle(meta(/<title>([\s\S]*?)<\/title>/), siteName);
	// The page title is repeated as the first heading of the document, so the one in the page goes.
	const markdown = turndown.turndown(main.replace(/<h1[\s\S]*?<\/h1>/, '')).replace(/\n{3,}/g, '\n\n').replace(/\)\[/g, ') [');
	return {
		url,
		markdownUrl,
		title,
		description: meta(/<meta name="description" content="([^"]*)"/),
		date: /"@type":"BlogPosting","datePublished":"([^"]+)"/.exec(html)?.[1],
		markdown,
	};
}

/**
 * Publishes every English page a second time as Markdown (`/faq/` as `/faq.md`), plus `/llms.txt`
 * with links to them and `/llms-full.txt` with all of them in one file. The Markdown is made from
 * the built HTML, so it also covers the pages whose text lives in the string catalogs and never
 * differs from what the site shows.
 */
export function markdownCopies({ siteName, locales }: Options): AstroIntegration {
	let site = '';
	return {
		name: 'markdown-copies',
		hooks: {
			'astro:config:done': ({ config }) => {
				site = (config.site ?? '').replace(/\/$/, '');
			},
			'astro:build:done': ({ dir, pages, logger }) => {
				const out = fileURLToPath(dir);
				const turndown = converter(site);
				const copies: MarkdownPage[] = [];
				for (const { pathname } of pages) {
					const path = `/${pathname}`;
					const markdownPath = localeFromPath(path, locales) === 'en' ? markdownCopyPath(path) : undefined;
					if (!markdownPath) continue;
					let html: string;
					try {
						html = readFileSync(`${out}${pathname}index.html`.replace(/^(.*[^/])index\.html$/, '$1/index.html'), 'utf8');
					} catch {
						continue;
					}
					const page = readPage(html, `${site}${path === '/' ? '/' : path.replace(/\/?$/, '/')}`, `${site}${markdownPath}`, siteName, turndown);
					if (!page) continue;
					copies.push(page);
					mkdirSync(dirname(`${out}${markdownPath}`), { recursive: true });
					writeFileSync(`${out}${markdownPath}`, markdownDocument(page));
				}

				const home = copies.find((page) => page.url === `${site}/`);
				const { start, guides, posts } = orderPages(copies);
				writeFileSync(`${out}llms.txt`, llmsIndex(siteName, home?.description ?? '', copies, `${site}/llms-full.txt`));
				writeFileSync(`${out}llms-full.txt`, [...start, ...guides, ...posts].map(markdownDocument).join('\n---\n\n'));
				logger.info(`${copies.length} Markdown copies, llms.txt and llms-full.txt written.`);
			},
		},
	};
}
