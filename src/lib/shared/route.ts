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
