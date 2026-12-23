/** Puts many flat pieces into one shape, so a whole room of frames is drawn in one go. */
import { BufferAttribute, BufferGeometry, type Color } from 'three';

export type P = [number, number, number];

export const add = (a: P, b: P, by = 1): P => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
export const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: P): P => {
	const length = Math.hypot(...a) || 1;
	return [a[0] / length, a[1] / length, a[2] / length];
};

/** A place to build from: right, up and out, as a visitor facing it would say. */
export interface Basis {
	at: P;
	right: P;
	up: P;
	out: P;
}
export const basis = (at: P, yaw: number): Basis => ({ at, right: [Math.cos(yaw), 0, -Math.sin(yaw)], up: [0, 1, 0], out: [Math.sin(yaw), 0, Math.cos(yaw)] });
export const from = (b: Basis, right: number, up: number, out: number): P => add(add(add(b.at, b.right, right), b.up, up), b.out, out);

type Tone = Color | [Color, Color, Color, Color];

export class Builder {
	private points: number[] = [];
	private tints: number[] = [];
	private uvs: number[] = [];
	private grains: number[] = [];
	private index: number[] = [];

	/** Four corners in order. `shade` is one number, or one for each corner. */
	quad(corners: [P, P, P, P], tone: Tone, shade: number | [number, number, number, number] = 1, wood = 0, uv?: [number, number][]) {
		const first = this.points.length / 3;
		const along = Math.hypot(...add(corners[1], corners[0], -1));
		const across = Math.hypot(...add(corners[3], corners[0], -1));
		// Grain runs the long way.
		const long = along >= across;
		const start = (corners[0][0] + corners[0][1] * 3 + corners[0][2] * 7) * 0.37;
		const own: [number, number][] = [[0, 0], [along, 0], [along, across], [0, across]];
		corners.forEach((corner, i) => {
			const color = Array.isArray(tone) ? tone[i] : tone;
			const by = typeof shade === 'number' ? shade : shade[i];
			this.points.push(...corner);
			this.tints.push(color.r * by, color.g * by, color.b * by);
			this.grains.push(wood);
			const [a, b] = own[i];
			this.uvs.push(...(uv ? uv[i] : long ? [start + b * 0.6, start + a * 0.5] : [start + a * 0.6, start + b * 0.5]));
		});
		this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
	}

	/** A box, lit from above and in front. Sides are left, right, top, bottom, front; the back is against something. */
	box(b: Basis, width: number, height: number, depth: number, tone: Color, shade = 1, wood = 0, faded = 0.12) {
		const [w, h] = [width / 2, height / 2];
		const c = (x: number, y: number, z: number) => from(b, x, y, z);
		const low = shade * (1 - faded);
		this.quad([c(-w, -h, depth), c(w, -h, depth), c(w, h, depth), c(-w, h, depth)], tone, [low * 0.94, low * 0.94, shade * 0.94, shade * 0.94], wood);
		this.quad([c(-w, h, depth), c(w, h, depth), c(w, h, 0), c(-w, h, 0)], tone, shade * 1.1, wood);
		this.quad([c(-w, -h, 0), c(w, -h, 0), c(w, -h, depth), c(-w, -h, depth)], tone, shade * 0.42, wood);
		this.quad([c(-w, -h, 0), c(-w, -h, depth), c(-w, h, depth), c(-w, h, 0)], tone, [low * 0.68, low * 0.68, shade * 0.72, shade * 0.72], wood);
		this.quad([c(w, -h, depth), c(w, -h, 0), c(w, h, 0), c(w, h, depth)], tone, [low * 0.78, low * 0.78, shade * 0.82, shade * 0.82], wood);
	}

	/** Four sides that meet at the corners, between an outer and an inner edge at two depths. */
	ring(b: Basis, outer: [number, number, number], inner: [number, number, number], tone: Color, shades: { top: number; right: number; bottom: number; left: number }, wood = 0, inward?: number) {
		const [ow, oh, od] = [outer[0] / 2, outer[1] / 2, outer[2]];
		const [iw, ih, id] = [inner[0] / 2, inner[1] / 2, inner[2]];
		const o: P[] = [from(b, -ow, oh, od), from(b, ow, oh, od), from(b, ow, -oh, od), from(b, -ow, -oh, od)];
		const i: P[] = [from(b, -iw, ih, id), from(b, iw, ih, id), from(b, iw, -ih, id), from(b, -iw, -ih, id)];
		(['top', 'right', 'bottom', 'left'] as const).forEach((side, n) => {
			const m = (n + 1) % 4;
			const s = shades[side];
			this.quad([o[n], o[m], i[m], i[n]], tone, inward === undefined ? s : [s * inward, s * inward, s, s], wood);
		});
	}

	/** A round rod between two points. */
	rod(a: P, b: P, radius: number, tone: Color, shade = 1, end = radius, sides = 10, cap?: { tone: Color; shade: number }) {
		const way = unit(add(b, a, -1));
		const side = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
		const over = cross(side, way);
		const around = Array.from({ length: sides }, (_, n) => {
			const t = (n / sides) * Math.PI * 2;
			return add(add([0, 0, 0], side, Math.cos(t)), over, Math.sin(t));
		});
		around.forEach((one, n) => {
			const two = around[(n + 1) % sides];
			const lit = (v: P) => shade * (0.62 + 0.42 * Math.max(0, v[1]) + 0.12 * Math.max(0, v[2]));
			this.quad([add(a, one, radius), add(a, two, radius), add(b, two, end), add(b, one, end)], tone, [lit(one), lit(two), lit(two), lit(one)]);
			if (cap) this.quad([b, add(b, one, end), add(b, two, end), b], cap.tone, cap.shade);
		});
	}

	/** A soft shadow cut in nine, so its edge is as soft for something large as for something small. */
	shadow(corner: P, right: P, up: P, width: number, height: number, soft: number, dark: number, tone: Color) {
		const cuts = (length: number): [number, number][] => {
			const edge = Math.min(soft, length / 2);
			return [[0, 0], [edge, 0.5], [length - edge, 0.5], [length, 1]];
		};
		const [xs, ys] = [cuts(width), cuts(height)];
		for (let i = 0; i < 3; i++) {
			for (let j = 0; j < 3; j++) {
				const at = (x: number, y: number) => add(add(corner, right, xs[x][0]), up, ys[y][0]);
				const uv = (x: number, y: number): [number, number] => [xs[x][1], ys[y][1]];
				this.quad([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], tone, 1, dark, [uv(i, j), uv(i + 1, j), uv(i + 1, j + 1), uv(i, j + 1)]);
			}
		}
	}

	get empty() {
		return this.index.length === 0;
	}

	geometry(): BufferGeometry {
		const made = new BufferGeometry();
		made.setAttribute('position', new BufferAttribute(new Float32Array(this.points), 3));
		made.setAttribute('tint', new BufferAttribute(new Float32Array(this.tints), 3));
		made.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs), 2));
		made.setAttribute('grain', new BufferAttribute(new Float32Array(this.grains), 1));
		made.setIndex(this.index);
		made.computeBoundingSphere();
		return made;
	}
}
