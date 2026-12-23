/**
 * How an archive looks: six complete looks to start from, and the few choices
 * that can be changed in each. A look is only data. `lookStyle` turns the choice
 * into the variables that `app.css` is written with, for light and for dark, and
 * checks that words can be read in whatever color somebody picks.
 */
import { isHex, mix, readable, turned, writingOn } from './color.ts';

export const FONTS = {
	parkinsans: { name: 'Parkinsans', stack: "'Parkinsans', 'Instrument Sans', system-ui, sans-serif", file: 'parkinsans-latin-wght-normal.woff2', weight: 700, track: '-0.035em', lead: 1.02, size: 1 },
	familjen: { name: 'Familjen Grotesk', stack: "'Familjen Grotesk', 'Instrument Sans', system-ui, sans-serif", file: 'familjen-grotesk-latin-wght-normal.woff2', weight: 600, track: '-0.03em', lead: 1.04, size: 1.02 },
	archivo: { name: 'Archivo Wide', stack: "'Archivo', 'Instrument Sans', system-ui, sans-serif", file: 'archivo-latin-wdth-normal.woff2', weight: 640, track: '-0.03em', lead: 1.04, size: 0.86 },
	hanken: { name: 'Hanken Grotesk', stack: "'Hanken Grotesk', 'Instrument Sans', system-ui, sans-serif", file: 'hanken-grotesk-latin-wght-normal.woff2', weight: 600, track: '-0.03em', lead: 1.06, size: 0.96 },
	shoulders: { name: 'Big Shoulders', stack: "'Big Shoulders', Impact, 'Arial Narrow', sans-serif", file: 'big-shoulders-latin-wght-normal.woff2', weight: 850, track: '-0.01em', lead: 0.92, size: 1.3 },
	newsreader: { name: 'Newsreader', stack: "'Newsreader', 'Iowan Old Style', Georgia, serif", file: 'newsreader-latin-opsz-normal.woff2', weight: 500, track: '-0.022em', lead: 1.04, size: 1.06 },
	baskerville: { name: 'Libre Baskerville', stack: "'Libre Baskerville', Baskerville, Georgia, serif", file: 'libre-baskerville-latin-wght-normal.woff2', weight: 500, track: '-0.03em', lead: 1.12, size: 0.86 },
	caprasimo: { name: 'Caprasimo', stack: "'Caprasimo', Georgia, serif", file: 'caprasimo-latin-400-normal.woff2', weight: 400, track: '-0.01em', lead: 1.04, size: 0.98 },
	instrument: { name: 'Instrument Sans', stack: "'Instrument Sans', system-ui, sans-serif", file: 'instrument-sans-latin-wght-normal.woff2', weight: 600, track: '-0.03em', lead: 1.06, size: 0.98 },
	atkinson: { name: 'Atkinson Hyperlegible', stack: "'Atkinson Hyperlegible Next', 'Instrument Sans', system-ui, sans-serif", file: 'atkinson-hyperlegible-next-latin-wght-normal.woff2', weight: 700, track: '-0.02em', lead: 1.08, size: 0.96 }
} as const;
export type FontKey = keyof typeof FONTS;
export const TITLE_FONTS: FontKey[] = ['parkinsans', 'familjen', 'hanken', 'archivo', 'shoulders', 'newsreader', 'baskerville', 'caprasimo', 'atkinson'];
export const TEXT_FONTS: FontKey[] = ['instrument', 'hanken', 'atkinson', 'newsreader', 'baskerville'];

export const CORNERS = { square: ['0px', '0px', '0px'], soft: ['6px', '8px', '10px'], round: ['12px', '16px', '24px'] } as const;
export type Corner = keyof typeof CORNERS;
export const PICTURES = ['rows', 'columns', 'squares'] as const;
export type Pictures = (typeof PICTURES)[number];
export const TONES = ['auto', 'light', 'dark'] as const;
export type Tone = (typeof TONES)[number];

/** Four colors that go together. The first is the one used for buttons and links. */
export const PALETTES = {
	persimmon: ['Persimmon', '#f0512a', '#7fb0f5', '#ffcf5c', '#27805f'],
	clay: ['Red clay', '#a63d2f', '#d9a441', '#7fa3a6', '#5b6b45'],
	river: ['River', '#0d6e84', '#f2a03d', '#a9d6d5', '#df6249'],
	sweetgrass: ['Sweetgrass', '#2c7a4b', '#efc04a', '#d8704a', '#a8cfae'],
	indigo: ['Indigo', '#3547c9', '#ff9b78', '#bcd0ff', '#f3c343'],
	magnolia: ['Magnolia', '#b1335a', '#f3b9bd', '#2f6d5e', '#eeb54b'],
	plum: ['Plum', '#6b3a8c', '#e7a13f', '#c9b2dd', '#3f8f86'],
	charcoal: ['Charcoal', '#2b2d31', '#b9b2a4', '#7d8590', '#cfc7b7']
} as const;
export type PaletteKey = keyof typeof PALETTES;

interface Shades {
	ground: string;
	raised: string;
	wash: string;
	ink: string;
	ink2: string;
	ink3: string;
	rule: string;
	rule2: string;
}
export interface Look {
	name: string;
	/** What it is like, and who might want it. */
	line: string;
	title: FontKey;
	text: FontKey;
	corner: Corner;
	pictures: Pictures;
	tone: Tone;
	palette: PaletteKey;
	light: Shades;
	dark: Shades;
	/** How much of the accent goes into a colored band. */
	band: number;
}

export const LOOKS = {
	porch: {
		name: 'Front porch',
		line: 'Warm and friendly, with round corners. Good for families, churches and neighborhood groups.',
		title: 'parkinsans',
		text: 'instrument',
		corner: 'round',
		pictures: 'rows',
		tone: 'auto',
		palette: 'persimmon',
		band: 0.14,
		light: { ground: '#fffcf5', raised: '#ffffff', wash: '#f8f1e4', ink: '#17182b', ink2: '#474a60', ink3: '#686b80', rule: '#ebe3d3', rule2: '#cdc4b1' },
		dark: { ground: '#141525', raised: '#1d1f33', wash: '#232540', ink: '#f7f3ea', ink2: '#c5c4d2', ink3: '#9a9bb0', rule: '#2c2e4a', rule2: '#484b6d' }
	},
	gallery: {
		name: 'Gallery',
		line: 'White walls and plain type, so the pictures stand out. Good for museums and mixed collections.',
		title: 'familjen',
		text: 'instrument',
		corner: 'soft',
		pictures: 'rows',
		tone: 'auto',
		palette: 'indigo',
		band: 0.08,
		light: { ground: '#ffffff', raised: '#ffffff', wash: '#f4f4f2', ink: '#121315', ink2: '#4a4d52', ink3: '#6b6e74', rule: '#e6e6e3', rule2: '#c6c7c5' },
		dark: { ground: '#0f1011', raised: '#191a1c', wash: '#1e2022', ink: '#f4f4f1', ink2: '#bfc0c0', ink3: '#94969a', rule: '#292b2e', rule2: '#44474b' }
	},
	night: {
		name: 'Night',
		line: 'Dark, wide and cinematic. Good for photographs, film and music.',
		title: 'archivo',
		text: 'hanken',
		corner: 'soft',
		pictures: 'rows',
		tone: 'dark',
		palette: 'persimmon',
		band: 0.12,
		light: { ground: '#f4f2ed', raised: '#ffffff', wash: '#e9e6df', ink: '#131316', ink2: '#45454b', ink3: '#66666d', rule: '#dcd8ce', rule2: '#bdb8ac' },
		dark: { ground: '#0c0c0f', raised: '#17171c', wash: '#1d1d23', ink: '#f5f2ec', ink2: '#c0bdb8', ink3: '#918f8d', rule: '#27272e', rule2: '#44444d' }
	},
	reading: {
		name: 'Reading room',
		line: 'Cream paper and a book typeface. Good for letters, minutes and other documents.',
		title: 'newsreader',
		text: 'newsreader',
		corner: 'square',
		pictures: 'columns',
		tone: 'light',
		palette: 'sweetgrass',
		band: 0.12,
		light: { ground: '#f7f1e5', raised: '#fffbf2', wash: '#ece3d1', ink: '#211b15', ink2: '#54493d', ink3: '#716353', rule: '#ddd1ba', rule2: '#bfb096' },
		dark: { ground: '#1a1613', raised: '#25201b', wash: '#2b2520', ink: '#f3ebdd', ink2: '#cbbfae', ink3: '#a0937f', rule: '#372f27', rule2: '#574b3e' }
	},
	poster: {
		name: 'Poster',
		line: 'Big type and strong color, like a handbill. Good for movements, music and local history.',
		title: 'shoulders',
		text: 'instrument',
		corner: 'square',
		pictures: 'squares',
		tone: 'light',
		palette: 'clay',
		band: 1,
		light: { ground: '#fbf4e4', raised: '#fffdf6', wash: '#f1e6cd', ink: '#15120e', ink2: '#473f34', ink3: '#6a5f4e', rule: '#15120e', rule2: '#15120e' },
		dark: { ground: '#14110d', raised: '#1f1b15', wash: '#29231b', ink: '#fbf4e4', ink2: '#d2c7b1', ink3: '#a59a84', rule: '#4b4335', rule2: '#6b604d' }
	},
	studio: {
		name: 'Studio',
		line: 'Large pictures, small type and few words. Good for one artist or photographer.',
		title: 'hanken',
		text: 'hanken',
		corner: 'square',
		pictures: 'columns',
		tone: 'light',
		palette: 'charcoal',
		band: 0.05,
		light: { ground: '#f1f1ef', raised: '#ffffff', wash: '#e6e6e3', ink: '#1a1b1c', ink2: '#505254', ink3: '#5f6164', rule: '#dadad6', rule2: '#b9bab7' },
		dark: { ground: '#141516', raised: '#1e1f21', wash: '#242628', ink: '#efefec', ink2: '#b9babb', ink3: '#8f9194', rule: '#2c2e30', rule2: '#484a4d' }
	}
} as const satisfies Record<string, Look>;
export type LookKey = keyof typeof LOOKS;
export const DEFAULT_LOOK: LookKey = 'porch';

/** What an owner chose. Anything left out comes from the look itself. */
export interface ChosenLook {
	look: LookKey;
	palette?: PaletteKey;
	/** A color of their own, in place of a palette. */
	accent?: string;
	tone?: Tone;
	title?: FontKey;
	text?: FontKey;
	corner?: Corner;
	pictures?: Pictures;
}

const has = <T extends object>(object: T, key: unknown): key is keyof T => typeof key === 'string' && Object.hasOwn(object, key);

/** Keeps only what is known, so a setting from a newer or an edited copy cannot put anything else into a page. */
export function readLook(value: unknown): ChosenLook {
	let raw: Record<string, unknown> = {};
	try {
		raw = (typeof value === 'string' ? JSON.parse(value) : value) ?? {};
	} catch {
		// Not a look. The usual one is used.
	}
	const chosen: ChosenLook = { look: has(LOOKS, raw.look) ? raw.look : DEFAULT_LOOK };
	if (isHex(raw.accent)) chosen.accent = raw.accent.toLowerCase();
	else if (has(PALETTES, raw.palette)) chosen.palette = raw.palette;
	if (TONES.includes(raw.tone as Tone)) chosen.tone = raw.tone as Tone;
	if (TITLE_FONTS.includes(raw.title as FontKey)) chosen.title = raw.title as FontKey;
	if (TEXT_FONTS.includes(raw.text as FontKey)) chosen.text = raw.text as FontKey;
	if (has(CORNERS, raw.corner)) chosen.corner = raw.corner;
	if (PICTURES.includes(raw.pictures as Pictures)) chosen.pictures = raw.pictures as Pictures;
	return chosen;
}

/** The look with every choice filled in. */
export function wholeLook(chosen: ChosenLook) {
	const look: Look = LOOKS[chosen.look];
	const own = chosen.accent;
	const colors = own ? [own, turned(own, 150), turned(own, 60), turned(own, 250)] : PALETTES[chosen.palette ?? look.palette].slice(1);
	return {
		key: chosen.look,
		...look,
		tone: chosen.tone ?? look.tone,
		title: chosen.title ?? look.title,
		text: chosen.text ?? look.text,
		corner: chosen.corner ?? look.corner,
		pictures: chosen.pictures ?? look.pictures,
		accent: colors[0],
		colors
	};
}

/** The variables for one page, as the value of a style attribute. Every part of it comes from this file or has been checked to be a plain color. */
/** These have no Vietnamese letters. A page in Vietnamese is set in the closest one that has, so that no word is made of two typefaces. */
const VIETNAMESE: Partial<Record<FontKey, FontKey>> = { instrument: 'hanken', atkinson: 'hanken', parkinsans: 'familjen', caprasimo: 'familjen', baskerville: 'newsreader' };
const inLanguage = (font: FontKey, lang: string): FontKey => (lang === 'vi' && VIETNAMESE[font]) || font;

/** `lang` is the language of the page. A letter with marks above and below it needs more room between lines, and letters that are not Latin need no squeezing. */
export function lookStyle(chosen: ChosenLook, lang = 'en'): string {
	const look = wholeLook(chosen);
	const out: string[] = [];
	const put = (name: string, value: string | number) => out.push(`--${name}:${value}`);
	const [accent, second, third, fourth] = look.colors;
	put('accent', accent);
	put('on-accent', writingOn(accent));
	[second, third, fourth].forEach((color, at) => (put(`c${at + 2}`, color), put(`on-c${at + 2}`, writingOn(color))));
	for (const [letter, shades] of [
		['l', look.light],
		['d', look.dark]
	] as const) {
		put(`${letter}-ground`, shades.ground);
		put(`${letter}-raised`, shades.raised);
		put(`${letter}-wash`, shades.wash);
		put(`${letter}-ink`, shades.ink);
		put(`${letter}-ink-2`, shades.ink2);
		put(`${letter}-ink-3`, shades.ink3);
		put(`${letter}-rule`, shades.rule);
		put(`${letter}-rule-2`, shades.rule2);
		put(`${letter}-accent-text`, readable(accent, shades.ground));
		const band = mix(accent, shades.ground, look.band);
		put(`${letter}-band`, band);
		put(`${letter}-on-band`, look.band === 1 ? writingOn(accent) : shades.ink);
		put(`${letter}-band-link`, look.band === 1 ? writingOn(accent) : readable(accent, band));
		// Behind an item that has no picture of its own.
		look.colors.forEach((color, at) => put(`${letter}-tile-${at + 1}`, mix(color, shades.ground, letter === 'l' ? 0.26 : 0.34)));
	}
	const others = ['am', 'ko', 'zh-Hans'].includes(lang);
	const title = FONTS[inLanguage(look.title, lang)];
	put('title', title.stack);
	put('title-weight', others ? 700 : title.weight);
	put('title-track', others ? '0em' : title.track);
	put('title-lead', others ? 1.24 : lang === 'vi' ? Math.max(title.lead, 1.16) : title.lead);
	put('title-size', others ? 0.92 : title.size);
	put('title-width', look.title === 'archivo' ? '118%' : '100%');
	const text = inLanguage(look.text, lang);
	put('read', FONTS[text].stack);
	put('sans', FONTS[inLanguage(text === 'newsreader' || text === 'baskerville' ? 'instrument' : text, lang)].stack);
	CORNERS[look.corner].forEach((size, at) => put(['r', 'r-2', 'r-3'][at], size));
	return `${out.join(';')};`.replaceAll('"', "'");
}

/** What goes on the opening tag of every page. */
export function lookAttributes(chosen: ChosenLook, lang = 'en'): string {
	const { key, tone, corner, pictures } = wholeLook(chosen);
	return `data-look="${key}" data-tone="${tone}" data-corner="${corner}" data-pictures="${pictures}" style="${lookStyle(chosen, lang)}"`;
}

/** The typeface files worth asking for before the page is read. */
export const lookFonts = (chosen: ChosenLook, lang = 'en') => {
	const { title, text } = wholeLook(chosen);
	return [...new Set([title, text].map((font) => FONTS[inLanguage(font, lang)].file))];
};
