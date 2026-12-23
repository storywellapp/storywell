/** Color arithmetic for the looks: mixing, and making sure that words can be read. */

type Three = [number, number, number];

const parse = (hex: string): Three => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as Three;
const print = (rgb: Three) =>
	`#${rgb
		.map((part) =>
			Math.round(Math.min(1, Math.max(0, part)) * 255)
				.toString(16)
				.padStart(2, '0')
		)
		.join('')}`;
const linear = (part: number) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4);
const curved = (part: number) => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055);

/** To OKLab, where a step looks the same size in every color, and back. */
function toLab(hex: string): Three {
	const [r, g, b] = parse(hex).map(linear);
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function fromLab([L, a, b]: Three): string {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return print(
		[4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(
			(part) => curved(Math.max(0, part))
		) as Three
	);
}

/** `share` of the first color, the rest of the second. */
export function mix(one: string, other: string, share: number): string {
	const [a, b] = [toLab(one), toLab(other)];
	return fromLab(a.map((part, at) => part * share + b[at] * (1 - share)) as Three);
}

export function brightness(hex: string): number {
	const [r, g, b] = parse(hex).map(linear);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(one: string, other: string): number {
	const [a, b] = [brightness(one), brightness(other)];
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The color itself where words in it can be read on this ground, or the nearest shade that can. */
export function readable(hex: string, ground: string, least = 4.6): string {
	const to = brightness(ground) > 0.2 ? '#000000' : '#ffffff';
	for (let share = 1; share > 0; share -= 0.04) {
		const shade = mix(hex, to, share);
		if (contrast(shade, ground) >= least) return shade;
	}
	return to;
}

/** What to write in on top of a color. White where white can be read, else a near-black. */
export function writingOn(hex: string, dark = '#17161c'): string {
	const white = contrast('#ffffff', hex);
	return white >= 4.5 || white >= contrast(dark, hex) ? '#ffffff' : dark;
}

export const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);

/** The same strength of color, turned around the color wheel. */
export function turned(hex: string, degrees: number): string {
	const [L, a, b] = toLab(hex);
	const size = Math.max(0.09, Math.hypot(a, b));
	const angle = Math.atan2(b, a) + (degrees * Math.PI) / 180;
	return fromLab([Math.min(0.82, Math.max(0.5, L)), size * Math.cos(angle), size * Math.sin(angle)]);
}
