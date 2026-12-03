const releasesApiUrl = 'https://api.github.com/repos/KSP2Redux/Redux/releases';

export interface GitHubRelease {
	tag_name: string;
	name: string | null;
	published_at: string;
	body: string | null;
}

/**
 * Every release of the game, stable ones and snapshots. Returns `undefined` instead of throwing
 * when GitHub is unreachable or rate-limited.
 */
export async function fetchReleases(token?: string): Promise<GitHubRelease[] | undefined> {
	const releases: GitHubRelease[] = [];
	try {
		for (let page = 1; ; page++) {
			const response = await fetch(`${releasesApiUrl}?per_page=100&page=${page}`, {
				headers: {
					Accept: 'application/vnd.github+json',
					...(token ? { Authorization: `Bearer ${token}` } : {}),
				},
			});
			if (!response.ok) return undefined;
			const batch: GitHubRelease[] = await response.json();
			releases.push(...batch);
			if (batch.length < 100) return releases;
		}
	} catch {
		return undefined;
	}
}

/**
 * Rendered release notes, made to sit under a "Full changelog" heading in a blog post: the title
 * and the introduction go, since the post has its own, and every heading moves one level down.
 * Notes without sections keep everything but the title.
 */
export function changelogHtml(notesHtml: string): string {
	const firstSection = notesHtml.search(/<h2[\s>]/);
	const body = firstSection === -1 ? notesHtml.replace(/<h1[\s>][\s\S]*?<\/h1>/, '') : notesHtml.slice(firstSection);
	return body.replace(/<(\/?)h([1-5])(?=[\s>])/g, (_, slash, level) => `<${slash}h${Number(level) + 1}`).trim();
}

export interface ChangeCounts {
	bugFixCount: number;
	performanceCount: number;
}

/**
 * Counts the changes in a set of release notes: list items that start with "Fixed" or "Fix", and
 * list items under a heading that names performance. Each distinct text counts once, so a stable
 * release that repeats what the snapshots before it listed does not count twice.
 */
export function countChanges(notes: Iterable<string>): ChangeCounts {
	const fixes = new Set<string>();
	const performance = new Set<string>();
	for (const text of notes) {
		const lines = text.split(/\r?\n/);
		let underPerformance = false;
		lines.forEach((line, index) => {
			// Sections are level 1 or 2, written as `# Performance` or underlined, depending on the release.
			const atx = /^#{1,2}\s+(.*)/.exec(line)?.[1];
			const setext = /^(?:-{3,}|={3,})\s*$/.test(lines[index + 1] ?? '') && line.trim() ? line : undefined;
			const heading = atx ?? setext;
			if (heading !== undefined) underPerformance = /performance/i.test(heading);
			const item = /^\s*[-*]\s+(.+)/.exec(line)?.[1].trim().replace(/\s+/g, ' ').toLowerCase();
			if (!item) return;
			if (/^fix(ed)?\b/.test(item)) fixes.add(item);
			if (underPerformance) performance.add(item);
		});
	}
	return { bugFixCount: fixes.size, performanceCount: performance.size };
}
