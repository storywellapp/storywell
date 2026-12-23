/**
 * Looks up the standard form of a subject or a name at the Library of Congress.
 * It happens only when a steward presses the button, and sends only the words
 * they typed. The page itself may not talk to other websites, so it goes
 * through here.
 */
export interface Term {
	label: string;
	uri: string;
	/** Other forms of the name, to tell two people apart. */
	also: string;
}

export type TermKind = 'subjects' | 'names';

const PLACE = 'https://id.loc.gov/authorities';
const PATIENCE = 6000;

/** The Library's own addresses for its terms, and nothing else, may be kept. */
export const isTermUri = (uri: string) => /^http:\/\/id\.loc\.gov\/authorities\/(subjects|names)\/[a-z]{1,3}\d{4,14}$/.test(uri);

/** Null when the Library did not answer. An empty list when it had nothing. */
export async function lookUpTerm(kind: TermKind, words: string, ask: typeof fetch = fetch): Promise<Term[] | null> {
	const query = new URLSearchParams({ q: words, count: '10', searchtype: 'keyword' });
	try {
		const answer = await ask(`${PLACE}/${kind}/suggest2?${query}`, { headers: { Accept: 'application/json', 'User-Agent': 'Storywell' }, signal: AbortSignal.timeout(PATIENCE), redirect: 'follow' });
		if (!answer.ok) return null;
		const { hits } = (await answer.json()) as { hits?: { aLabel?: unknown; suggestLabel?: unknown; uri?: unknown; more?: { variantLabels?: unknown } }[] };
		if (!Array.isArray(hits)) return null;
		return hits.flatMap((hit) => {
			const label = String(hit.aLabel || hit.suggestLabel || '').trim().slice(0, 200);
			const uri = String(hit.uri ?? '');
			const variants = Array.isArray(hit.more?.variantLabels) ? hit.more.variantLabels.map(String) : [];
			return label && isTermUri(uri) ? [{ label, uri, also: variants.slice(0, 2).join('; ').slice(0, 200) }] : [];
		});
	} catch {
		return null;
	}
}
