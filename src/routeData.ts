import { markdownCopyPath } from './lib/markdownCopy';
import { defineRouteMiddleware } from '@astrojs/starlight/route-data';
import { basePath, getLocale, hasBlog, hasOwnVersion, langOf, locales, t, type Locale } from './i18n';

const blogIndexPath = /^\/blog(?:\/(\d+))?\/?$/;

interface SidebarEntry {
	type: string;
	href?: string;
	entries?: SidebarEntry[];
}

/**
 * starlight-blog links its RSS feed in the sidebar of every language. Only the languages with
 * translated posts have a feed of their own, the others use the English one.
 */
function fixFeedLinks(entries: SidebarEntry[]) {
	for (const entry of entries) {
		if (entry.type === 'group' && entry.entries) fixFeedLinks(entry.entries);
		if (entry.type !== 'link' || !entry.href) continue;
		const locale = getLocale(entry.href);
		if (locale !== 'en' && !hasBlog(locale) && basePath(entry.href) === '/blog/rss.xml') entry.href = '/blog/rss.xml';
	}
}

interface HeadTag {
	tag: string;
	attrs?: Record<string, string | boolean | undefined>;
}

/**
 * Starlight builds every page for every language and fills the gaps with the English text. Such a
 * copy names the English page as canonical, and `hreflang` lists only the languages that have
 * their own text, so search engines do not index the same English page once per language.
 */
function pointCopiesAtEnglish(head: HeadTag[], pathname: string, site: URL | undefined) {
	const path = basePath(pathname);
	const versions = (['en', ...locales] as Locale[]).filter((locale) => hasOwnVersion(locale, path));
	const langs = new Set(versions.length > 1 ? versions.map(langOf) : []);
	const isCopy = !versions.includes(getLocale(pathname));
	const english = site && new URL(path, site).href;

	for (let index = head.length - 1; index >= 0; index--) {
		const { tag, attrs } = head[index];
		if (tag === 'link' && attrs?.rel === 'alternate' && typeof attrs.hreflang === 'string') {
			if (!langs.has(attrs.hreflang) && !(attrs.hreflang === 'x-default' && langs.size > 0)) head.splice(index, 1);
		} else if (isCopy && english && tag === 'link' && attrs?.rel === 'canonical') {
			attrs.href = english;
		} else if (isCopy && english && tag === 'meta' && attrs?.property === 'og:url') {
			attrs.content = english;
		}
	}
}

export const onRequest = defineRouteMiddleware(async (context, next) => {
	await next();

	fixFeedLinks(context.locals.starlightRoute.sidebar as SidebarEntry[]);
	pointCopiesAtEnglish(context.locals.starlightRoute.head as HeadTag[], context.url.pathname, context.site);

	const locale = getLocale(context.url.pathname);
	const markdown = locale === 'en' ? markdownCopyPath(context.url.pathname) : undefined;
	if (markdown) context.locals.starlightRoute.head.push({ tag: 'link', attrs: { rel: 'alternate', type: 'text/markdown', href: markdown }, content: '' });
	const match = basePath(context.url.pathname).match(blogIndexPath);
	if (!match) return;

	const pageNumber = match[1];
	const blogIndexTitle = t(locale, 'blog.index.title');
	const pageTitle = pageNumber
		? t(locale, 'blog.index.titlePaged', { title: blogIndexTitle, page: pageNumber })
		: blogIndexTitle;
	const { head, entry } = context.locals.starlightRoute;

	for (const tag of head) {
		if (tag.tag === 'title') {
			tag.content = tag.content?.replace(entry.data.title, pageTitle);
		} else if (tag.tag === 'meta' && tag.attrs?.property === 'og:title') {
			tag.attrs.content = pageTitle;
		} else if (tag.tag === 'meta' && tag.attrs?.property === 'og:type') {
			tag.attrs.content = 'website';
		}
	}

	const description = t(locale, 'blog.index.description');
	head.push(
		{ tag: 'meta', attrs: { name: 'description', content: description }, content: '' },
		{ tag: 'meta', attrs: { property: 'og:description', content: description }, content: '' },
	);
});
