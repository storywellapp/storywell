/** What the home page opens with, and the parts under it, in the order an owner chose. */

export const OPENINGS = {
	slides: ['One large picture', 'It fills the screen and changes every few seconds.'],
	wall: ['A wall of pictures', 'Several rows drift slowly past behind the name.'],
	split: ['Words beside a picture', 'The name on one side, one picture on the other.'],
	words: ['Words only', 'The name and a line about the archive, large.']
} as const;
export type Opening = keyof typeof OPENINGS;

export const PARTS = {
	find: ['Names and subjects to start from', 'Buttons for the names and subjects that turn up most.'],
	exhibits: ['Exhibits', 'The newest exhibits, with large covers.'],
	tours: ['Walking tours', 'Each tour with its picture, its length and its stops.'],
	newest: ['Newest items', 'What was added last.'],
	voices: ['Voices', 'A sentence from an interview. Visitors press play and hear it.'],
	collections: ['Collections', 'Every collection, with a few pictures from it.'],
	years: ['Years', 'A picture from each decade.'],
	today: ['This week in the past', 'Items dated the same week as today, in another year. It shows only when there are some.'],
	stories: ['Stories', 'The newest stories.'],
	words: ['Your own words', 'A heading, a few sentences and a button, such as how to visit or how to give.']
} as const;
export type FrontPart = keyof typeof PARTS;

export interface FrontPage {
	opening: Opening;
	/** Item numbers to show in the opening. Empty lets Storywell choose. */
	picks: string[];
	parts: { kind: FrontPart; on: boolean }[];
	words: { title: string; body: string; button: string; link: string };
}

const USUAL: FrontPart[] = ['find', 'exhibits', 'voices', 'newest', 'tours', 'collections', 'years', 'today', 'stories', 'words'];
const OFF: FrontPart[] = ['words'];

const has = (object: object, key: unknown): boolean => typeof key === 'string' && Object.hasOwn(object, key);
const words = (value: unknown, most: number) => (typeof value === 'string' ? value.trim().slice(0, most) : '');

/** An address on this site, or a whole one. Nothing else may become a link. */
export function safeLink(value: unknown): string {
	const link = words(value, 300);
	if (/^\/(?![/\\])/.test(link)) return link;
	if (/^(mailto|tel):[^\s]+$/i.test(link)) return link;
	try {
		const url = new URL(/^https?:/i.test(link) ? link : `https://${link}`);
		return link && url.hostname.includes('.') ? url.href : '';
	} catch {
		return '';
	}
}

/** Keeps what is known, once each, and puts any part it does not mention at the end. */
export function readFront(value: unknown): FrontPage {
	let raw: Record<string, unknown> = {};
	try {
		raw = (typeof value === 'string' ? JSON.parse(value) : value) ?? {};
	} catch {
		// Not a front page. The usual one is used.
	}
	const parts: FrontPage['parts'] = [];
	for (const part of Array.isArray(raw.parts) ? raw.parts : []) {
		if (part && has(PARTS, part.kind) && !parts.some((one) => one.kind === part.kind)) parts.push({ kind: part.kind, on: part.on === true });
	}
	for (const kind of USUAL) if (!parts.some((part) => part.kind === kind)) parts.push({ kind, on: !raw.parts && !OFF.includes(kind) });
	const own = (raw.words ?? {}) as Record<string, unknown>;
	return {
		opening: has(OPENINGS, raw.opening) ? (raw.opening as Opening) : 'slides',
		picks: (Array.isArray(raw.picks) ? raw.picks : []).filter((pick): pick is string => typeof pick === 'string' && /^[A-Z0-9-]{3,24}$/i.test(pick)).slice(0, 6),
		parts,
		words: { title: words(own.title, 120), body: words(own.body, 900), button: words(own.button, 60), link: safeLink(own.link) }
	};
}
