// Pure module: the build integration, the page head and the tests all import it.

const excluded = /^\/(?:404|admin|privacy-policy|terms-of-service)(?:\/|$)|^\/blog\/(?:\d+|authors)(?:\/|$)|^\/blog\/?$/;

/**
 * Where the Markdown copy of an English page is published, or `undefined` for a page that has none:
 * the blog index and author pages, the legal pages and the 404 page. Translated pages have none
 * either, which is for the caller to check. `/blog/beta-6/` gives `/blog/beta-6.md` and `/` gives
 * `/index.md`.
 */
export function markdownCopyPath(pathname: string): string | undefined {
	const path = pathname.replace(/\/+$/, '');
	if (excluded.test(`${path}/`)) return undefined;
	return path === '' ? '/index.md' : `${path}.md`;
}

/** `Title | KSP2 Redux` -> `Title`. The home page title is the site name itself and stays. */
export function pageTitle(documentTitle: string, siteName: string): string {
	return documentTitle.endsWith(` | ${siteName}`) ? documentTitle.slice(0, -` | ${siteName}`.length) : documentTitle;
}

export interface MarkdownPage {
	/** Canonical URL of the HTML page. */
	url: string;
	/** URL of the Markdown copy. */
	markdownUrl: string;
	title: string;
	description: string;
	/** ISO date, for blog posts. */
	date?: string;
	markdown: string;
}

const isBlogPost = (page: MarkdownPage) => page.date !== undefined;
const isGuide = (page: MarkdownPage) => /\/guides(?:\/|$)/.test(new URL(page.url).pathname);

/** Start pages first, then guides, then blog posts with the newest first. */
export function orderPages(pages: readonly MarkdownPage[]): { start: MarkdownPage[]; guides: MarkdownPage[]; posts: MarkdownPage[] } {
	const byUrl = (a: MarkdownPage, b: MarkdownPage) => a.url.localeCompare(b.url);
	return {
		start: pages.filter((page) => !isBlogPost(page) && !isGuide(page)).sort(byUrl),
		guides: pages.filter((page) => !isBlogPost(page) && isGuide(page)).sort(byUrl),
		posts: pages.filter(isBlogPost).sort((a, b) => b.date!.localeCompare(a.date!) || byUrl(a, b)),
	};
}

const listItem = (page: MarkdownPage) =>
	`- [${page.title}](${page.markdownUrl})${page.description ? `: ${page.description}` : ''}${page.date ? ` (${page.date.slice(0, 10)})` : ''}`;

/** The index in the llms.txt format: a title, a summary and link lists, see https://llmstxt.org. */
export function llmsIndex(siteName: string, summary: string, pages: readonly MarkdownPage[], fullTextUrl: string): string {
	const { start, guides, posts } = orderPages(pages);
	const section = (heading: string, items: MarkdownPage[]) => (items.length > 0 ? [`## ${heading}`, '', ...items.map(listItem), ''] : []);
	return [
		`# ${siteName}`,
		'',
		`> ${summary}`,
		'',
		'Every page below is plain Markdown. The same pages are published as HTML at the same address without `.md`.',
		'',
		...section('Start here', start),
		...section('Guides', guides),
		...section('Blog and release notes', posts),
		'## Optional',
		'',
		`- [Full text of every page above](${fullTextUrl})`,
		'',
	].join('\n');
}

/** One page as a Markdown document, with the address of the HTML page it was made from. */
export function markdownDocument(page: MarkdownPage): string {
	return [
		`# ${page.title}`,
		'',
		...(page.description ? [`> ${page.description}`, ''] : []),
		`Source: ${page.url}${page.date ? `\nPublished: ${page.date.slice(0, 10)}` : ''}`,
		'',
		page.markdown.trim(),
		'',
	].join('\n');
}
