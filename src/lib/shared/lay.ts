/**
 * Laying an old map over today's streets. A picture is placed by where its four
 * corners fall. A steward can drag those, or match spots on the picture with the
 * same spots on the streets: two turn and size it, three also lean it, and four
 * undo the slant of a photograph of a page.
 */
import type { Spot } from './route.ts';

/** Top left, top right, bottom right, bottom left. */
export type Corners = [Spot, Spot, Spot, Spot];
export interface Pair {
	/** On the picture, from 0 to 1, from its top left. */
	at: [x: number, y: number];
	/** The same spot on the streets. */
	spot: Spot;
}
export const MOST_PAIRS = 4;

type XY = [number, number];
const flat = ([lng, lat]: Spot): XY => [lng, (-Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI];
const round = ([x, y]: XY): Spot => [Math.round(x * 1e7) / 1e7, Math.round(((2 * Math.atan(Math.exp((-y * Math.PI) / 180)) - Math.PI / 2) * 180 * 1e7) / Math.PI) / 1e7];

/** Solves for the unknowns, or null when the spots say nothing definite, as when they are all on one line. */
function solve(rows: number[][]): number[] | null {
	const n = rows.length;
	const m = rows.map((row) => [...row]);
	const size = Math.max(...m.flatMap((row) => row.slice(0, n).map(Math.abs)));
	for (let i = 0; i < n; i++) {
		const best = m.slice(i).reduce((at, row, j) => (Math.abs(row[i]) > Math.abs(m[at][i]) ? i + j : at), i);
		if (Math.abs(m[best][i]) < size * 1e-9) return null;
		[m[i], m[best]] = [m[best], m[i]];
		for (let j = 0; j < n; j++) {
			if (j === i) continue;
			const by = m[j][i] / m[i][i];
			for (let c = i; c <= n; c++) m[j][c] -= by * m[i][c];
		}
	}
	return m.map((row, i) => row[n] / row[i]);
}

/** Where the corners fall when these spots are matched. `aspect` is the picture's width over its height. */
export function cornersFrom(pairs: Pair[], aspect: number): Corners | null {
	if (pairs.length < 2) return null;
	const used = pairs.slice(0, MOST_PAIRS);
	// Counted from the first spot, so that small steps are not lost in large numbers.
	const from = flat(used[0].spot);
	const SCALE = 1e4;
	const matched = used.map(({ at: [x, y], spot }) => {
		const [u, v] = flat(spot);
		return { x: x * aspect, y, u: (u - from[0]) * SCALE, v: (v - from[1]) * SCALE };
	});
	let to: (x: number, y: number) => XY | null;
	if (matched.length === 2) {
		const [p, q] = matched;
		const [dx, dy, du, dv] = [q.x - p.x, q.y - p.y, q.u - p.u, q.v - p.v];
		const long = dx * dx + dy * dy;
		if (long < 1e-6 || du * du + dv * dv < 1e-6) return null;
		const [a, b] = [(dx * du + dy * dv) / long, (dx * dv - dy * du) / long];
		to = (x, y) => [p.u + a * (x - p.x) - b * (y - p.y), p.v + b * (x - p.x) + a * (y - p.y)];
	} else if (matched.length === 3) {
		const u = solve(matched.map((one) => [one.x, one.y, 1, one.u]));
		const v = solve(matched.map((one) => [one.x, one.y, 1, one.v]));
		if (!u || !v) return null;
		to = (x, y) => [u[0] * x + u[1] * y + u[2], v[0] * x + v[1] * y + v[2]];
	} else {
		const h = solve(matched.flatMap((one) => [
			[one.x, one.y, 1, 0, 0, 0, -one.x * one.u, -one.y * one.u, one.u],
			[0, 0, 0, one.x, one.y, 1, -one.x * one.v, -one.y * one.v, one.v]
		]));
		if (!h) return null;
		to = (x, y) => {
			const by = h[6] * x + h[7] * y + 1;
			return by > 1e-3 ? [(h[0] * x + h[1] * y + h[2]) / by, (h[3] * x + h[4] * y + h[5]) / by] : null;
		};
	}
	const corners = ([[0, 0], [aspect, 0], [aspect, 1], [0, 1]] as XY[]).map(([x, y]) => to(x, y));
	if (corners.some((corner) => !corner)) return null;
	return readCorners(corners.map((corner) => round([from[0] + corner![0] / SCALE, from[1] + corner![1] / SCALE])));
}

/** A picture laid flat in the middle of what is in view, to begin with. `wide` is in degrees. */
export function cornersAround([lng, lat]: Spot, wide: number, aspect: number): Corners {
	const [x, y] = flat([lng, lat]);
	const [w, h] = [wide / 2, wide / aspect / 2];
	return [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]].map((corner) => round(corner as XY)) as Corners;
}

/** Moves every corner by the same step on the map. */
export function shift(corners: Corners, from: Spot, to: Spot): Corners {
	const [a, b] = [flat(from), flat(to)];
	return corners.map((corner) => {
		const [x, y] = flat(corner);
		return round([x + b[0] - a[0], y + b[1] - a[1]]);
	}) as Corners;
}
export const middle = (corners: Corners): Spot => [corners.reduce((sum, [lng]) => sum + lng, 0) / 4, corners.reduce((sum, [, lat]) => sum + lat, 0) / 4];

/** Four corners that make a proper shape, not a bow tie or a sliver, and not half the world. Null otherwise. */
export function readCorners(value: unknown): Corners | null {
	if (!Array.isArray(value) || value.length !== 4) return null;
	if (!value.every((one) => Array.isArray(one) && one.length === 2 && one.every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(one[0]) <= 180 && Math.abs(one[1]) <= 85)) return null;
	const corners = value.map(([lng, lat]: XY) => flat([lng, lat]));
	const turns = corners.map((b, i) => {
		const [a, c] = [corners[(i + 3) % 4], corners[(i + 1) % 4]];
		return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
	});
	const least = 1e-10;
	if (!turns.every((one) => one > least) && !turns.every((one) => one < -least)) return null;
	const span = (axis: 0 | 1) => Math.max(...corners.map((corner) => corner[axis])) - Math.min(...corners.map((corner) => corner[axis]));
	return span(0) > 15 || span(1) > 15 ? null : (value.map(([lng, lat]) => [lng, lat]) as Corners);
}

export function readPairs(value: unknown): Pair[] {
	if (!Array.isArray(value)) return [];
	return value.slice(0, MOST_PAIRS).flatMap((one: Partial<Pair> | null) => {
		const numbers = [...(Array.isArray(one?.at) ? one.at : []), ...(Array.isArray(one?.spot) ? one.spot : [])];
		if (numbers.length !== 4 || !numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return [];
		const [x, y, lng, lat] = numbers;
		return x < 0 || x > 1 || y < 0 || y > 1 || Math.abs(lng) > 180 || Math.abs(lat) > 85 ? [] : [{ at: [x, y], spot: [lng, lat] }];
	});
}
