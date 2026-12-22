/** Where the light falls in one room. Worked out once, when the room is built. */
import type { Room, Thing } from '../hang.ts';
import type { Palette } from './materials.ts';

type P = [number, number, number];

export interface Lamp {
	at: P;
	/** Toward what it lights. */
	to: P;
	strength: number;
	/** The cosine of the edge of its beam, and of where it begins to fade. */
	edge: number;
	core: number;
}

const minus = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Out from the wall a thing hangs on, toward the visitor. */
export const outward = (thing: Pick<Thing, 'yaw'>): P => [Math.round(Math.sin(thing.yaw)), 0, Math.round(Math.cos(thing.yaw))];

export function lampsFor(room: Room, palette: Palette): Lamp[] {
	return room.things.flatMap((thing) => {
		if (thing.kind === 'room') return [];
		const out = outward(thing);
		const reach = Math.min(1.5, 0.95 + thing.height * 0.25);
		const at: P = [thing.x + out[0] * reach, room.height - 0.16, thing.z + out[2] * reach];
		const to: P = [thing.x, thing.y, thing.z];
		const way = minus(to, at);
		const far = Math.hypot(...way);
		const aim: P = [way[0] / far, way[1] / far, way[2] / far];
		const facing: P = thing.kind === 'object' ? [0, 1, 0] : out;
		const half = Math.atan((Math.max(thing.width, thing.height * 0.8) / 2 + 0.34) / far);
		const words = thing.kind === 'text' || thing.kind === 'quote' || thing.kind === 'pointer';
		return [{ at, to: aim, strength: (palette.pool * (words ? 0.72 : 1) * far * far) / Math.max(0.3, -dot(aim, facing)), edge: Math.cos(half * 1.75), core: Math.cos(half * 0.62) }];
	});
}

/**
 * How bright one spot is, facing one way: the daylight panel overhead, light that
 * has already bounced around, corners that get less of it, and the lamps.
 */
export function brightness(room: Room, lamps: Lamp[], palette: Palette) {
	const [width, depth] = [room.right - room.left, room.near - room.far];
	const [cx, cz] = [(room.left + room.right) / 2, (room.near + room.far) / 2];
	const sky: P[] = [];
	for (const i of [-0.3, 0, 0.3]) for (const j of [-0.18, 0.18]) sky.push([cx + j * width, room.height, cz + i * depth]);
	const reach = room.height * room.height * 0.62;

	return (p: P, n: P, out: number[]) => {
		let base = palette.fill * (0.9 + 0.1 * (p[1] / room.height));
		// Corners and edges are a little darker, as they are in any real room.
		const near = (distance: number, face: number, depth: number, soft: number) => (face > 0.5 ? 1 : 1 - depth * Math.exp(-Math.max(0, distance) / soft));
		base *= near(p[1], Math.abs(n[1]), 0.24, 0.3) * near(room.height - p[1], Math.abs(n[1]), 0.15, 0.32);
		base *= near(p[0] - room.left, Math.abs(n[0]), 0.2, 0.42) * near(room.right - p[0], Math.abs(n[0]), 0.2, 0.42);
		base *= near(room.near - p[2], Math.abs(n[2]), 0.2, 0.42) * near(p[2] - room.far, Math.abs(n[2]), 0.2, 0.42);
		let day = 0;
		if (n[1] < -0.5) {
			// The ceiling glows around its own panel.
			const [dx, dz] = [Math.max(0, Math.abs(p[0] - cx) - width * 0.2), Math.max(0, Math.abs(p[2] - cz) - depth * 0.3)];
			day = 0.34 * Math.exp(-Math.hypot(dx, dz) / 0.7);
		} else {
			for (const s of sky) {
				const way = minus(s, p);
				const far = dot(way, way);
				const length = Math.sqrt(far);
				day += Math.max(0, dot(way, n) / length) * Math.max(0, way[1] / length) * (reach / (far + 1.2));
			}
			day /= sky.length;
		}
		let warm = 0;
		for (const lamp of lamps) {
			const way = minus(p, lamp.at);
			const far = dot(way, way);
			const length = Math.sqrt(far);
			const inside = dot(way, lamp.to) / length;
			if (inside <= lamp.edge) continue;
			const face = -dot(way, n) / length;
			if (face <= 0) continue;
			const t = Math.min(1, (inside - lamp.edge) / (lamp.core - lamp.edge));
			warm += (lamp.strength * face * t * t * (3 - 2 * t)) / far;
		}
		warm = warm / (1 + warm * 0.28);
		const cool = base + day * palette.sky;
		// Wood warms the light that comes back up from the floor.
		const glow = n[1] > 0.5 ? 0 : 0.07 * palette.fill * Math.exp(-p[1] / 0.9);
		out[0] = cool + warm * 1.02 + glow * 1.25;
		out[1] = cool + warm * 0.965 + glow * 0.85;
		out[2] = cool * 0.99 + warm * 0.86 + glow * 0.45;
	};
}
