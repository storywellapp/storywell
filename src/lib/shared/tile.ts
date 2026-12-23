/**
 * The face of an item that has no picture: a drawing of the sort of thing it is,
 * in one of the look's four colors. The same item always gets the same drawing.
 */
export type TileArt = 'sound' | 'paper' | 'film' | 'picture' | 'map' | 'thing';

const ART: Record<string, TileArt> = {
	'oral-history': 'sound',
	audio: 'sound',
	music: 'sound',
	video: 'film',
	photograph: 'picture',
	print: 'picture',
	'contact-sheet': 'picture',
	album: 'picture',
	artwork: 'picture',
	poster: 'picture',
	chart: 'picture',
	map: 'map',
	object: 'thing',
	sculpture: 'thing',
	textile: 'thing',
	other: 'thing'
};
/** Width over height, so a row of mixed things still looks like a row of different things. */
const SHAPE: Record<TileArt, number> = { sound: 1.45, paper: 0.8, film: 1.5, picture: 1.2, map: 1.2, thing: 1 };

/** A whole number from some words, the same every time. */
export function seedOf(words: string): number {
	let seed = 2166136261;
	for (const letter of words) seed = Math.imul(seed ^ letter.codePointAt(0)!, 16777619);
	return seed >>> 0;
}

/** Numbers between 0 and 1 that follow from the seed. */
export function steps(seed: number, count: number): number[] {
	let at = seed || 1;
	return Array.from({ length: count }, () => {
		at = Math.imul(at ^ (at >>> 15), 2246822507) + 0x6d2b79f5;
		at ^= at >>> 13;
		return ((at >>> 0) % 1000) / 1000;
	});
}

export function tile(kind: string, words: string) {
	const art = ART[kind] ?? 'paper';
	const seed = seedOf(`${words}${kind}`);
	return { art, tone: (seed % 4) + 1, shape: SHAPE[art], numbers: steps(seed, 40) };
}

/** Whether the picture of a thing is most likely the picture of a page, which is upright and read from the top. */
export const isPage = (kind: string, words = '') => ['paper', 'sound'].includes(tile(kind, words).art);

/** How wide a thing is for its height, for a picture whose own size is not known: a page stands upright, a photograph lies flat. */
export function pictureShape(kind: string, words: string, thumb: string | null): number {
	const drawn = tile(kind, words);
	return thumb ? (isPage(kind, words) ? 0.78 : 1.25) : drawn.shape;
}
