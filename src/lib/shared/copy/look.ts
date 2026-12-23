import { FONTS, lookFonts, lookStyle, readLook, wholeLook, type FontKey } from '../looks.ts';
import type { Copy } from './tables.ts';

/** A typeface that goes into the copy, so that it looks like the archive with no internet. */
export interface Font {
	family: string;
	/** The file, as base64. */
	data: string;
}

/** Copies made before there were looks have one color and nothing else. */
export const lookOf = (copy: Copy) => readLook(copy.site.look ?? { accent: copy.site.accent });

function base64(bytes: Uint8Array): string {
	let out = '';
	for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(out);
}

/** The archive's one or two typefaces. A copy without them is still whole: the page then uses the computer's own. */
export async function readFonts(copy: Copy, get: (path: string) => Promise<Response>): Promise<Font[]> {
	const look = wholeLook(lookOf(copy));
	const wanted = lookFonts(lookOf(copy));
	const found = await Promise.all(
		wanted.map(async (file) => {
			const key = ([look.title, look.text, 'instrument'] as FontKey[]).find((one) => FONTS[one].file === file)!;
			// Whatever goes wrong here, the copy itself matters more.
			const bytes = await Promise.resolve()
				.then(() => get(`/fonts/${file}`))
				.then(async (response) => new Uint8Array(response.ok ? await response.arrayBuffer() : []))
				.catch(() => new Uint8Array(0));
			// "wOF2", and nothing else that an archive's address may have answered with.
			return bytes.length > 4 && String.fromCharCode(...bytes.subarray(0, 4)) === 'wOF2' ? [{ family: FONTS[key].stack.split(',')[0].replaceAll("'", ''), data: base64(bytes) }] : [];
		})
	);
	return found.flat();
}

/** look.css, which stands beside archive.js. */
export function lookCss(copy: Copy, fonts: Font[]): string {
	const look = lookOf(copy);
	const { tone } = wholeLook(look);
	const names = ['ground', 'raised', 'wash', 'ink', 'ink-2', 'ink-3', 'rule', 'rule-2', 'accent-text', 'band', 'on-band', 'tile-1', 'tile-2', 'tile-3', 'tile-4'];
	const from = (letter: 'l' | 'd') => names.map((name) => `--${name}:var(--${letter}-${name})`).join(';');
	const light = `:root{${from('l')};color-scheme:light}`;
	const dark = `:root{${from('d')};color-scheme:dark}`;
	return [
		'/* The colors and typefaces of the archive. The typefaces are free to use and to copy, under the SIL Open Font License: https://openfontlicense.org */',
		`:root{${lookStyle(look)}}`,
		tone === 'dark' ? dark : light,
		tone === 'auto' ? `@media (prefers-color-scheme:dark){${dark}}` : '',
		...fonts.map(({ family, data }) => `@font-face{font-family:'${family}';font-weight:100 900;font-stretch:62% 125%;src:url(data:font/woff2;base64,${data}) format('woff2')}`)
	]
		.filter(Boolean)
		.join('\n');
}
