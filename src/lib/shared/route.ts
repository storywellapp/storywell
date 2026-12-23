import { smooth, type Box, type XY } from './streets.ts';

/** A line on the ground: longitude, latitude. */
export type Spot = [lng: number, lat: number];

const RAD = Math.PI / 180;
const M_PER_DEG = 111320;

/** Meters between two spots close to each other. */
export function apart(a: Spot, b: Spot): number {
	const k = Math.cos(((a[1] + b[1]) / 2) * RAD);
	return Math.hypot((b[0] - a[0]) * k, b[1] - a[1]) * M_PER_DEG;
}

/** Meters from the start of a line to each of its points. */
export function measure(line: Spot[]): number[] {
	let sum = 0;
	return line.map((spot, i) => (sum += i ? apart(line[i - 1], spot) : 0));
}

/** The spot so many meters along a line. */
export function spotAt(line: Spot[], steps: number[], meters: number): Spot {
	if (meters <= 0 || line.length < 2) return line[0];
	const i = steps.findIndex((step) => step >= meters);
	if (i < 1) return line.at(-1)!;
	const share = (meters - steps[i - 1]) / (steps[i] - steps[i - 1] || 1);
	const [a, b] = [line[i - 1], line[i]];
	return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
}

/** Which way a line leads at a point along it, in degrees from north. It looks a little back and further ahead, so that a corner is a turn and not a snap. */
export function headingAt(line: Spot[], steps: number[], meters: number, reach = 60): number {
	const end = steps.at(-1) ?? 0;
	const a = spotAt(line, steps, Math.max(0, Math.min(meters - reach / 3, end - reach)));
	const b = spotAt(line, steps, Math.min(end, meters + reach));
	const k = Math.cos(a[1] * RAD);
	return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) / RAD + 360) % 360;
}

/** The shorter way round from one direction to another, from -180 to 180. */
export const turn = (from: number, to: number): number => ((((to - from) % 360) + 540) % 360) - 180;

/*
 * The way from stop to stop along real streets. OpenStreetMap's streets are kept
 * with their crossings: two streets that share a corner share a point, and a road
 * that goes over another does not. Finding the way is a search from corner to corner.
 */

/** Meters a minute at 4.5 kilometers an hour, an easy walk. */
const PACE = 75;
export const walkMinutes = (meters: number): number => Math.max(1, Math.round(meters / PACE));

const UNIT = 1e6;
/** What a meter counts for. The middle of a quiet street is better than a sidewalk drawn beside it, because the line is then one with the street on the map. */
const COST = { street: 1, road: 1.06, path: 1.1, lane: 1.2, steps: 1.3, sidewalk: 1.6 } as const;
type WayKind = keyof typeof COST;
const WAY_KINDS = Object.keys(COST) as WayKind[];
/** A stop belongs to its street, even when a path or a sidewalk is nearer: this many meters nearer still does not count. */
const ASIDE = 35;
/** What goes first when there is too much to keep. */
const SPARE: WayKind[] = ['sidewalk', 'lane'];
/** A stop further than this from any street, in meters, gets a line of its own to the street. */
const FAR_FROM_STREET = 60;

/** Streets a person can walk. Each line is its kind and its points, in millionths of a degree, each a step from the one before, starting from the box's corner. */
export interface Ways {
	box: Box;
	lines: [number, number[]][];
}

export function waysQuery(box: Box): string {
	return `[out:json][timeout:25][maxsize:67108864][bbox:${box.join(',')}];
way["highway"~"^(trunk|primary|secondary|tertiary|trunk_link|primary_link|secondary_link|tertiary_link|unclassified|residential|living_street|pedestrian|service|footway|path|cycleway|steps|track|bridleway)$"]["service"!~"parking_aisle|driveway|drive-through"]["area"!="yes"];
out tags geom qt;`;
}

function wayKind(tags: Record<string, unknown>): WayKind | null {
	const highway = String(tags.highway ?? '');
	const foot = String(tags.foot ?? '');
	const welcome = /^(yes|designated|permissive)$/.test(foot);
	if (foot === 'no' || tags.motorroad === 'yes' || tags.area === 'yes') return null;
	if (!welcome && /^(no|private)$/.test(String(tags.access ?? ''))) return null;
	if (/^(trunk|primary|secondary|tertiary)(_link)?$/.test(highway)) return 'road';
	if (/^(unclassified|residential|living_street|pedestrian)$/.test(highway)) return 'street';
	if (highway === 'service') return 'lane';
	if (highway === 'steps') return 'steps';
	if (/^(sidewalk|crossing)$/.test(String(tags.footway ?? ''))) return 'sidewalk';
	return /^(footway|path|cycleway|track|bridleway)$/.test(highway) ? 'path' : null;
}

/** Turns OpenStreetMap's answer into streets with their crossings, in at most so many characters. */
export function waysFrom(answer: unknown, box: Box, most = 900_000): Ways | null {
	const elements = (answer as { elements?: unknown } | null)?.elements;
	if (!Array.isArray(elements)) return null;
	const [south, west, north] = box;
	const k = Math.cos((((south + north) / 2) * Math.PI) / 180);
	const found: { kind: WayKind; points: XY[] }[] = [];
	const uses = new Map<string, number>();
	for (const element of elements as { tags?: Record<string, unknown>; geometry?: ({ lat?: unknown; lon?: unknown } | null)[] }[]) {
		const kind = element?.tags && wayKind(element.tags);
		if (!kind || !Array.isArray(element.geometry)) continue;
		const points = element.geometry.flatMap((p) => (typeof p?.lat === 'number' && typeof p.lon === 'number' ? [[Math.round((p.lon - west) * UNIT), Math.round((p.lat - south) * UNIT)] as XY] : []));
		if (points.length < 2) continue;
		found.push({ kind, points });
		for (const point of points) uses.set(point.join(), (uses.get(point.join()) ?? 0) + 1);
	}
	const pack = (kept: typeof found): Ways => ({
		box,
		lines: kept.map(({ kind, points }) => {
			// Small bends go. A point where two streets meet stays, always.
			const out: XY[] = [points[0]];
			for (let from = 0, i = 1; i < points.length; i++) {
				if (i < points.length - 1 && uses.get(points[i].join())! < 2) continue;
				out.push(...smooth(points.slice(from, i + 1), k, (1.2 / M_PER_DEG) * UNIT).slice(1));
				from = i;
			}
			return [WAY_KINDS.indexOf(kind), out.flatMap(([x, y], i) => (i ? [x - out[i - 1][0], y - out[i - 1][1]] : [x, y]))];
		})
	});
	let kept = found;
	for (const drop of [null, ...SPARE]) {
		if (drop) kept = kept.filter(({ kind }) => kind !== drop);
		const ways = pack(kept);
		if (ways.lines.length && JSON.stringify(ways).length <= most) return ways;
	}
	return null;
}

/** The streets as corners and the steps between them. */
export interface Network {
	spots: Spot[];
	/** For each spot: which spots come next, how far they are, and what that counts for. */
	next: { to: number; meters: number; cost: number }[][];
	/** Which spots belong to the largest connected part. A stop is never put on a street that leads nowhere. */
	main: Uint8Array;
}

export function network({ box: [south, west], lines }: Ways): Network {
	const at = new Map<string, number>();
	const spots: Spot[] = [];
	const next: Network['next'] = [];
	const place = (x: number, y: number) => {
		const key = `${x},${y}`;
		let i = at.get(key);
		if (i === undefined) {
			at.set(key, (i = spots.length));
			spots.push([west + x / UNIT, south + y / UNIT]);
			next.push([]);
		}
		return i;
	};
	for (const [kindAt, steps] of lines) {
		const weight = COST[WAY_KINDS[kindAt]] ?? 1;
		let [x, y, last] = [0, 0, -1];
		for (let i = 0; i < steps.length; i += 2) {
			x += steps[i];
			y += steps[i + 1];
			const here = place(x, y);
			if (last >= 0 && last !== here) {
				const meters = apart(spots[last], spots[here]);
				next[last].push({ to: here, meters, cost: meters * weight });
				next[here].push({ to: last, meters, cost: meters * weight });
			}
			last = here;
		}
	}
	const part = new Int32Array(spots.length).fill(-1);
	let [best, size] = [-1, 0];
	for (let start = 0; start < spots.length; start++) {
		if (part[start] >= 0) continue;
		const todo = [start];
		part[start] = start;
		let long = 0;
		while (todo.length) {
			for (const { to, meters } of next[todo.pop()!]) {
				long += meters;
				if (part[to] < 0) todo.push(to), (part[to] = start);
			}
		}
		if (long > size) [best, size] = [start, long];
	}
	return { spots, next, main: Uint8Array.from(part, (value) => Number(value === best)) };
}

interface Snap {
	spot: Spot;
	/** The two corners it is between, and how far along, from 0 to 1. */
	a: number;
	b: number;
	share: number;
	meters: number;
	weight: number;
	/** How far the place itself is from the street. */
	off: number;
}

/** The nearest spot on a street. */
export function toStreet({ spots, next, main }: Network, from: Spot): Snap | null {
	const k = Math.cos(from[1] * RAD);
	let best: Snap | null = null;
	let least = Infinity;
	for (let a = 0; a < spots.length; a++) {
		if (!main[a]) continue;
		const ax = (spots[a][0] - from[0]) * k;
		const ay = spots[a][1] - from[1];
		for (const { to: b, meters, cost } of next[a]) {
			if (b < a) continue;
			const dx = (spots[b][0] - from[0]) * k - ax;
			const dy = spots[b][1] - from[1] - ay;
			const share = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
			const off = Math.hypot(ax + dx * share, ay + dy * share) * M_PER_DEG;
			const weight = Math.round((cost / meters) * 100) / 100;
			const far = off + (weight > COST.road ? ASIDE : 0);
			if (far >= least) continue;
			least = far;
			best = { a, b, share, meters, weight, off, spot: [spots[a][0] + (spots[b][0] - spots[a][0]) * share, spots[a][1] + (spots[b][1] - spots[a][1]) * share] };
		}
	}
	return best;
}

/** The easiest way between two spots on the streets, or null if they are not joined. */
function between(net: Network, from: Snap, to: Snap): Spot[] | null {
	const { spots, next } = net;
	const cost = new Map<number, number>();
	const back = new Map<number, number>();
	const done = new Set<number>();
	const heap: [number, number][] = [];
	const push = (entry: [number, number]) => {
		let i = heap.push(entry) - 1;
		for (; i && heap[(i - 1) >> 1][0] > entry[0]; i = (i - 1) >> 1) heap[i] = heap[(i - 1) >> 1];
		heap[i] = entry;
	};
	const pop = () => {
		const top = heap[0];
		const last = heap.pop()!;
		if (!heap.length) return top;
		let i = 0;
		for (;;) {
			let child = 2 * i + 1;
			if (child >= heap.length) break;
			if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
			if (heap[child][0] >= last[0]) break;
			heap[i] = heap[child];
			i = child;
		}
		heap[i] = last;
		return top;
	};
	const reach = (at: number, value: number, by: number) => {
		if (value >= (cost.get(at) ?? Infinity)) return;
		cost.set(at, value);
		back.set(at, by);
		push([value + apart(spots[at], to.spot), at]);
	};
	const length = (snap: Snap) => snap.meters * snap.weight;
	reach(from.a, length(from) * from.share, -1);
	reach(from.b, length(from) * (1 - from.share), -1);
	const same = (from.a === to.a && from.b === to.b) || (from.a === to.b && from.b === to.a);
	let best = same ? Math.abs(from.share - (from.a === to.a ? to.share : 1 - to.share)) * length(from) : Infinity;
	let end = -1;
	while (heap.length) {
		const [guess, at] = pop();
		if (guess >= best) break;
		if (done.has(at)) continue;
		done.add(at);
		const here = cost.get(at)!;
		for (const [corner, rest] of [[to.a, length(to) * to.share], [to.b, length(to) * (1 - to.share)]]) if (corner === at && here + rest < best) [best, end] = [here + rest, at];
		for (const step of next[at]) reach(step.to, here + step.cost, at);
	}
	if (best === Infinity) return null;
	const line: Spot[] = [to.spot];
	for (let at = end; at >= 0; at = back.get(at)!) line.push(spots[at]);
	line.push(from.spot);
	return line.reverse();
}

const round = ([lng, lat]: Spot): Spot => [Math.round(lng * UNIT) / UNIT, Math.round(lat * UNIT) / UNIT];
/** The same line without points on top of each other. */
const tidy = (line: Spot[]): Spot[] => line.map(round).filter((spot, i, all) => !i || spot[0] !== all[i - 1][0] || spot[1] !== all[i - 1][1]);

/** The way from one place to the next along the streets, past every spot in `via`. Null when no street joins them. */
export function findWay(net: Network, from: Spot, to: Spot, via: Spot[] = []): Spot[] | null {
	const snaps = [from, ...via, to].map((spot) => toStreet(net, spot));
	if (snaps.some((snap) => !snap)) return null;
	const line: Spot[] = snaps[0]!.off > FAR_FROM_STREET ? [from] : [];
	for (let i = 1; i < snaps.length; i++) {
		const stretch = between(net, snaps[i - 1]!, snaps[i]!);
		if (!stretch) return null;
		line.push(...stretch);
	}
	if (snaps.at(-1)!.off > FAR_FROM_STREET) line.push(to);
	const out = tidy(line);
	return out.length > 1 ? out : [round(from), round(to)];
}

/** One stop's public point. */
export interface RoutePoint {
	id: string;
	lat: number;
	lng: number;
}
/** What is kept for the step from one stop to the next. */
export interface Leg {
	from: string;
	to: string;
	/** A straight line, because a steward chose it or no street joins the two. */
	straight: boolean;
	/** Where a steward pulled it. */
	via: Spot[];
	line: Spot[];
}
/** One step of a tour, for the page. */
export interface RouteLeg {
	from: string;
	to: string;
	meters: number;
	minutes: number;
	/** Where it begins and ends on the whole route, from 0 to 1. */
	start: number;
	end: number;
	/** True when it does not follow streets, so that the meters are only as the crow flies. */
	straight: boolean;
}

const spotOf = ({ lng, lat }: RoutePoint): Spot => [lng, lat];
export const straightLeg = (from: RoutePoint, to: RoutePoint): Leg => ({ from: from.id, to: to.id, straight: true, via: [], line: [spotOf(from), spotOf(to)] });
export function streetLeg(net: Network, from: RoutePoint, to: RoutePoint, via: Spot[] = []): Leg {
	const line = findWay(net, spotOf(from), spotOf(to), via);
	return line ? { from: from.id, to: to.id, straight: false, via: via.map(round), line } : straightLeg(from, to);
}

/** The whole route as one line, with each step's length and time. */
export function layRoute(legs: Leg[]): { route: Spot[] | null; legs: RouteLeg[] } {
	const route: Spot[] = [];
	const marks: [number, number][] = [];
	for (const { line } of legs) {
		const last = route.at(-1);
		route.push(...(last && last[0] === line[0][0] && last[1] === line[0][1] ? line.slice(1) : line));
		marks.push([marks.length ? marks.at(-1)![1] : 0, route.length - 1]);
	}
	const steps = measure(route);
	const all = steps.at(-1) || 1;
	return {
		route: route.length > 1 ? route : null,
		legs: legs.map(({ from, to, straight }, i) => {
			const [a, b] = marks[i];
			const meters = Math.round(steps[b] - steps[a]);
			return { from, to, meters, minutes: walkMinutes(meters), start: steps[a] / all, end: steps[b] / all, straight };
		})
	};
}

/** Whether two spots are within so many meters of each other. */
export const near = (a: Spot, b: Spot, meters: number): boolean => apart(a, b) <= meters;

const isSpot = (value: unknown): value is Spot => Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 85;
/** How far a line may begin from its stop, and go around, in meters. */
const LOOSE = 500;

/** Reads what the Desk sent. Null when it does not fit the stops. */
export function readLegs(value: unknown, points: RoutePoint[]): Leg[] | null {
	if (!Array.isArray(value) || value.length !== points.length - 1) return null;
	const legs: Leg[] = [];
	for (const [i, one] of (value as Partial<Leg>[]).entries()) {
		const [from, to] = [points[i], points[i + 1]];
		if (one?.from !== from.id || one.to !== to.id) return null;
		if (one.straight === true) {
			legs.push(straightLeg(from, to));
			continue;
		}
		const { line, via } = one;
		if (!Array.isArray(line) || line.length < 2 || line.length > 4000 || !line.every(isSpot)) return null;
		if (!Array.isArray(via) || via.length > 12 || !via.every(isSpot)) return null;
		if (!near(line[0], spotOf(from), LOOSE) || !near(line.at(-1)!, spotOf(to), LOOSE)) return null;
		legs.push({ from: from.id, to: to.id, straight: false, via: via.map(round), line: tidy(line) });
	}
	return legs;
}
