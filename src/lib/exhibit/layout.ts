/**
 * The arithmetic behind an exhibit's layout. All of it runs on the server, so a
 * page arrives already hung, with no measuring in the browser.
 */
import { english, type Translate } from '../i18n/say.ts';
import type { Entry, ExhibitItem, ExhibitPlace } from './types.ts';

/** Width over height. Pictures of unknown size are treated as a little wide. */
export function ratio(item: ExhibitItem): number {
	const { width, height } = item.image ?? {};
	return width && height ? width / height : item.image ? 1.3 : 0.9;
}

/** The space a picture is given among others. Very tall or very wide ones keep their shape inside it. */
export function shareOf(item: ExhibitItem): number {
	return round(Math.min(2.6, Math.max(0.62, ratio(item))));
}

/**
 * Splits pictures into rows, in order, so that every row is about as wide for
 * its height as the others. `target` is that width over height.
 */
export function hang(ratios: number[], target = 3.7): number[][] {
	const count = ratios.length;
	if (!count) return [];
	const total = ratios.reduce((sum, value) => sum + value, 0);
	const rows = Math.min(count, Math.max(1, Math.round(total / target)));
	const mean = total / rows;
	const upTo = [0];
	for (const value of ratios) upTo.push(upTo[upTo.length - 1] + value);
	const miss = (from: number, to: number) => (upTo[to] - upTo[from] - mean) ** 2;
	// best[r][n]: the least uneven way to put the first n pictures into r rows.
	const best: number[][] = [upTo.map((_, n) => (n ? Infinity : 0))];
	const cut: number[][] = [[]];
	for (let r = 1; r <= rows; r++) {
		best.push(upTo.map(() => Infinity));
		cut.push(upTo.map(() => 0));
		for (let n = r; n <= count; n++) {
			for (let from = r - 1; from < n; from++) {
				const cost = best[r - 1][from] + miss(from, n);
				if (cost < best[r][n]) {
					best[r][n] = cost;
					cut[r][n] = from;
				}
			}
		}
	}
	const out: number[][] = [];
	for (let r = rows, n = count; r > 0; r--) {
		const from = cut[r][n];
		out.unshift(Array.from({ length: n - from }, (_, i) => from + i));
		n = from;
	}
	return out;
}

/** The credit line, when everything on one wall came from the same place. Otherwise nothing. */
export function sharedCredit(items: Entry<ExhibitItem>[]): string {
	const first = items[0]?.thing.credit ?? '';
	return items.length > 1 && items.every(({ thing }) => thing.credit === first) ? first : '';
}

export const round = (value: number, places = 3): number => Number(value.toFixed(places));

/** 75 is "1:15". Longer than an hour is "1:02:03". */
export function clock(seconds: number): string {
	const total = Math.max(0, Math.floor(seconds));
	const pad = (n: number) => String(n).padStart(2, '0');
	const minutes = Math.floor(total / 60) % 60;
	return total >= 3600 ? `${Math.floor(total / 3600)}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}

/** Oldest first, undated last. Each entry says how long a stretch of time came before it. */
export function chronology(items: Entry<ExhibitItem>[]): { entry: Entry<ExhibitItem>; date: string; apart: 0 | 1 | 2 | 3 }[] {
	const year = (item: ExhibitItem) => (item.date_sort === null ? null : item.date_sort > 9999 ? Math.floor(item.date_sort / 10000) : item.date_sort);
	const sorted = items
		.map((entry, index) => ({ entry, index, sort: entry.thing.date_sort }))
		.sort((a, b) => scale(a.sort) - scale(b.sort) || a.index - b.index);
	return sorted.map(({ entry }, index) => {
		const before = index ? sorted[index - 1].entry.thing : null;
		const now = year(entry.thing);
		const then = before ? year(before) : null;
		const years = now !== null && then !== null ? now - then : 0;
		return {
			entry,
			date: before && before.date_text === entry.thing.date_text ? '' : entry.thing.date_text,
			apart: years >= 40 ? 3 : years >= 15 ? 2 : years >= 5 ? 1 : 0
		};
	});
}

/** Years and full dates on one scale. */
const scale = (sort: number | null) => (sort === null ? Infinity : sort > 9999 ? sort : sort * 10000);

/** Rounding to two decimal places leaves a place within about 600 meters. */
const APPROX_METERS = 600;
const M_PER_DEG = 111320;
/** The drawing is three wide by two tall. */
export const MAP_SHAPE = 1.5;

export interface Spot {
	id: string;
	n: number;
	name: string;
	approximate: boolean;
	/** Percent across and down. */
	x: number;
	y: number;
	/** Percent, for approximate places: how large the area is on this map. */
	r: number;
	showName: boolean;
	left: boolean;
}

/**
 * Places drawn on a plain grid, in percentages, so the drawing keeps its line
 * weights and lettering at any size. Null when no place has a point.
 */
export function drawMap(places: Entry<ExhibitPlace>[], t: Translate = english): { spots: Spot[]; across: number[]; down: number[]; bar: number; barLabel: string } | null {
	const points = places.flatMap(({ thing }, index) => (thing.point ? [{ id: thing.id, name: thing.name, n: index + 1, ...thing.point }] : []));
	if (!points.length) return null;
	const midLat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
	const k = Math.max(0.05, Math.cos((midLat * Math.PI) / 180)) * M_PER_DEG;
	const edge = (p: (typeof points)[number]) => (p.approximate ? APPROX_METERS : 0);
	const minX = Math.min(...points.map((p) => p.lng * k - edge(p)));
	const maxX = Math.max(...points.map((p) => p.lng * k + edge(p)));
	const minY = Math.min(...points.map((p) => p.lat * M_PER_DEG - edge(p)));
	const maxY = Math.max(...points.map((p) => p.lat * M_PER_DEG + edge(p)));
	// Fourteen percent is left clear on every side for names.
	const inner = 0.72;
	const width = Math.max((maxX - minX) / inner, ((maxY - minY) / inner) * MAP_SHAPE, 500);
	const height = width / MAP_SHAPE;
	const cx = (minX + maxX) / 2;
	const cy = (minY + maxY) / 2;

	const steps = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 2000000];
	const metres = steps.reduce((best, step) => (Math.abs(step * 1.609 - width / 6) < Math.abs(best * 1.609 - width / 6) ? step : best), steps[0]) * 1.609344;
	const miles = metres / 1609.344;
	const barLabel = miles >= 0.5 ? (miles === 1 ? t('1 mile') : t('{n} miles', { n: t.number(round(miles, 1)) })) : t('{n} feet', { n: t.number(Math.round((metres * 3.28084) / 50) * 50) });
	const bar = (metres / width) * 100;
	const lines = (step: number) => Array.from({ length: Math.max(0, Math.ceil(100 / step) - 1) }, (_, i) => round((i + 1) * step, 2));

	const taken: { x: number; y: number; w: number }[] = [];
	const spots = points.map((p) => {
		const x = 50 + ((p.lng * k - cx) / width) * 100;
		const y = 50 - ((p.lat * M_PER_DEG - cy) / height) * 100;
		// Names are fitted for a map about 42 characters wide in the reading size.
		const w = p.name.length * 1.15 + 4;
		const left = x + w > 97;
		const box = { x: left ? x - w : x, y, w };
		const clash =
			(left && x - w < 2) ||
			taken.some((t) => Math.abs(t.y - y) < 6 && box.x < t.x + t.w && t.x < box.x + box.w) ||
			points.some((o) => o !== p && near(o, box));
		if (!clash) taken.push(box);
		return {
			id: p.id,
			n: p.n,
			name: p.name,
			approximate: p.approximate,
			x: round(x, 2),
			y: round(y, 2),
			// A percentage radius is measured against the drawing's diagonal.
			r: round(Math.max(3.5, ((APPROX_METERS / width) * 100) / Math.sqrt((1 + 1 / MAP_SHAPE ** 2) / 2)), 2),
			showName: !clash,
			left
		};
	});
	return { spots, across: lines(bar), down: lines(bar * MAP_SHAPE), bar: round(bar, 2), barLabel };

	function near(o: (typeof points)[number], box: { x: number; y: number; w: number }) {
		const x = 50 + ((o.lng * k - cx) / width) * 100;
		const y = 50 - ((o.lat * M_PER_DEG - cy) / height) * 100;
		return Math.abs(y - box.y) < 5 && x > box.x - 1 && x < box.x + box.w + 1;
	}
}
