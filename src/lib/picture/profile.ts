/**
 * Phones and good scanners write down which red, green and blue they mean, in an
 * ICC profile. Taken for the colors of the web, their pictures would look
 * faded, so they are changed over. This reads the simple kind of profile, three
 * colors and three curves, which iPhones, Adobe RGB and most scanners use.
 */

/** From the colors that profiles are measured in (XYZ, D50) to the web's red, green and blue (sRGB). */
const TO_WEB = [
	[3.1338561, -1.6168667, -0.4906146],
	[-0.9787684, 1.9161415, 0.033454],
	[0.0719453, -0.2289914, 1.4052427]
];
const webCurve = (light: number) => (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055);

/** How bright each of the 256 steps of one color is, from 0 to 1. */
function curve(view: DataView, at: number): Float32Array | null {
	const kind = view.getUint32(at);
	const fixed = (index: number) => view.getInt32(at + 12 + index * 4) / 65536;
	let light: (x: number) => number;
	if (kind === 0x63757276 /* curv */) {
		const count = view.getUint32(at + 8);
		const step = (index: number) => view.getUint16(at + 12 + Math.min(index, count - 1) * 2);
		if (count === 0) light = (x) => x;
		else if (count === 1) light = (x) => x ** (step(0) / 256);
		else
			light = (x) => {
				const low = Math.floor(x * (count - 1));
				return (step(low) + (step(low + 1) - step(low)) * (x * (count - 1) - low)) / 65535;
			};
	} else if (kind === 0x70617261 /* para */) {
		const type = view.getUint16(at + 8);
		if (type > 4) return null;
		const g = fixed(0);
		const [a, b] = type ? [fixed(1), fixed(2)] : [1, 0];
		const [c, d] = type >= 3 ? [fixed(3), fixed(4)] : [0, type ? -b / a : 0];
		const [e, f] = type === 4 ? [fixed(5), fixed(6)] : type === 2 ? [fixed(3), fixed(3)] : [0, 0];
		light = (x) => (x >= d ? (a * x + b) ** g + e : c * x + f);
	} else return null;
	return Float32Array.from({ length: 256 }, (_, i) => light(i / 255));
}

/** Changes a picture to the colors of the web, in place. A profile it cannot read, or that already is the web's, changes nothing. */
export function toWebColors(pixels: Uint8ClampedArray, profile: Uint8Array) {
	const view = new DataView(profile.buffer, profile.byteOffset, profile.byteLength);
	if (profile.length < 132 || view.getUint32(16) !== 0x52474220 /* RGB */) return;
	const tags = new Map<string, number>();
	for (let i = 0; i < Math.min(100, view.getUint32(128)); i++) {
		const at = 132 + i * 12;
		if (at + 12 > profile.length) return;
		tags.set(String.fromCharCode(...profile.subarray(at, at + 4)), view.getUint32(at + 4));
	}
	const colors = ['r', 'g', 'b'].map((color) => ({ measured: tags.get(`${color}XYZ`), curve: tags.get(`${color}TRC`) }));
	const measured: number[][] = [];
	const light: Float32Array[] = [];
	for (const color of colors) {
		if (color.measured === undefined || color.curve === undefined) return;
		const found = curve(view, color.curve);
		if (!found) return;
		light.push(found);
		measured.push([0, 1, 2].map((i) => view.getInt32(color.measured! + 8 + i * 4) / 65536));
	}
	const mix = TO_WEB.map((row) => measured.map((color) => row[0] * color[0] + row[1] * color[1] + row[2] * color[2]));
	const same = mix.every((row, i) => row.every((part, j) => Math.abs(part - (i === j ? 1 : 0)) < 0.01));
	if (same && light.every((steps) => [32, 128, 224].every((i) => Math.abs(webCurve(steps[i]) - i / 255) < 0.006))) return;

	const STEPS = 8191;
	const back = Uint8ClampedArray.from({ length: STEPS + 1 }, (_, i) => webCurve(i / STEPS) * 255);
	const step = (value: number) => back[value <= 0 ? 0 : value >= 1 ? STEPS : Math.round(value * STEPS)];
	const [[rr, rg, rb], [gr, gg, gb], [br, bg, bb]] = mix;
	const [red, green, blue] = light;
	for (let at = 0; at < pixels.length; at += 4) {
		const r = red[pixels[at]];
		const g = green[pixels[at + 1]];
		const b = blue[pixels[at + 2]];
		pixels[at] = step(rr * r + rg * g + rb * b);
		pixels[at + 1] = step(gr * r + gg * g + gb * b);
		pixels[at + 2] = step(br * r + bg * g + bb * b);
	}
}
