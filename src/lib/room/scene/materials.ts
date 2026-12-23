/**
 * What the rooms are made of. Every texture is drawn here, in the browser, when a
 * room is opened, so nothing is fetched and nothing is anyone else's.
 */
import {
	CanvasTexture,
	ClampToEdgeWrapping,
	Color,
	DataTexture,
	DoubleSide,
	LinearFilter,
	LinearMipmapLinearFilter,
	RepeatWrapping,
	RGBAFormat,
	ShaderMaterial,
	SRGBColorSpace,
	type Texture,
	Vector2
} from 'three';
import type { Look } from '../../exhibit/types.ts';

export interface Palette {
	wall: Color;
	ceiling: Color;
	/** Letters on the wall. */
	ink: string;
	soft: string;
	frame: Color;
	mat: Color;
	wood: Color;
	/** How the floor's boards vary, as CSS colors. */
	boards: [string, string, string];
	card: string;
	cardInk: string;
	linen: Color;
	metal: Color;
	/** Light that is everywhere, and light in the pools. */
	fill: number;
	pool: number;
	/** The panel of daylight in the ceiling. */
	sky: number;
	shadow: number;
	mirror: number;
}

const color = (hex: string) => new Color(hex);

/** Walls take their color from the exhibit's own look. */
export const PALETTES: Record<Look, Palette> = {
	light: {
		wall: color('#f8f3e9'), ceiling: color('#f9f6ef'), ink: '#23211e', soft: '#5d5952', frame: color('#a98158'), mat: color('#fbf9f3'), wood: color('#b08b60'),
		boards: ['#b79871', '#c4a67f', '#a98a63'], card: '#fdfcf8', cardInk: '#24221f', linen: color('#d9cfbb'), metal: color('#34332f'), fill: 0.72, pool: 0.32, sky: 0.42, shadow: 0.42, mirror: 0.42
	},
	paper: {
		wall: color('#dad3c4'), ceiling: color('#f0eade'), ink: '#2a251c', soft: '#5b5344', frame: color('#4b3423'), mat: color('#f6f1e4'), wood: color('#7a5638'),
		boards: ['#8c6747', '#997352', '#7c593c'], card: '#f8f4ea', cardInk: '#2a251c', linen: color('#e2d9c6'), metal: color('#2d2924'), fill: 0.74, pool: 0.42, sky: 0.4, shadow: 0.5, mirror: 0.42
	},
	dark: {
		wall: color('#4b5052'), ceiling: color('#2b2e30'), ink: '#f0ece3', soft: '#c9c4b9', frame: color('#9a7a4e'), mat: color('#ece6d8'), wood: color('#6a4a32'),
		boards: ['#4e3a2b', '#584232', '#443225'], card: '#e9e4d8', cardInk: '#1e1c19', linen: color('#b7ab95'), metal: color('#1b1b1b'), fill: 0.44, pool: 1.15, sky: 0.06, shadow: 0.6, mirror: 0.5
	}
};

/** Small numbers that look random and are the same every time. */
export function random(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const paper = (width: number, height: number) => {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	return [canvas, canvas.getContext('2d')!] as const;
};

/** Plaster: broad, soft unevenness and a little grain, in one gray channel that repeats. */
export function plaster(): Texture {
	const size = 256;
	const next = random(7);
	const total = new Float32Array(size * size);
	for (const [cells, weight] of [[4, 0.5], [9, 0.3], [24, 0.22], [64, 0.16], [128, 0.12]]) {
		const grid = Float32Array.from({ length: cells * cells }, next);
		for (let y = 0; y < size; y++) {
			for (let x = 0; x < size; x++) {
				const [gx, gy] = [(x / size) * cells, (y / size) * cells];
				const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
				const [fx, fy] = [gx - x0, gy - y0].map((f) => f * f * (3 - 2 * f));
				const at = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)];
				total[y * size + x] += weight * ((at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy - 0.5);
			}
		}
	}
	const data = new Uint8Array(size * size * 4);
	total.forEach((value, i) => data.fill(Math.max(0, Math.min(255, 128 + value * 200)), i * 4, i * 4 + 4));
	return repeating(new DataTexture(data, size, size, RGBAFormat));
}

/** Oak boards of different lengths, laid away from the door. */
export function boards([base, light, dark]: [string, string, string]): Texture {
	const [canvas, draw] = paper(1024, 1024);
	const next = random(21);
	const rows = 14;
	const wide = canvas.width / rows;
	draw.fillStyle = base;
	draw.fillRect(0, 0, 1024, 1024);
	for (let row = 0; row < rows; row++) {
		const x = row * wide;
		const joint = next() * 1024;
		const lengths = [0.42 + next() * 0.2];
		for (const [from, long] of [[joint, lengths[0] * 1024], [joint + lengths[0] * 1024, (1 - lengths[0]) * 1024]]) {
			// Drawn twice, one height apart, so a board that runs off the end comes back at the start.
			const [tone, strength, grains] = [next() < 0.5 ? light : dark, next() * 0.6, Array.from({ length: 15 }, () => [next(), next(), next(), next()])];
			for (const shift of [0, -1024]) {
				const y = from + shift;
				draw.save();
				draw.beginPath();
				draw.rect(x, y, wide, long);
				draw.clip();
				draw.globalAlpha = strength;
				draw.fillStyle = tone;
				draw.fillRect(x, y, wide, long);
				for (const [a, b, c, d] of grains) {
					draw.globalAlpha = 0.025 + b * 0.075;
					draw.strokeStyle = c < 0.68 ? '#2a1a0c' : '#fff1d8';
					draw.lineWidth = 0.8 + d * 5;
					draw.beginPath();
					const gx = x + a * wide;
					draw.moveTo(gx, y);
					draw.bezierCurveTo(gx + (b - 0.5) * 16, y + long * 0.3, gx + (c - 0.5) * 22, y + long * 0.65, gx + (d - 0.5) * 12, y + long);
					draw.stroke();
				}
				draw.globalAlpha = 0.34;
				draw.fillStyle = '#1d120a';
				draw.fillRect(x, y, wide, 1.4);
				draw.restore();
			}
		}
		draw.globalAlpha = 0.36;
		draw.fillStyle = '#1d120a';
		draw.fillRect(x, 0, 1.5, 1024);
		draw.globalAlpha = 0.16;
		draw.fillStyle = '#fff4df';
		draw.fillRect(x + 1.5, 0, 1.2, 1024);
	}
	const texture = repeating(new CanvasTexture(canvas));
	texture.colorSpace = SRGBColorSpace;
	return texture;
}

/** Wood with no joints in it, in grays, for frames, benches and plinths. */
export function grain(): Texture {
	const [canvas, draw] = paper(256, 1024);
	const next = random(33);
	draw.fillStyle = '#4d4d4d';
	draw.fillRect(0, 0, 256, 1024);
	for (let n = 0; n < 150; n++) {
		const [x, a, b] = [next() * 256, next(), next()];
		draw.globalAlpha = 0.05 + a * 0.16;
		draw.strokeStyle = b < 0.6 ? '#1c1c1c' : '#8a8a8a';
		draw.lineWidth = 0.5 + b * 3;
		for (const shift of [-256, 0, 256]) {
			draw.beginPath();
			draw.moveTo(x + shift, 0);
			// Ends where it began, so it repeats without a seam.
			draw.bezierCurveTo(x + shift + (a - 0.5) * 18, 340, x + shift + (b - 0.5) * 18, 680, x + shift, 1024);
			draw.stroke();
		}
	}
	return repeating(new CanvasTexture(canvas));
}

function repeating<T extends Texture>(texture: T): T {
	texture.wrapS = texture.wrapT = RepeatWrapping;
	texture.magFilter = LinearFilter;
	texture.minFilter = LinearMipmapLinearFilter;
	texture.generateMipmaps = true;
	texture.anisotropy = 8;
	texture.needsUpdate = true;
	return texture;
}

/** A soft dark shape, cut in nine so it can go behind something of any size. */
export function softShadow(): Texture {
	const size = 64;
	const data = new Uint8Array(size * size * 4);
	const edge = (at: number) => {
		const t = Math.min(1, Math.max(0, Math.min(at, size - 1 - at) / (size * 0.5)));
		return t * t * (3 - 2 * t);
	};
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data[(y * size + x) * 4 + 3] = 255 * edge(x) * edge(y);
	const texture = new DataTexture(data, size, size, RGBAFormat);
	texture.magFilter = texture.minFilter = LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

/** Baked light: how bright each part of a wall is. Kept as a square root, which spends its steps on the dark parts, with a little noise so no bands show. */
export function lightMap(across: number, down: number, at: (u: number, v: number, out: number[]) => void): Texture {
	const data = new Uint8Array(across * down * 4);
	const next = random(across * 31 + down);
	const out = [0, 0, 0];
	for (let y = 0, i = 0; y < down; y++) {
		for (let x = 0; x < across; x++, i += 4) {
			at(x / (across - 1), y / (down - 1), out);
			const grain = next() - 0.5;
			for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.sqrt(Math.max(0, out[c]) / 2) * 255 + grain + 0.5));
			data[i + 3] = 255;
		}
	}
	const texture = new DataTexture(data, across, down, RGBAFormat);
	texture.magFilter = texture.minFilter = LinearFilter;
	texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
	texture.needsUpdate = true;
	return texture;
}

/** Ends every surface the same way: bright parts ease toward white, and a little noise hides banding on dark walls. */
const FINISH = `
	vec3 ease(vec3 c) { return mix(c, 1.0 - 0.2 * exp(-(c - 0.8) / 0.2), step(0.8, c)); }
	float speck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
	void finish(vec3 c) {
		gl_FragColor = vec4(ease(c), 1.0);
		#include <colorspace_fragment>
		gl_FragColor.rgb += (speck(gl_FragCoord.xy) - 0.5) / 255.0;
	}`;

/** Walls and ceilings: one color, plaster, and the light baked for them. */
export function wallMaterial(tone: Color, grain: Texture, light: Texture): ShaderMaterial {
	return new ShaderMaterial({
		uniforms: { tone: { value: tone }, grain: { value: grain }, light: { value: light } },
		vertexShader: `attribute vec2 lit; varying vec2 vUv; varying vec2 vLit;
			void main() { vUv = uv; vLit = lit; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
		fragmentShader: `uniform vec3 tone; uniform sampler2D grain; uniform sampler2D light; varying vec2 vUv; varying vec2 vLit; ${FINISH}
			void main() {
				vec3 l = texture2D(light, vLit).rgb;
				float g = texture2D(grain, vUv).r - 0.5;
				float fine = texture2D(grain, vUv * 5.3).r - 0.5;
				finish(tone * 2.0 * l * l * (1.0 + g * 0.075 + fine * 0.035));
			}`
	});
}

/** The floor: boards, baked light, and the room seen faintly in the polish, blurred and stronger at a low angle. */
export function floorMaterial(wood: Texture, light: Texture, mirror: { value: Texture | null }, screen: { value: Vector2 }, strength: { value: number }): ShaderMaterial {
	return new ShaderMaterial({
		uniforms: { wood: { value: wood }, light: { value: light }, mirror, screen, strength },
		vertexShader: `attribute vec2 lit; varying vec2 vUv; varying vec2 vLit; varying vec3 vWorld;
			void main() { vUv = uv; vLit = lit; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
		fragmentShader: `uniform sampler2D wood; uniform sampler2D light; uniform sampler2D mirror; uniform vec2 screen; uniform float strength;
			varying vec2 vUv; varying vec2 vLit; varying vec3 vWorld; ${FINISH}
			void main() {
				vec3 l = texture2D(light, vLit).rgb;
				vec3 w = texture2D(wood, vUv).rgb;
				vec3 c = w * 2.0 * l * l;
				if (strength > 0.0) {
					vec3 toEye = normalize(cameraPosition - vWorld);
					float low = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 2.6);
					vec2 at = gl_FragCoord.xy / screen;
					float grain = dot(w, vec3(0.333));
					vec2 spread = vec2(0.0035, 0.012) * (0.6 + 1.2 * clamp(toEye.y, 0.0, 1.0));
					vec3 seen = vec3(0.0);
					float turn = speck(gl_FragCoord.xy) * 0.5;
					for (int i = 0; i < 10; i++) {
						float a = (float(i) + turn) * 2.39996;
						float r = sqrt((float(i) + 0.5) / 10.0);
						seen += texture2D(mirror, at + vec2(cos(a), sin(a)) * r * spread).rgb;
					}
					c = mix(c, seen / 10.0, strength * (0.12 + 0.88 * low) * (0.7 + grain * 0.6));
				}
				finish(c);
			}`
	});
}

/** Everything built: frames, mats, plinths, lamps. Its light is worked out once and kept in the color of each corner. */
export function builtMaterial(wood: Texture): ShaderMaterial {
	return new ShaderMaterial({
		side: DoubleSide,
		uniforms: { wood: { value: wood } },
		vertexShader: `attribute vec3 tint; attribute float grain; varying vec3 vTint; varying vec2 vUv; varying float vGrain;
			void main() { vTint = tint; vUv = uv; vGrain = grain; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
		fragmentShader: `uniform sampler2D wood; varying vec3 vTint; varying vec2 vUv; varying float vGrain; ${FINISH}
			void main() {
				float g = dot(texture2D(wood, vUv).rgb, vec3(0.333)) / 0.3;
				finish(vTint * mix(1.0, clamp(0.45 + 0.55 * g, 0.4, 1.5), vGrain));
			}`
	});
}

/** A picture behind its mat: true to its own colors, with the thin shadow the mat's edge throws on it. */
export function artMaterial(size: { width: number; height: number }, light: number, around = new Color('#f7f3e8')): ShaderMaterial {
	return new ShaderMaterial({
		uniforms: { map: { value: null }, size: { value: new Vector2(size.width, size.height) }, light: { value: light }, ready: { value: 0 }, fit: { value: new Vector2(1, 1) }, around: { value: around } },
		vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
		fragmentShader: `uniform sampler2D map; uniform vec2 size; uniform float light; uniform float ready; uniform vec2 fit; uniform vec3 around; varying vec2 vUv;
			void main() {
				// A picture of another shape than was expected keeps its own, with mat around it.
				vec2 at = (vUv - 0.5) * fit + 0.5;
				vec2 past = step(abs(at - 0.5), vec2(0.5));
				vec3 c = mix(around * 0.72, mix(around, texture2D(map, at).rgb, past.x * past.y), ready);
				vec2 m = vUv * size;
				float shade = 1.0 - 0.3 * exp(-(size.y - m.y) / 0.007) - 0.14 * exp(-m.x / 0.004) - 0.08 * exp(-(size.x - m.x) / 0.004);
				gl_FragColor = vec4(c * light * shade * (0.965 + 0.045 * vUv.y), 1.0);
				#include <colorspace_fragment>
			}`
	});
}

/** A canvas as something to put on a wall. */
export function printed(canvas: HTMLCanvasElement, sharp = 8): CanvasTexture {
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.anisotropy = sharp;
	texture.minFilter = LinearMipmapLinearFilter;
	return texture;
}
