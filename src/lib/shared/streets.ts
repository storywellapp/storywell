/**
 * Streets, water, rail lines and parks for the drawn map. They come from
 * OpenStreetMap once, when a steward asks, and are kept as compact lines: whole
 * numbers, a hundred-thousandth of a degree each, counted from the corner of the
 * box, with every point after the first given as a step from the one before.
 */
import type { Point } from './geo.ts';

/** In the order they are drawn, from the bottom up. */
export const KINDS = ['park', 'water', 'river', 'rail', 'path', 'lane', 'street', 'road'] as const;
export type StreetKind = (typeof KINDS)[number];
/** Drawn as filled shapes. The others are lines. */
const AREAS: StreetKind[] = ['park', 'water'];
/** What goes first when there is too much to keep. */
const LEAST: StreetKind[] = ['path', 'lane', 'rail', 'park'];

/** South, west, north, east. */
export type Box = [number, number, number, number];

export interface Streets {
	box: Box;
	names: string[];
	/** Kind, name (-1 for none), then the points. */
	lines: [number, number, number[]][];
}

const UNIT = 1e5;
const M_PER_DEG = 111320;
/** Closer than this, in meters, a bend cannot be seen on a map of a walk. */
const SMOOTH = 2.5;

/**
 * The box to ask for. It reaches past the points on every side, because a map on
 * a wide screen shows more to the left and right than the walk itself covers.
 * Null when the points are too far apart for one map of streets.
 */
export function boxAround(points: Point[], mostKm2 = 30): Box | null {
	if (!points.length) return null;
	const south = Math.min(...points.map((p) => p.lat));
	const north = Math.max(...points.map((p) => p.lat));
	const west = Math.min(...points.map((p) => p.lng));
	const east = Math.max(...points.map((p) => p.lng));
	const k = Math.max(0.05, Math.cos((((south + north) / 2) * Math.PI) / 180));
	const across = Math.max(300, (east - west) * k * M_PER_DEG);
	const up = Math.max(300, (north - south) * M_PER_DEG);
	const make = (width: number, height: number): Box => {
		const dLat = height / 2 / M_PER_DEG;
		const dLng = width / 2 / M_PER_DEG / k;
		const round = (value: number) => Math.round(value * UNIT) / UNIT;
		return [round((south + north) / 2 - dLat), round((west + east) / 2 - dLng), round((south + north) / 2 + dLat), round((west + east) / 2 + dLng)];
	};
	for (const [width, height] of [
		[Math.max(across * 1.4, up * 2.5), Math.max(up * 1.35, across * 1.1)],
		[across * 1.15, up * 1.15]
	]) {
		if ((width * height) / 1e6 <= mostKm2) return make(width, height);
	}
	return null;
}

const ROADS = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/;
const STREETS = /^(unclassified|residential|living_street|pedestrian)$/;
const PATHS = /^(footway|path|cycleway|steps|track|bridleway)$/;

/** The question sent to OpenStreetMap: a box, and nothing else about the archive. */
export function overpassQuery(box: Box): string {
	return `[out:json][timeout:25][maxsize:67108864][bbox:${box.join(',')}];
(
way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|unclassified|residential|living_street|pedestrian)$"];
way["highway"="service"]["service"!~"parking_aisle|driveway|drive-through"]["name"];
way["highway"~"^(footway|path|cycleway|steps|track|bridleway)$"]["footway"!~"sidewalk|crossing"]["tunnel"!="yes"];
way["railway"~"^(rail|light_rail|tram)$"]["service"!~"."]["tunnel"!="yes"];
way["waterway"~"^(river|canal|stream)$"]["tunnel"!~"."];
way["natural"="water"];
way["leisure"~"^(park|garden|nature_reserve)$"];
way["landuse"~"^(cemetery|recreation_ground|village_green)$"];
);
out tags geom qt;
(
relation["natural"="water"];
relation["leisure"="park"];
);
out geom(${box.join(',')}) qt;`;
}

export type XY = [number, number];
interface Found {
	kind: StreetKind;
	name: string;
	points: XY[];
}

function kindOf(tags: Record<string, unknown>): StreetKind | null {
	const highway = String(tags.highway ?? '');
	if (ROADS.test(highway)) return 'road';
	if (STREETS.test(highway)) return 'street';
	if (highway === 'service') return 'lane';
	if (PATHS.test(highway)) return 'path';
	if (tags.railway) return 'rail';
	if (tags.waterway) return 'river';
	if (tags.natural === 'water') return 'water';
	if (tags.leisure || tags.landuse) return 'park';
	return null;
}

/** Joins lines that meet end to end, so one street is one line with one name. */
function join(lines: XY[][]): XY[][] {
	const key = (point: XY) => point.join();
	const left = lines.filter((line) => line.length > 1).map((line) => [...line]);
	const out: XY[][] = [];
	const ends = new Map<string, XY[][]>();
	const note = (line: XY[]) => {
		for (const end of [line[0], line.at(-1)!]) ends.set(key(end), [...(ends.get(key(end)) ?? []), line]);
	};
	left.forEach(note);
	const used = new Set<XY[]>();
	for (const line of left) {
		if (used.has(line)) continue;
		used.add(line);
		let whole = line;
		for (let grew = true; grew; ) {
			grew = false;
			if (key(whole[0]) === key(whole.at(-1)!)) break;
			for (const atEnd of [true, false]) {
				const end = key(atEnd ? whole.at(-1)! : whole[0]);
				const next = ends.get(end)?.find((other) => !used.has(other));
				if (!next) continue;
				used.add(next);
				const from = key(next[0]) === end ? next : [...next].reverse();
				whole = atEnd ? [...whole, ...from.slice(1)] : [...from.slice(1).reverse(), ...whole];
				grew = true;
			}
		}
		out.push(whole);
	}
	return out;
}

/** Leaves out bends too small to see. `k` makes a step east as long as a step north. */
export function smooth(line: XY[], k: number, limit: number): XY[] {
	if (line.length < 3) return line;
	const keep = new Uint8Array(line.length);
	keep[0] = keep[line.length - 1] = 1;
	const stack: [number, number][] = [[0, line.length - 1]];
	while (stack.length) {
		const [from, to] = stack.pop()!;
		const [ax, ay] = [line[from][0] * k, line[from][1]];
		const [dx, dy] = [line[to][0] * k - ax, line[to][1] - ay];
		const length = dx * dx + dy * dy;
		let far = 0;
		let at = -1;
		for (let i = from + 1; i < to; i++) {
			const [px, py] = [line[i][0] * k - ax, line[i][1] - ay];
			const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
			const off = Math.hypot(px - t * dx, py - t * dy);
			if (off > far) [far, at] = [off, i];
		}
		if (far > limit) {
			keep[at] = 1;
			stack.push([from, at], [at, to]);
		}
	}
	return line.filter((_, i) => keep[i]);
}

/** The stretches of a line that are inside the box. */
function cutLine(line: XY[], width: number, height: number): XY[][] {
	const out: XY[][] = [];
	let run: XY[] = [];
	for (let i = 1; i < line.length; i++) {
		const [a, b] = [line[i - 1], line[i]];
		const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
		let [from, to] = [0, 1];
		for (const [p, q] of [[-dx, a[0]], [dx, width - a[0]], [-dy, a[1]], [dy, height - a[1]]]) {
			if (p === 0) {
				if (q < 0) from = 2;
			} else if (p < 0) from = Math.max(from, q / p);
			else to = Math.min(to, q / p);
		}
		if (from > to) {
			if (run.length > 1) out.push(run);
			run = [];
			continue;
		}
		if (from > 0 || !run.length) {
			if (run.length > 1) out.push(run);
			run = [[a[0] + dx * from, a[1] + dy * from]];
		}
		run.push([a[0] + dx * to, a[1] + dy * to]);
		if (to < 1) {
			out.push(run);
			run = [];
		}
	}
	if (run.length > 1) out.push(run);
	return out;
}

/** The part of a shape that is inside the box. */
function cutArea(ring: XY[], width: number, height: number): XY[] {
	let shape = ring;
	for (const [axis, edge, side] of [[0, 0, 1], [0, width, -1], [1, 0, 1], [1, height, -1]] as const) {
		const inside = (p: XY) => (p[axis] - edge) * side >= 0;
		const next: XY[] = [];
		shape.forEach((p, i) => {
			const before = shape[(i + shape.length - 1) % shape.length];
			if (inside(p) !== inside(before)) {
				const t = (edge - before[axis]) / (p[axis] - before[axis]);
				next.push([before[0] + (p[0] - before[0]) * t, before[1] + (p[1] - before[1]) * t]);
			}
			if (inside(p)) next.push(p);
		});
		shape = next;
		if (shape.length < 3) return [];
	}
	return shape;
}

/** Turns OpenStreetMap's answer into compact lines that fit in `most` characters, or null if it holds no streets that can be drawn. */
export function fromOverpass(answer: unknown, box: Box, most = 150_000): Streets | null {
	const elements = (answer as { elements?: unknown } | null)?.elements;
	if (!Array.isArray(elements)) return null;
	const [south, west, north, east] = box;
	const width = Math.round((east - west) * UNIT);
	const height = Math.round((north - south) * UNIT);
	const k = Math.cos((((south + north) / 2) * Math.PI) / 180);
	const read = (geometry: unknown): XY[] =>
		(Array.isArray(geometry) ? geometry : []).flatMap((point: { lat?: unknown; lon?: unknown } | null) =>
			typeof point?.lat === 'number' && typeof point.lon === 'number' ? [[(point.lon - west) * UNIT, (point.lat - south) * UNIT] as XY] : []
		);

	const groups = new Map<string, Found & { lines: XY[][] }>();
	const put = (kind: StreetKind, name: string, points: XY[]) => {
		const key = `${kind} ${name}`;
		if (!groups.has(key)) groups.set(key, { kind, name, points: [], lines: [] });
		groups.get(key)!.lines.push(points);
	};
	const shapes: Found[] = [];
	for (const element of elements as { type?: string; tags?: Record<string, unknown>; geometry?: unknown; members?: { role?: string; geometry?: unknown }[] }[]) {
		const kind = element?.tags && kindOf(element.tags);
		if (!kind) continue;
		const name = String(element.tags!.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
		if (element.type === 'relation') {
			// Only what closes into a whole shape. An edge that leaves the box is dropped, not guessed at.
			const edges = (element.members ?? []).filter((member) => member.role !== 'inner').map((member) => read(member.geometry));
			for (const ring of join(edges)) if (ring.length > 3 && ring[0].join() === ring.at(-1)!.join()) shapes.push({ kind, name: '', points: ring });
		} else if (AREAS.includes(kind)) shapes.push({ kind, name: '', points: read(element.geometry) });
		else put(kind, name, read(element.geometry));
	}

	const limit = (SMOOTH / M_PER_DEG) * UNIT;
	const found: Found[] = [];
	for (const { kind, points } of shapes) {
		const cut = cutArea(smooth(points, k, limit), width, height);
		if (cut.length > 2) found.push({ kind, name: '', points: cut });
	}
	for (const { kind, name, lines } of groups.values()) {
		for (const line of join(lines)) for (const run of cutLine(smooth(line, k, limit), width, height)) found.push({ kind, name, points: run });
	}
	if (!found.some(({ kind }) => !AREAS.includes(kind))) return null;

	const pack = (kept: Found[]): Streets => {
		const names = [...new Set(kept.map(({ name }) => name).filter(Boolean))];
		const at = new Map(names.map((name, i) => [name, i]));
		const lines = kept
			.map(({ kind, name, points }): Streets['lines'][number] => {
				let [px, py] = [0, 0];
				const steps: number[] = [];
				for (const [x, y] of points) {
					const [rx, ry] = [Math.round(x), Math.round(y)];
					if (steps.length && rx === px && ry === py) continue;
					steps.push(rx - px, ry - py);
					[px, py] = [rx, ry];
				}
				return [KINDS.indexOf(kind), at.get(name) ?? -1, steps];
			})
			.filter(([, , steps]) => steps.length >= 4)
			.sort((a, b) => a[0] - b[0]);
		return { box, names, lines };
	};
	let kept = found;
	for (const drop of [null, ...LEAST]) {
		if (drop) kept = kept.filter(({ kind, name }) => kind !== drop || (name && drop !== 'path'));
		const streets = pack(kept);
		if (JSON.stringify(streets).length <= most) return streets.lines.length ? streets : null;
	}
	return null;
}

export interface StreetLabel {
	text: string;
	x: number;
	y: number;
	angle: number;
	kind: StreetKind;
}

interface Taken {
	x: number;
	y: number;
	r: number;
}

/**
 * The lines as one path for each kind, and the names that fit: each once, along
 * the straightest stretch of its street, and never over a stop or another name.
 */
export function layStreets(
	streets: Streets,
	project: (point: Point) => { x: number; y: number },
	width: number,
	height: number,
	taken: Taken[] = []
): { paths: { kind: StreetKind; area: boolean; d: string }[]; labels: StreetLabel[] } {
	const paths = new Map<StreetKind, string[]>();
	const stretches: { name: string; kind: StreetKind; length: number; a: XY; b: XY }[] = [];
	const [south, west] = streets.box;
	for (const [kindAt, nameAt, steps] of streets.lines) {
		const kind = KINDS[kindAt];
		if (!kind) continue;
		const line: XY[] = [];
		let [x, y] = [0, 0];
		for (let i = 0; i < steps.length; i += 2) {
			x += steps[i];
			y += steps[i + 1];
			const p = project({ lat: south + y / UNIT, lng: west + x / UNIT });
			line.push([p.x, p.y]);
		}
		const xs = line.map((p) => p[0]);
		const ys = line.map((p) => p[1]);
		if (Math.max(...xs) < 0 || Math.max(...ys) < 0 || Math.min(...xs) > width || Math.min(...ys) > height) continue;
		const area = AREAS.includes(kind);
		if (!paths.has(kind)) paths.set(kind, []);
		paths.get(kind)!.push(line.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + (area ? 'Z' : ''));
		const name = streets.names[nameAt];
		if (!name || kind === 'rail') continue;
		// A stretch goes on until the street turns by more than about ten degrees. Only the part on the map counts.
		for (const run of cutLine(line.map(([px, py]) => [px - 6, py - 6]), width - 12, height - 12)) {
			let from = 0;
			for (let i = 1; i < run.length; i++) {
				const [a, b, c] = [run[from], run[i], run[i + 1]];
				const turn = c ? Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))) : 9;
				if (turn < 0.18) continue;
				stretches.push({ name, kind, length: Math.hypot(b[0] - a[0], b[1] - a[1]), a: [a[0] + 6, a[1] + 6], b: [b[0] + 6, b[1] + 6] });
				from = i;
			}
		}
	}
	const full = [...taken];
	const labels: StreetLabel[] = [];
	const said = new Set<string>();
	stretches.sort((p, q) => KINDS.indexOf(q.kind) - KINDS.indexOf(p.kind) || q.length - p.length);
	for (const { name, kind, length, a, b } of stretches) {
		const long = name.length * 5.7 + 10;
		if (said.has(name) || length < long) continue;
		let angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
		if (angle > 90) angle -= 180;
		if (angle <= -90) angle += 180;
		const [ux, uy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
		// The middle first, then toward either end.
		const spare = (length - long) / 2;
		const place = [0, 0.5, -0.5, 1, -1]
			.map((share) => ({ x: (a[0] + b[0]) / 2 + ux * spare * share, y: (a[1] + b[1]) / 2 + uy * spare * share }))
			.find(({ x, y }) => beads(x, y, ux, uy, long).every((bead) => full.every((t) => Math.hypot(t.x - bead.x, t.y - bead.y) > t.r + bead.r)));
		if (!place) continue;
		said.add(name);
		full.push(...beads(place.x, place.y, ux, uy, long));
		labels.push({ text: name, x: place.x, y: place.y, angle, kind });
	}
	return { paths: KINDS.flatMap((kind) => (paths.has(kind) ? [{ kind, area: AREAS.includes(kind), d: paths.get(kind)!.join('') }] : [])), labels };
}

/** A name as a row of circles, which is enough to tell whether two names touch. */
function beads(x: number, y: number, ux: number, uy: number, long: number): Taken[] {
	const count = Math.max(1, Math.round(long / 12));
	return Array.from({ length: count }, (_, i) => {
		const off = ((i + 0.5) / count - 0.5) * long;
		return { x: x + ux * off, y: y + uy * off, r: 7 };
	});
}
