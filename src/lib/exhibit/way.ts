/**
 * The way of a walking tour, drawn on the server: the streets the archive keeps,
 * the line from stop to stop, and a number for each stop. The lines are in a box
 * of 900 across. Where the numbers and names go is given in percentages, so that
 * lettering keeps its size on a phone and on a wide page alike.
 */
import { layStreets, type StreetKind, type Streets } from '../shared/streets.ts';
import type { ExhibitTour } from './types.ts';

const ACROSS = 900;
const M_PER_DEG = 111320;
/** Rounding to two decimal places leaves a place within about 600 meters. */
const APPROX_METERS = 600;

export interface DrawnWay {
	/** Width over height. */
	shape: number;
	high: number;
	route: string;
	streets: { kind: StreetKind; area: boolean; d: string }[];
	names: { text: string; x: number; y: number; angle: number }[];
	spots: { n: number; name: string; x: number; y: number; approximate: boolean; /** Percent. */ r: number; /** Above or below its spot, when another stop is so close that the numbers would cover each other. */ lift: -1 | 0 | 1 }[];
	bar: number;
	barLabel: string;
}

/** Drawn this narrow, on a phone, numbers closer together than this would touch. */
const NARROW = 290;
const TOUCH = 24;

const short = (value: number) => Number(value.toFixed(2));

/** Beads along the way, so that no street's name lies under it. */
function alongside(line: { x: number; y: number }[]) {
	return line.slice(1).flatMap((to, i) => {
		const from = line[i];
		const steps = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 12));
		return Array.from({ length: steps }, (_, step) => ({ x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps, r: 5 }));
	});
}

/** Null when there is nothing a drawing would add to the list of stops. */
export function drawWay({ stops, route, streets }: Pick<ExhibitTour, 'stops' | 'route'> & { streets: Streets | null }): DrawnWay | null {
	const shown = stops.flatMap(({ n, name, point }) => (point ? [{ n, name, ...point }] : []));
	const exact = shown.filter((stop) => !stop.approximate);
	if (shown.length < 2 && !(exact.length && streets)) return null;
	// An approximate place is a wide area. When there are exact ones, they decide what the drawing covers.
	const fit = exact.length ? [...exact, ...(route ?? []).map(([lng, lat]) => ({ lat, lng }))] : shown;
	const edge = exact.length ? 0 : APPROX_METERS;
	const k = Math.max(0.05, Math.cos((fit[0].lat * Math.PI) / 180)) * M_PER_DEG;
	const [xs, ys] = [fit.map((p) => p.lng * k), fit.map((p) => p.lat * M_PER_DEG)];
	const [left, right, low, top] = [Math.min(...xs) - edge, Math.max(...xs) + edge, Math.min(...ys) - edge, Math.max(...ys) + edge];
	const [wide, tall] = [Math.max(right - left, 250), Math.max(top - low, 150)];
	const shape = Math.min(1.9, Math.max(1.2, wide / tall));
	const meters = Math.max(wide / 0.8, (tall / 0.74) * shape);
	const scale = ACROSS / meters;
	const high = ACROSS / shape;
	const project = ({ lat, lng }: { lat: number; lng: number }) => ({
		x: ACROSS / 2 + (lng * k - (left + right) / 2) * scale,
		y: high / 2 - (lat * M_PER_DEG - (low + top) / 2) * scale
	});

	const spots = shown
		.map((stop) => ({ ...stop, ...project(stop) }))
		// An area too big for this drawing, or off its edge, is left to the list.
		.filter((spot) => !spot.approximate || !exact.length || (APPROX_METERS * scale < high * 0.3 && spot.x > 0 && spot.x < ACROSS && spot.y > 0 && spot.y < high));
	const lifts: (-1 | 0 | 1)[] = spots.map(() => 0);
	for (let i = 0; i < spots.length; i++) {
		const [spot, next] = [spots[i], spots[i + 1]];
		const close = (other?: (typeof spots)[number]) => other && !other.approximate && !spot.approximate && (Math.hypot(other.x - spot.x, other.y - spot.y) / ACROSS) * NARROW < TOUCH;
		const before = spots.findLastIndex((other, j) => j < i && close(other));
		if (before >= 0) lifts[i] = lifts[before] === -1 ? 1 : -1;
		else if (close(next)) lifts[i] = spot.y <= next.y ? -1 : 1;
	}
	const line = (route && route.length > 1 ? route.map(([lng, lat]) => ({ lat, lng })) : exact.length > 1 ? exact : []).map(project);
	const under = streets
		? layStreets(streets, project, ACROSS, high, [
				...spots.map(({ x, y }) => ({ x, y, r: 24 })),
				...alongside(line),
				// The scale and the north arrow keep their corners.
				...[0, 1, 2, 3, 4, 5].map((i) => ({ x: 30 + i * 45, y: high * 0.94, r: 18 })),
				{ x: ACROSS * 0.97, y: high * 0.09, r: 30 }
			])
		: null;

	const steps = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000, 200000, 500000];
	const feet = steps.reduce((best, step) => (Math.abs(step * 1.609 - meters / 6) < Math.abs(best * 1.609 - meters / 6) ? step : best), steps[0]) * 1.609344;
	const miles = feet / 1609.344;
	return {
		shape: Number(shape.toFixed(3)),
		high: short(high),
		route: line.length > 1 ? `M${line.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}` : '',
		// Footpaths are only a tangle at this size.
		streets: (under?.paths ?? []).filter(({ kind }) => kind !== 'path'),
		names: (under?.labels ?? []).map(({ text, x, y, angle }) => ({ text, x: short((x / ACROSS) * 100), y: short((y / high) * 100), angle: short(angle) })),
		spots: spots.map(({ n, name, x, y, approximate }, i) => ({
			lift: lifts[i],
			n,
			name,
			x: short((x / ACROSS) * 100),
			y: short((y / high) * 100),
			approximate,
			r: approximate ? short(Math.max(3.5, ((APPROX_METERS * scale) / ACROSS) * 100 / Math.sqrt((1 + 1 / shape ** 2) / 2))) : 0
		})),
		bar: short((feet / meters) * 100),
		barLabel: miles >= 0.5 ? `${Number(miles.toFixed(1))} ${miles.toFixed(1) === '1.0' ? 'mile' : 'miles'}` : `${Math.round((feet * 3.28084) / 50) * 50} feet`
	};
}
