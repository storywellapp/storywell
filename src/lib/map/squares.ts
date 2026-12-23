/**
 * The streets on the map an archive keeps, for finding a way on foot and for the
 * plain map. The kept map is made of squares, and each square is made to be
 * looked at: a street is cut at its edges, and a corner is left out where the
 * street goes on straight through it. This puts the pieces and the corners back.
 */
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { PMTiles } from 'pmtiles';
import type { Point } from '../shared/geo.ts';
import { cutLine, LONGEST_NAME, type Box, type Thing, type XY } from '../shared/streets.ts';
import { DEEPEST, tileAt } from '../shared/tiles.ts';

/** Points across one square. */
const ACROSS = 4096;
/** This close, two points are one, and a point is on a line. At the closest zoom that is about half a meter. */
const CLOSE = 2;
/** Side of a cell of the grid that finds lines near each other. */
const CELL = 128;

interface Line extends Pick<Thing, 'drawn' | 'walked' | 'name'> {
	/** Under the ground, on it, or on a bridge. */
	level: number;
	points: XY[];
}

const RIVERS = /^(river|canal|stream)$/;
const RAILS = /^(rail|light_rail|tram)$/;
const GREEN = /^(park|garden|nature_reserve|cemetery|recreation_ground|village_green)$/;
const MOTORWAYS = /^motorway/;
const ROADS = /^(trunk|primary|secondary|tertiary)(_link)?$/;
const STREETS = /^(unclassified|residential|living_street|pedestrian)$/;
const PATHS = /^(footway|path|cycleway|steps|track|bridleway)$/;
const BESIDE = /^(sidewalk|crossing)$/;
const PARKING = /^(parking_aisle|driveway|drive-through)$/;

/** What a line on the map is, or null for one that is neither drawn nor walked. */
function lineOf(layer: string, { kind, kind_detail, name, access, service, is_bridge, is_tunnel }: Record<string, unknown>): Omit<Line, 'points'> | null {
	const what = String(kind_detail ?? '');
	const level = is_bridge ? 1 : is_tunnel ? -1 : 0;
	const make = (drawn: Thing['drawn'], walked: Thing['walked'] = null) => {
		if (/^(no|private)$/.test(String(access ?? ''))) walked = null;
		return drawn || walked ? { drawn, walked, level, name: String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, LONGEST_NAME) } : null;
	};
	if (layer === 'water') return make(RIVERS.test(String(kind)) && level >= 0 ? 'river' : null);
	if (RAILS.test(what)) return make(service || level < 0 ? null : 'rail');
	if (PARKING.test(String(service ?? ''))) return null;
	if (MOTORWAYS.test(what)) return make('road');
	if (ROADS.test(what)) return make('road', 'road');
	if (STREETS.test(what)) return make('street', 'street');
	if (what === 'service') return make(name ? 'lane' : null, 'lane');
	if (BESIDE.test(what)) return make(null, 'sidewalk');
	return PATHS.test(what) ? make(level < 0 ? null : 'path', what === 'steps' ? 'steps' : 'path') : null;
}

/** The squares over a box at the closest zoom. */
export function squaresOver([south, west, north, east]: Box): [x: number, y: number][] {
	const [, left, top] = tileAt({ lat: north, lng: west }, DEEPEST);
	const [, right, bottom] = tileAt({ lat: south, lng: east }, DEEPEST);
	const out: [number, number][] = [];
	for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) out.push([x, y]);
	return out;
}

const same = (a: XY, b: XY) => a[0] === b[0] && a[1] === b[1];

/** Where each segment lies, so that only neighbors are compared. */
function grid(lines: Line[]) {
	const cells = new Map<string, [line: number, at: number][]>();
	lines.forEach(({ points }, line) => {
		for (let at = 1; at < points.length; at++) {
			const [a, b] = [points[at - 1], points[at]];
			for (let x = Math.floor((Math.min(a[0], b[0]) - CLOSE) / CELL); x <= Math.floor((Math.max(a[0], b[0]) + CLOSE) / CELL); x++)
				for (let y = Math.floor((Math.min(a[1], b[1]) - CLOSE) / CELL); y <= Math.floor((Math.max(a[1], b[1]) + CLOSE) / CELL); y++) {
					const key = `${x},${y}`;
					const cell = cells.get(key);
					if (cell) cell.push([line, at]);
					else cells.set(key, [[line, at]]);
				}
		}
	});
	return cells;
}

/** Puts back the corners. Two streets that touch or cross at the same height get a point there that both share. */
function meet(lines: Line[]): void {
	const extra = new Map<string, { share: number; point: XY }[]>();
	const add = (line: number, at: number, share: number, point: XY) => {
		const key = `${line},${at}`;
		extra.set(key, [...(extra.get(key) ?? []), { share, point }]);
	};
	/** How far along a segment a point is, when it lies on it. */
	const on = (p: XY, a: XY, b: XY): number | null => {
		const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
		const share = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
		if (share < 0 || share > 1) return null;
		return Math.hypot(a[0] + dx * share - p[0], a[1] + dy * share - p[1]) <= CLOSE ? share : null;
	};
	const done = new Set<string>();
	for (const cell of grid(lines).values()) {
		for (let i = 0; i < cell.length; i++) {
			for (let j = i + 1; j < cell.length; j++) {
				const [[one, m], [two, n]] = [cell[i], cell[j]];
				if (one === two) continue;
				const key = `${one},${m},${two},${n}`;
				if (done.has(key)) continue;
				done.add(key);
				const [A, B] = [lines[one], lines[two]];
				const [a, b, c, d] = [A.points[m - 1], A.points[m], B.points[n - 1], B.points[n]];
				if (same(a, c) || same(a, d) || same(b, c) || same(b, d)) continue;
				const level = A.level === B.level;
				let touched = false;
				// A bridge meets the street under it only where the bridge ends.
				const touch = (p: XY, end: boolean, line: number, at: number, from: XY, to: XY) => {
					const share = level || end ? on(p, from, to) : null;
					if (share === null) return;
					touched = true;
					add(line, at, share, p);
				};
				touch(a, m === 1, two, n, c, d);
				touch(b, m === A.points.length - 1, two, n, c, d);
				touch(c, n === 1, one, m, a, b);
				touch(d, n === B.points.length - 1, one, m, a, b);
				if (touched || !level) continue;
				const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
				const cross = ux * vy - uy * vx;
				if (!cross) continue;
				const s = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / cross;
				const t = ((c[0] - a[0]) * uy - (c[1] - a[1]) * ux) / cross;
				if (s <= 0 || s >= 1 || t <= 0 || t >= 1) continue;
				const point: XY = [Math.round(a[0] + ux * s), Math.round(a[1] + uy * s)];
				add(one, m, s, point);
				add(two, n, t, point);
			}
		}
	}
	lines.forEach((line, i) => {
		line.points = line.points.flatMap((point, at) => [...(extra.get(`${i},${at}`) ?? []).sort((a, b) => a.share - b.share).map((one) => one.point), point]).filter((point, k, all) => !k || !same(point, all[k - 1]));
	});
}

/** Everything in these squares, with streets cut at the edges joined again. */
export function thingsIn(squares: { x: number; y: number; bytes: Uint8Array }[]): Thing[] {
	const lines: Line[] = [];
	const shapes: (Omit<Thing, 'points'> & { points: XY[] })[] = [];
	/** Where streets pass from one square to the next. Both squares have the spot, sometimes a hair apart. */
	const edges = new Map<string, number[]>();
	const settle = (key: string, value: number): number => {
		const known = edges.get(key) ?? [];
		const near = known.find((one) => Math.abs(one - value) <= CLOSE + 1);
		if (near === undefined) edges.set(key, [...known, value]);
		return near ?? value;
	};
	for (const { x, y, bytes } of squares) {
		const { layers } = new VectorTile(new PbfReader(bytes));
		const [left, top] = [x * ACROSS, y * ACROSS];
		for (const name of ['roads', 'water', 'landuse']) {
			const layer = layers[name];
			for (let i = 0; i < (layer?.length ?? 0); i++) {
				const feature = layer.feature(i);
				const size = ACROSS / layer.extent;
				const parts = () => feature.loadGeometry().map((part) => part.map((p): XY => [p.x * size, p.y * size]));
				if (feature.type === 2 && name !== 'landuse') {
					const line = lineOf(name, feature.properties);
					if (!line) continue;
					for (const run of parts().flatMap((part) => cutLine(part, ACROSS, ACROSS))) {
						const points = run
							.map(([px, py]): XY => [left + Math.round(px), top + Math.round(py)])
							.map(([px, py]): XY => (px % ACROSS === 0 ? [px, settle(`x${px}`, py)] : py % ACROSS === 0 ? [settle(`y${py}`, px), py] : [px, py]))
							.filter((p, j, all) => !j || !same(p, all[j - 1]));
						if (points.length > 1) lines.push({ ...line, points });
					}
				} else if (feature.type === 3 && (name === 'water' || GREEN.test(String(feature.properties.kind)))) {
					for (const ring of parts()) {
						// Outlines run one way round and holes the other. A plain map does without the holes.
						const area = ring.reduce((sum, p, j) => sum + p[0] * ring[(j + 1) % ring.length][1] - ring[(j + 1) % ring.length][0] * p[1], 0);
						if (area > 0) shapes.push({ drawn: name === 'water' ? 'water' : 'park', walked: null, name: '', points: ring.map(([px, py]) => [left + px, top + py]) });
					}
				}
			}
		}
	}
	meet(lines);
	const all = 2 ** DEEPEST * ACROSS;
	const place = ([x, y]: XY): Point => ({ lng: (x / all) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / all))) * 180) / Math.PI });
	return [...shapes, ...lines].map(({ drawn, walked, name, points }) => ({ drawn, walked, name, points: points.map(place) }));
}

/** Reads what a kept map holds inside a box. */
export async function thingsOn(map: PMTiles, box: Box): Promise<Thing[]> {
	const squares = await Promise.all(squaresOver(box).map(async ([x, y]) => ({ x, y, tile: await map.getZxy(DEEPEST, x, y) })));
	return thingsIn(squares.flatMap(({ x, y, tile }) => (tile ? [{ x, y, bytes: new Uint8Array(tile.data) }] : [])));
}
