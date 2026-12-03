const latestReleaseApiUrl = 'https://api.github.com/repos/KSP2Redux/Redux/releases/latest';

/** `v0.2.8.5.103184` -> `0.2.8.5`: the tag without the `v` and the build number. */
export function stableVersion(tag: string): string | undefined {
	return /^v?(\d+\.\d+\.\d+\.\d+)(?:\.\d+)?$/.exec(tag)?.[1];
}

/**
 * The version of the release GitHub marks as latest. Snapshots are prereleases and never are.
 * Returns `undefined` when GitHub is unreachable or rate-limited, or the tag has another shape.
 */
export async function fetchLatestStableVersion(token?: string): Promise<string | undefined> {
	try {
		const response = await fetch(latestReleaseApiUrl, {
			headers: {
				Accept: 'application/vnd.github+json',
				...(token ? { Authorization: `Bearer ${token}` } : {}),
			},
		});
		if (!response.ok) return undefined;
		return stableVersion((await response.json()).tag_name);
	} catch {
		return undefined;
	}
}
