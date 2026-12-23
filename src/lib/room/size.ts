import { english, type Translate } from '../i18n/say.ts';

/**
 * How large things really are, and how large they hang. Sizes come from the
 * words in the Size field only where those words can be read for certain, and a
 * steward confirms them. Nothing here ever guesses.
 */

/** Millimeters. */
export interface Size {
	height: number;
	width: number;
}

const MM: Record<string, number> = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
const FRACTION: Record<string, string> = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅓': '1/3', '⅔': '2/3' };
const UNIT = '(millimet(?:er|re)s?|mm|centimet(?:er|re)s?|cms?|met(?:er|re)s?|m|inch(?:es)?|ins?|"|feet|foot|ft|\')';
const SIDE = '(height|high|h|width|wide|w|depth|deep|d)';
const ONE = new RegExp(`^(?:${SIDE}[.:]?\\s*)?(\\d+(?:\\.\\d+)?(?:\\s+\\d+/\\d+)?|\\d+/\\d+)\\s*(?:${UNIT}\\.?)?\\s*(?:\\(?${SIDE}\\)?\\.?)?$`);

function unitOf(word: string): number {
	if (word === '"' || word.startsWith('in')) return MM.in;
	if (word === "'" || word.startsWith('f')) return MM.ft;
	if (word.startsWith('mm') || word.startsWith('mil')) return MM.mm;
	return word.startsWith('c') ? MM.cm : MM.m;
}

function numberOf(words: string): number {
	return words.split(/\s+/).reduce((sum, part) => {
		const [top, under] = part.split('/').map(Number);
		return sum + (under === undefined ? top : top / under);
	}, 0);
}

function readPair(words: string): Size | null {
	const parts = words.split(/\s*x\s*/);
	if (parts.length < 2 || parts.length > 3) return null;
	const read = parts.map((part) => part.trim().match(ONE));
	if (read.some((match) => !match)) return null;
	// "8 x 10 in" gives its unit once, at the end. A number with no unit after that says nothing.
	const last = read.at(-1)![3];
	if (!last) return null;
	const sides = read.map((match) => ({ side: (match![1] ?? match![4] ?? '')[0] ?? '', mm: numberOf(match![2]) * unitOf(match![3] ?? last) }));
	if (read.some((match) => match![1] && match![4])) return null;
	let [height, width] = [sides[0].mm, sides[1].mm];
	if (sides.some(({ side }) => side)) {
		const named = (letter: string) => sides.filter(({ side }) => side === letter);
		if (named('h').length !== 1 || named('w').length !== 1) return null;
		[height, width] = [named('h')[0].mm, named('w')[0].mm];
	}
	const size = { height: Math.round(height), width: Math.round(width) };
	return isSize(size) ? size : null;
}

export const isSize = (size: { height: unknown; width: unknown }): size is Size =>
	[size.height, size.width].every((side) => Number.isInteger(side) && (side as number) >= 1 && (side as number) <= 100000);

/**
 * Height, then width, from words such as "8 x 10 in" or "20.3 × 25.4 cm". Null
 * unless it is certain: a number with no unit, a rough size, a single side or
 * two sizes that differ are left for a person to read.
 */
export function readSize(text: string): Size | null {
	const words = text
		.toLowerCase()
		.replace(/[½¼¾⅛⅜⅝⅞⅓⅔]/g, (mark) => ` ${FRACTION[mark]}`)
		.replace(/[×✕]|\bby\b/g, 'x')
		.replace(/[“”″]|''/g, '"')
		.replace(/[‘’′]/g, "'")
		.replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2')
		.replace(/\s+/g, ' ')
		.trim();
	if (!words || /\d,\d/.test(words)) return null;
	const read = words
		.split(/[;()\n]|\s\/\s/)
		.map((part) => part.trim().replace(/^[a-z ]+:\s*/, ''))
		.filter((part) => part && part !== '.')
		.map(readPair);
	const [first] = read;
	if (!first || read.some((size) => !size || apart(size.height, first.height) > 0.03 || apart(size.width, first.width) > 0.03)) return null;
	return first;
}

const apart = (a: number, b: number) => Math.abs(Math.log(a / b));

/** Whether a size and the scan's own shape cannot both be right. `swapped` when height and width look the wrong way round. */
export function disagrees(size: Size, scan: { width: number | null; height: number | null } | null): 'swapped' | 'shape' | null {
	if (!scan?.width || !scan.height) return null;
	const said = size.width / size.height;
	const seen = scan.width / scan.height;
	const gap = apart(said, seen);
	if (gap <= 0.12) return null;
	if ((said - 1) * (seen - 1) < 0 && apart(1 / said, seen) < gap / 2) return 'swapped';
	return gap > 0.3 ? 'shape' : null;
}

/** How large a thing hangs, against how large it is. */
export type Shown = { how: 'times'; times: number } | { how: 'real' } | { how: 'smaller' } | { how: 'unknown' };

export function sayShown(shown: Shown, t: Translate = english): string {
	if (shown.how === 'times') return t('Shown {n} times its real size.', { n: shown.times });
	if (shown.how === 'real') return t('Shown at its real size.');
	return shown.how === 'smaller' ? t('Shown smaller than its real size.') : t('Size not recorded.');
}

const tidy = (value: number) => String(Number(value.toFixed(value < 10 ? 1 : value < 100 ? 1 : 0)));
/** Both ways of measuring, height first. */
export const saySize = ({ height, width }: Size) =>
	`${tidy(height / 25.4)} × ${tidy(width / 25.4)} in (${tidy(height / 10)} × ${tidy(width / 10)} cm)`;

const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20];

/**
 * One number for the whole exhibit, so that everything stays true to everything
 * else. The middle picture comes out about as wide as a person's shoulders are
 * twice over, and the largest still fits its wall.
 */
export function enlargement(sizes: Size[], most: { height: number; width: number }): number {
	if (!sizes.length) return 1;
	const long = sizes.map((size) => Math.max(size.height, size.width)).sort((a, b) => a - b);
	const middle = long[Math.floor((long.length - 1) / 2)];
	const fits = Math.min(...sizes.map((size) => Math.min(most.height / size.height, most.width / size.width)));
	return STEPS.filter((step) => step <= Math.min(820 / middle, fits)).at(-1) ?? 1;
}
