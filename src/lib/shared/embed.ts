/** Which other websites may show a collection's public material. */
export function readEmbedSites(value: string | null | undefined): string[] {
	try {
		const parsed: unknown = JSON.parse(value ?? '[]');
		return Array.isArray(parsed) ? parsed.filter((site): site is string => typeof site === 'string') : [];
	} catch {
		return [];
	}
}
