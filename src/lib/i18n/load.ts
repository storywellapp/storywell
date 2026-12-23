import type { Words } from './say.ts';

/** One piece of the program for each language, so a browser fetches only the one it shows. */
const FILES = import.meta.glob<Words>('./words/*.json', { import: 'default' });

export const KNOWN = Object.keys(FILES).map((path) => path.slice('./words/'.length, -'.json'.length));

export async function loadWords(lang: string): Promise<Words> {
	return (await FILES[`./words/${lang}.json`]?.()) ?? {};
}
