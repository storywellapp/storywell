/** Builds one room: its shell, and everything that hangs in it, ready for its pictures. */
import type { Translate } from '../../i18n/say.ts';
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Material, type Object3D, type ShaderMaterial, type Texture, type Vector2 } from 'three';
import { CARD, WALL, type Room, type Thing } from '../hang.ts';
import { add, basis, Builder, from, type Basis, type P } from './builder.ts';
import { cards, heading, slip, words } from './lettering.ts';
import { brightness, lampsFor, outward } from './light.ts';
import { artMaterial, builtMaterial, floorMaterial, lightMap, printed, wallMaterial, type Palette } from './materials.ts';

/** What every room shares. */
export interface Shared {
	t?: Translate;
	palette: Palette;
	plaster: Texture;
	wood: Texture;
	/** For frames and furniture. */
	grain: Texture;
	shadow: Texture;
	mirror: { value: Texture | null };
	screen: { value: Vector2 };
	strength: { value: number };
}

export interface BuiltRoom {
	room: Room;
	group: Group;
	/** Hidden while the room is drawn upside down for its reflection. */
	floor: Mesh;
	/** One for each picture, waiting for its image. */
	art: Map<Thing, Mesh<PlaneGeometry, ShaderMaterial>>;
	cloths: Map<Thing, Mesh>;
	/** Flat shapes to tap on. */
	targets: Mesh[];
	/** Fills the far doorway until the next room is there. */
	door: Mesh | null;
	entrance: Mesh | null;
	dispose(): void;
}

const WHITE = new Color(1, 1, 1);
const BLACK = new Color(0, 0, 0);
const CAN = new Color('#fff2d6');

export function buildRoom(room: Room, shared: Shared, covered: (thing: Thing) => boolean): BuiltRoom {
	const { palette } = shared;
	const group = new Group();
	const owned: { dispose(): void }[] = [];
	const own = <T extends { dispose(): void }>(thing: T): T => (owned.push(thing), thing);
	const hold = <T extends Object3D>(thing: T): T => (group.add(thing), (thing.matrixAutoUpdate = false), thing.updateMatrix(), thing);
	const lamps = lampsFor(room, palette);
	const bright = brightness(room, lamps, palette);
	const seen = (p: P, n: P) => {
		const out = [0, 0, 0];
		bright(p, n, out);
		return (out[0] + out[1] + out[2]) / 3;
	};

	const [width, depth, height] = [room.right - room.left, room.near - room.far, room.height];
	const [cx, cz] = [(room.left + room.right) / 2, (room.near + room.far) / 2];
	const built = new Builder();
	const shadows = new Builder();

	/* The shell. Every surface carries the light baked for it. */
	const surface = (rects: [P, P, P, P][], light: (p: P) => [number, number], grain: (p: P) => [number, number], material: Material) => {
		const made = own(new BufferGeometry());
		const points = rects.flat();
		made.setAttribute('position', new BufferAttribute(new Float32Array(points.flat()), 3));
		made.setAttribute('uv', new BufferAttribute(new Float32Array(points.flatMap(grain)), 2));
		made.setAttribute('lit', new BufferAttribute(new Float32Array(points.flatMap(light)), 2));
		made.setIndex(rects.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((n) => n + i * 4)));
		return hold(new Mesh(made, own(material)));
	};
	/** One wall as its visitor sees it, from its lower left corner, with a hole for a doorway. */
	const wall = (corner: P, right: P, n: P, length: number, hole: { from: number; to: number; height: number } | null) => {
		const at = (u: number, y: number): P => add([corner[0], y, corner[2]], right, u);
		const rects: [P, P, P, P][] = [];
		const rect = (a: number, b: number, low: number, high: number) => b - a > 0.001 && rects.push([at(a, low), at(b, low), at(b, high), at(a, high)]);
		if (hole) {
			rect(0, hole.from, 0, height);
			rect(hole.to, length, 0, height);
			rect(hole.from, hole.to, hole.height, height);
		} else rect(0, length, 0, height);
		const light = own(lightMap(Math.min(160, Math.ceil(length * 20)), Math.ceil(height * 20), (u, v, out) => bright(at(u * length, v * height), n, out)));
		const along = (p: P) => (p[0] - corner[0]) * right[0] + (p[2] - corner[2]) * right[2];
		surface(rects, (p) => [along(p) / length, p[1] / height], (p) => [along(p) / 2.6, p[1] / 2.6], wallMaterial(palette.wall, shared.plaster, light));

		// A dark line where the wall meets the floor, and a low board above it.
		for (const [a, b] of hole ? [[0, hole.from], [hole.to, length]] : [[0, length]]) {
			const c = (u: number, y: number, out: number): P => add(at(u, y), n, out);
			const tone = palette.wall;
			built.quad([c(a, 0.002, 0.003), c(b, 0.002, 0.003), c(b, 0.018, 0.003), c(a, 0.018, 0.003)], tone, 0.16);
			built.quad([c(a, 0.018, 0.014), c(b, 0.018, 0.014), c(b, 0.1, 0.014), c(a, 0.1, 0.014)], tone, [0.6, 0.6, 0.7, 0.7].map((s) => s * (palette.fill + palette.sky * 0.35) * 1.25) as [number, number, number, number]);
			built.quad([c(a, 0.1, 0.014), c(b, 0.1, 0.014), c(b, 0.1, 0), c(a, 0.1, 0)], tone, (palette.fill + palette.sky) * 0.92);
		}
	};
	const doorway = (door: Room['exit'], start: number) => door && { from: Math.abs(door.x - start) - door.width / 2, to: Math.abs(door.x - start) + door.width / 2, height: door.height };
	wall([room.left, 0, room.near], [0, 0, -1], [1, 0, 0], depth, null);
	wall([room.left, 0, room.far], [1, 0, 0], [0, 0, 1], width, doorway(room.exit, room.left));
	wall([room.right, 0, room.far], [0, 0, 1], [-1, 0, 0], depth, null);
	wall([room.right, 0, room.near], [-1, 0, 0], [0, 0, -1], width, doorway(room.entrance, room.right));

	const flat = (y: number, up: 1 | -1, more: [P, P, P, P][] = []) => {
		const rects: [P, P, P, P][] = [[[room.left, y, room.near], [room.right, y, room.near], [room.right, y, room.far], [room.left, y, room.far]], ...more];
		if (up < 0) rects.forEach((rect) => rect.reverse());
		const light = own(lightMap(Math.ceil(width * 12), Math.ceil(depth * 12), (u, v, out) => bright([room.left + u * width, y, room.near - v * depth], [0, up, 0], out)));
		return [rects, (p: P): [number, number] => [(p[0] - room.left) / width, (room.near - p[2]) / depth], light] as const;
	};
	const threshold: [P, P, P, P][] = room.exit ? [[[room.exit.x - room.exit.width / 2, 0, room.far], [room.exit.x + room.exit.width / 2, 0, room.far], [room.exit.x + room.exit.width / 2, 0, room.far - WALL], [room.exit.x - room.exit.width / 2, 0, room.far - WALL]]] : [];
	const [floorRects, floorUv, floorLight] = flat(0, 1, threshold);
	const floor = surface(floorRects, floorUv, (p) => [p[0] / 2.1, p[2] / 2.9], floorMaterial(shared.wood, floorLight, shared.mirror, shared.screen, shared.strength));
	const [skyRects, skyUv, skyLight] = flat(height, -1);
	surface(skyRects, skyUv, (p) => [p[0] / 3, p[2] / 3], wallMaterial(palette.ceiling, shared.plaster, skyLight));

	/* The daylight panel, and the lamps on their track. */
	if (palette.sky > 0.2) {
		const [w, d] = [width * 0.4, depth * 0.6];
		const down: Basis = { at: [cx, height, cz], right: [1, 0, 0], up: [0, 0, -1], out: [0, -1, 0] };
		built.quad([from(down, -w / 2, -d / 2, 0.004), from(down, w / 2, -d / 2, 0.004), from(down, w / 2, d / 2, 0.004), from(down, -w / 2, d / 2, 0.004)], new Color('#fdfbf4'), 1);
		built.ring(down, [w + 0.09, d + 0.09, 0.03], [w, d, 0.03], palette.ceiling, { top: 0.86, right: 0.86, bottom: 0.86, left: 0.86 });
		built.ring(down, [w, d, 0.03], [w, d, 0.004], palette.ceiling, { top: 0.98, right: 0.98, bottom: 0.98, left: 0.98 });
		built.ring(down, [w + 0.09, d + 0.09, 0], [w + 0.09, d + 0.09, 0.03], palette.ceiling, { top: 0.7, right: 0.7, bottom: 0.7, left: 0.7 });
		const bars = Math.max(2, Math.round(d / 1.1));
		for (let n = 1; n < bars; n++) {
			const v = -d / 2 + (d * n) / bars;
			built.quad([from(down, -w / 2, v - 0.012, 0.008), from(down, w / 2, v - 0.012, 0.008), from(down, w / 2, v + 0.012, 0.008), from(down, -w / 2, v + 0.012, 0.008)], palette.ceiling, 0.84);
		}
		built.quad([from(down, -0.012, -d / 2, 0.008), from(down, 0.012, -d / 2, 0.008), from(down, 0.012, d / 2, 0.008), from(down, -0.012, d / 2, 0.008)], palette.ceiling, 0.84);
	}
	const inset = 1.05;
	const rail = (a: P, b: P) => built.rod(a, b, 0.014, palette.metal, 1, 0.014, 4);
	const y = height - 0.05;
	rail([room.left + inset, y, room.near - 0.4], [room.left + inset, y, room.far + 0.4]);
	rail([room.right - inset, y, room.near - 0.4], [room.right - inset, y, room.far + 0.4]);
	rail([room.left + 0.4, y, room.far + inset], [room.right - 0.4, y, room.far + inset]);
	for (const lamp of lamps.filter((one, n) => lamps[n - 1]?.at !== one.at)) {
		const top: P = [lamp.at[0], height - 0.06, lamp.at[2]];
		built.rod(top, add(top, [0, -0.07, 0]), 0.009, palette.metal, 1, 0.009, 6);
		const start = add(add(top, [0, -0.09, 0]), lamp.to, -0.05);
		built.rod(start, add(start, lamp.to, 0.15), 0.032, palette.metal, 1.25, 0.04, 12, { tone: CAN, shade: 1 });
	}

	/* Doorways show how thick the walls are. */
	const reveal = (door: NonNullable<Room['exit']>, z: number) => {
		const [a, b, h] = [door.x - door.width / 2, door.x + door.width / 2, door.height];
		const lit = palette.fill + palette.sky * 0.5;
		const tone = palette.wall;
		built.quad([[a, 0, z], [a, 0, z - WALL], [a, h, z - WALL], [a, h, z]], tone, [0.7, 0.78, 0.9, 0.84].map((s) => s * lit) as [number, number, number, number]);
		built.quad([[b, 0, z - WALL], [b, 0, z], [b, h, z], [b, h, z - WALL]], tone, [0.82, 0.76, 0.9, 0.95].map((s) => s * lit) as [number, number, number, number]);
		built.quad([[a, h, z], [a, h, z - WALL], [b, h, z - WALL], [b, h, z]], tone, [0.66, 0.74, 0.74, 0.66].map((s) => s * lit) as [number, number, number, number]);
	};
	if (room.exit) reveal(room.exit, room.far);
	const filled = (door: Room['exit'], z: number, turn: number) => {
		if (!door) return null;
		// The start of a room that is not here yet: a lit wall some way off, and the floor that leads to it.
		const panel = new Builder();
		const b = basis([door.x, 0, z], turn);
		const lit = palette.fill + palette.sky * 0.45;
		const [w, h, d] = [3.2, 3.5, 4.2];
		// Paler than the boards themselves, as polish looks from far away.
		const board = new Color(palette.boards[0]).lerp(palette.wall, 0.42);
		panel.quad([from(b, -w, 0, -d), from(b, w, 0, -d), from(b, w, h, -d), from(b, -w, h, -d)], palette.wall, [lit * 0.84, lit * 0.84, lit * 0.98, lit * 0.98]);
		panel.quad([from(b, -w, 0, 0), from(b, w, 0, 0), from(b, w, 0, -d), from(b, -w, 0, -d)], board, [lit * 0.84, lit * 0.84, lit * 0.94, lit * 0.94], 0.25);
		panel.quad([from(b, -w, h, -d), from(b, w, h, -d), from(b, w, h, 0), from(b, -w, h, 0)], palette.ceiling, lit * 0.8);
		panel.quad([from(b, -w, 0, 0), from(b, -w, 0, -d), from(b, -w, h, -d), from(b, -w, h, 0)], palette.wall, lit * 0.76);
		panel.quad([from(b, w, 0, -d), from(b, w, 0, 0), from(b, w, h, 0), from(b, w, h, -d)], palette.wall, lit * 0.8);
		panel.quad([from(b, -w, 0.018, -d + 0.014), from(b, w, 0.018, -d + 0.014), from(b, w, 0.1, -d + 0.014), from(b, -w, 0.1, -d + 0.014)], palette.wall, lit * 0.94);
		panel.quad([from(b, -w, 0, -d + 0.01), from(b, w, 0, -d + 0.01), from(b, w, 0.018, -d + 0.01), from(b, -w, 0.018, -d + 0.01)], palette.wall, 0.16);
		return hold(new Mesh(own(panel.geometry()), builtIn));
	};

	/* What hangs. */
	const builtIn = own(builtMaterial(shared.grain));
	const art: BuiltRoom['art'] = new Map();
	const cloths: BuiltRoom['cloths'] = new Map();
	const targets: Mesh[] = [];
	const lettering = (canvas: HTMLCanvasElement, w: number, h: number, b: Basis, yaw: number, lit = 1) => {
		const material = own(new MeshBasicMaterial({ map: own(printed(canvas)), transparent: true, depthWrite: false, toneMapped: false }));
		material.color.setScalar(lit);
		const mesh = new Mesh(own(new PlaneGeometry(w, h)), material);
		mesh.position.set(...b.at);
		mesh.rotation.y = yaw;
		mesh.renderOrder = 3;
		return hold(mesh);
	};
	const behind = (b: Basis, w: number, h: number, dark = 1) => {
		const low = (soft: number, drop: number, wider: number, strength: number) =>
			shadows.shadow(from(b, -w / 2 - soft - wider + 0.006, -h / 2 - soft - drop, 0.0025), b.right, b.up, w + (soft + wider) * 2 - 0.012, h + soft * 2 + drop - 0.02, soft * 2, strength * dark, BLACK);
		low(0.022, 0.012, 0, palette.shadow * 0.95);
		low(0.11, 0.1, 0.02, palette.shadow * 0.62);
	};
	const onFloor = (x: number, z: number, w: number, d: number, soft: number, dark: number) =>
		shadows.shadow([x - w / 2 - soft, 0.002, z + d / 2 + soft], [1, 0, 0], [0, 0, -1], w + soft * 2, d + soft * 2, soft * 2, dark, BLACK);

	const labelled = room.things.filter((thing) => thing.entry && thing.kind !== 'quote' && thing.kind !== 'room');
	const sheet = labelled.length ? cards(labelled, palette) : null;
	const sheets = new Builder();

	for (const thing of room.things) {
		if (thing.kind === 'room') continue;
		const out = outward(thing);
		const b = basis([thing.x, thing.y, thing.z], thing.yaw);
		const lit = Math.min(1.06, seen([thing.x + out[0] * 0.03, thing.y, thing.z + out[2] * 0.03], out));
		const target = new Mesh(own(new PlaneGeometry(thing.width + 0.12, thing.height + 0.16)));
		target.position.set(...from(b, 0, 0, thing.kind === 'object' ? 0.2 : 0.05));
		target.rotation.y = thing.yaw;
		target.userData.at = thing.at;
		target.visible = false;
		target.updateMatrixWorld();
		targets.push(target);
		own(target.material as Material);

		const card = (right: number, up: number, base: Basis = b) => {
			const place = sheet?.places.get(thing);
			if (!place) return;
			const [u0, v0, u1, v1] = place;
			const [w, h] = [CARD.width / 2, CARD.height / 2];
			const c = { ...base, at: from(base, right, up, 0) };
			sheets.quad([from(c, -w, -h, 0.006), from(c, w, -h, 0.006), from(c, w, h, 0.006), from(c, -w, h, 0.006)], WHITE, Math.min(1, seen(from(c, 0, 0, 0.01), out) * 0.98), 0, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
			built.ring(c, [CARD.width, CARD.height, 0], [CARD.width, CARD.height, 0.0058], palette.mat, { top: 1, right: 0.75, bottom: 0.5, left: 0.7 });
			shadows.shadow(from(c, -w - 0.006, -h - 0.014, 0.002), c.right, c.up, CARD.width + 0.012, CARD.height + 0.012, 0.014, palette.shadow * 0.8, BLACK);
		};

		if (thing.kind === 'picture' || thing.kind === 'slip') {
			const { width: w, height: h, mat, rail: edge } = thing.art!;
			const [mw, mh] = [w + mat * 2, h + mat * 2];
			const [ow, oh] = [thing.width, thing.height];
			const [backs, front, bed] = [0.012, 0.012 + Math.max(0.026, edge * 1.25), 0.02];
			behind(b, ow, oh);
			const tone = palette.frame;
			const s = lit;
			built.ring(b, [ow, oh, backs], [ow, oh, front - 0.003], tone, { top: 1.3 * s, right: 0.72 * s, bottom: 0.4 * s, left: 0.66 * s }, 1);
			built.ring(b, [ow, oh, front - 0.003], [ow - 0.005, oh - 0.005, front], tone, { top: 1.45 * s, right: 1.08 * s, bottom: 0.72 * s, left: 1.02 * s }, 1);
			built.ring(b, [ow - 0.005, oh - 0.005, front], [mw + 0.005, mh + 0.005, front], tone, { top: 1.04 * s, right: 0.96 * s, bottom: 0.9 * s, left: 0.93 * s }, 1);
			built.ring(b, [mw + 0.005, mh + 0.005, front], [mw, mh, bed], tone, { top: 0.4 * s, right: 0.62 * s, bottom: 1.25 * s, left: 0.58 * s }, 1);
			if (mat > 0) {
				// The frame's edge darkens the mat beside it, most of all along the top.
				const fade = Math.min(0.02, mat * 0.45);
				const [fw, fh] = [mw - fade * 2, mh - fade * 2];
				built.ring(b, [mw, mh, bed], [fw, fh, bed], palette.mat, { top: 0.98 * s, right: 0.99 * s, bottom: s, left: 0.985 * s }, 0, 0.8);
				built.ring(b, [fw, fh, bed], [w + 0.006, h + 0.006, bed], palette.mat, { top: 0.985 * s, right: 0.99 * s, bottom: s, left: 0.985 * s });
				built.ring(b, [w + 0.006, h + 0.006, bed], [w, h, bed - 0.003], WHITE, { top: 0.72 * s, right: 0.9 * s, bottom: 1.02 * s, left: 0.84 * s });
			}
			const plane = own(new PlaneGeometry(w, h));
			if (thing.kind === 'slip') {
				const made = own(artMaterial({ width: w, height: h }, s));
				made.uniforms.map.value = own(printed(slip(thing, palette).canvas));
				made.uniforms.ready.value = 1;
				placed(new Mesh(plane, made), from(b, 0, 0, bed - 0.003), thing.yaw);
			} else {
				art.set(thing, placed(new Mesh(plane, own(artMaterial({ width: w, height: h }, Math.min(1, s)))), from(b, 0, 0, bed - 0.003), thing.yaw));
				if (thing.entry!.thing.content_note) {
					const cloth = hold(new Mesh(own(drape(b, ow, oh, front, palette, s)), builtIn));
					cloth.visible = covered(thing);
					cloths.set(thing, cloth);
				}
			}
			card(ow / 2 + CARD.gap + CARD.width / 2, Math.max(-oh / 2 + CARD.height / 2, 1.2 - thing.y));
		} else if (thing.kind === 'object') {
			const top = thing.y - thing.height / 2;
			const [w, d] = [Math.max(0.44, Math.min(0.9, thing.width + 0.2)), 0.44];
			const base = basis([thing.x - out[0] * (d / 2), top / 2 + 0.01, thing.z - out[2] * (d / 2)], thing.yaw);
			const s = seen(from(base, 0, 0, d + 0.05), out);
			built.box(base, w, top - 0.02, d, palette.mat, s, 0, 0.2);
			built.quad([from(base, -w / 2, top / 2 - 0.0095, d), from(base, w / 2, top / 2 - 0.0095, d), from(base, w / 2, top / 2 - 0.0095, 0), from(base, -w / 2, top / 2 - 0.0095, 0)], palette.mat, Math.min(1.05, seen([thing.x, top, thing.z], [0, 1, 0])));
			const [fw, fd] = Math.abs(out[0]) ? [d, w] : [w, d];
			onFloor(thing.x, thing.z, fw, fd, 0.035, palette.shadow * 1.3);
			onFloor(thing.x, thing.z, fw, fd, 0.24, palette.shadow * 0.9);
			const round = Math.min(w * 0.86, thing.width * 1.15);
			shadows.shadow([thing.x - (Math.abs(out[0]) ? d * 0.4 : round / 2), top + 0.0015, thing.z + (Math.abs(out[0]) ? round / 2 : d * 0.4)], [1, 0, 0], [0, 0, -1], Math.abs(out[0]) ? d * 0.8 : round, Math.abs(out[0]) ? round : d * 0.8, 0.2, palette.shadow * 1.15, BLACK);
			card(0, top / 2 - 0.1, { ...base, at: from(base, 0, 0, d) });
		} else if (thing.kind === 'recording') {
			post(built, b, palette, lit);
			for (const [across, drop, dark] of [[0.5, 0.03, 1.5], [0.86, 0.11, 0.8]]) shadows.shadow(from(b, -across / 2, 0.28 - drop - across / 2, 0.0025), b.right, b.up, across, across, across / 2, palette.shadow * dark, BLACK);
			behind({ ...b, at: from(b, 0, -0.42, 0) }, 0.5, 0.09, 0.9);
			card(0, -0.6);
		} else {
			const set = words(thing, palette, shared.t);
			lettering(set.canvas, set.width, set.height, { ...b, at: from(b, thing.kind === 'quote' ? -0.03 : 0, 0, 0.004) }, thing.yaw, Math.min(1, lit * 1.02));
		}
	}

	/* The name of the room, high on the wall ahead. */
	const entry = room.things[0];
	const first = room.index === 0;
	const title = heading(room.title, first ? entry.attribution : '', first ? (entry.body.length > 260 ? '' : entry.body) : '', room.heading.letter * (room.title.length > 34 ? 0.72 : 1), room.heading.width, palette);
	const ahead = room.things.filter((thing) => thing.yaw === 0 && thing.kind !== 'room');
	const clear = ahead.length ? Math.max(...ahead.map((thing) => thing.y + thing.height / 2)) + 0.16 : 0;
	const at = ahead.length ? Math.min(height - 0.25, Math.max(room.heading.y + 0.25, clear + title.height)) : 2.45;
	lettering(title.canvas, title.width, title.height, basis([room.heading.x + title.width / 2, at - title.height / 2, room.far + 0.004], 0), 0);

	if (room.bench) {
		const { x, z } = room.bench;
		const long = Math.min(1.7, depth * 0.24);
		const seat: Basis = { at: [x, 0.395, z - long / 2], right: [1, 0, 0], up: [0, 1, 0], out: [0, 0, 1] };
		const s = Math.min(1.05, seen([x, 0.45, z], [0, 1, 0]));
		built.box(seat, 0.42, 0.075, long, palette.wood, s, 1);
		for (const end of [0.16, long - 0.2]) built.box({ ...seat, at: [x, 0.18, z - long / 2 + end] }, 0.36, 0.36, 0.04, palette.wood, s * 0.62, 1, 0.3);
		onFloor(x, z, 0.4, long, 0.16, palette.shadow * 0.85);
		onFloor(x, z - long / 2 + 0.18, 0.36, 0.04, 0.03, palette.shadow);
		onFloor(x, z + long / 2 - 0.18, 0.36, 0.04, 0.03, palette.shadow);
	}

	hold(new Mesh(own(built.geometry()), builtIn));
	if (!shadows.empty) {
		const dark = own(new MeshBasicMaterial({ color: 0x000000, map: null, alphaMap: null, transparent: true, depthWrite: false, toneMapped: false }));
		// The amount of each shadow travels with its corners, so every one in the room is drawn together.
		dark.onBeforeCompile = (shader) => {
			shader.uniforms.soft = { value: shared.shadow };
			shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float grain; varying float vDark; varying vec2 vSoft;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDark = grain; vSoft = uv;');
			shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D soft; varying float vDark; varying vec2 vSoft;').replace('#include <map_fragment>', 'diffuseColor.a *= vDark * texture2D(soft, vSoft).a;');
		};
		hold(new Mesh(own(shadows.geometry()), dark)).renderOrder = 2;
	}
	if (sheet) {
		const material = own(new MeshBasicMaterial({ map: own(printed(sheet.canvas, 16)), toneMapped: false }));
		hold(new Mesh(own(sheets.geometry()), material)).renderOrder = 4;
	}
	const door = filled(room.exit, room.far - WALL, 0);
	const entrance = room.entrance && filled(room.entrance, room.near, Math.PI);
	group.updateMatrixWorld(true);

	function placed<T extends Mesh<PlaneGeometry, ShaderMaterial>>(mesh: T, p: P, yaw: number): T {
		mesh.position.set(...p);
		mesh.rotation.y = yaw;
		return hold(mesh);
	}
	return { room, group, floor, art, cloths, targets, door, entrance, dispose: () => owned.forEach((thing) => thing.dispose()) };
}

/** A round speaker, a shelf and a pair of headphones on its hook. */
function post(built: Builder, b: Basis, palette: Palette, lit: number) {
	const face = { ...b, at: from(b, 0, 0.28, 0) };
	const around = (radius: number, out: number, n: number, sides = 40): P => from(face, Math.cos((n / sides) * Math.PI * 2) * radius, Math.sin((n / sides) * Math.PI * 2) * radius, out);
	for (let n = 0; n < 40; n++) {
		const up = Math.sin(((n + 0.5) / 40) * Math.PI * 2);
		built.quad([around(0.18, 0, n), around(0.18, 0, n + 1), around(0.18, 0.03, n + 1), around(0.18, 0.03, n)], palette.wood, lit * (0.75 + up * 0.45), 1);
		built.quad([around(0.18, 0.03, n), around(0.18, 0.03, n + 1), around(0.158, 0.03, n + 1), around(0.158, 0.03, n)], palette.wood, lit, 1);
		built.quad([around(0.158, 0.03, n), around(0.158, 0.03, n + 1), around(0.158, 0.018, n + 1), around(0.158, 0.018, n)], palette.wood, lit * (0.7 - up * 0.4), 1);
		built.quad([around(0.158, 0.018, n), around(0.158, 0.018, n + 1), from(face, 0, 0, 0.018), from(face, 0, 0, 0.018)], palette.metal, 1.5);
	}
	for (let ring = 0; ring < 7; ring++) {
		const holes = ring ? ring * 7 : 1;
		for (let n = 0; n < holes; n++) {
			const t = (n / holes) * Math.PI * 2 + ring * 0.3;
			const [x, y] = [Math.cos(t) * ring * 0.0215, Math.sin(t) * ring * 0.0215];
			const r = 0.0048;
			built.quad([from(face, x - r, y, 0.019), from(face, x, y - r, 0.019), from(face, x + r, y, 0.019), from(face, x, y + r, 0.019)], BLACK, 1);
		}
	}
	const shelf = { ...b, at: from(b, 0, -0.42, 0) };
	built.box(shelf, 0.5, 0.045, 0.2, palette.wood, lit, 1);
	// The headphones rest on the shelf.
	const rest = { ...b, at: from(b, 0, -0.3, 0.11) };
	const bow = Array.from({ length: 13 }, (_, n): P => from(rest, Math.cos((n / 12) * Math.PI) * 0.08, Math.sin((n / 12) * Math.PI) * 0.085, 0));
	bow.slice(1).forEach((p, n) => built.rod(bow[n], p, 0.0075, palette.metal, 1.6, 0.0075, 8));
	for (const side of [-1, 1]) {
		const cup = from(rest, side * 0.08, -0.03, 0);
		built.rod(add(cup, b.right, -side * 0.014), add(cup, b.right, side * 0.02), 0.04, palette.metal, 1.5, 0.036, 18, { tone: palette.metal, shade: 1.7 });
	}
}

/** Linen over a frame, with folds, for a picture that waits to be asked for. */
function drape(b: Basis, w: number, h: number, front: number, palette: Palette, lit: number): BufferGeometry {
	const cloth = new Builder();
	const [across, down] = [36, 14];
	const [cw, ch] = [w + 0.05, h + 0.09];
	const depth = (u: number, v: number) => {
		const loose = 0.25 + 0.75 * v;
		return front + 0.012 + loose * (0.011 * Math.sin(u * 23 + v * 1.4) + 0.007 * Math.sin(u * 41 + 1.3 - v * 2.2) + 0.006) - 0.006 * Math.exp(-v * 14);
	};
	const at = (i: number, j: number): P => {
		const [u, v] = [i / across, j / down];
		const hem = v > 0.99 ? 0.012 * Math.sin(u * 23 + 1.4) : 0;
		return from(b, (u - 0.5) * cw * (1 - 0.018 * v * (1 - v)), h / 2 + 0.014 - v * ch + hem, depth(u, v));
	};
	const shade = (i: number, j: number) => {
		const [u, v] = [i / across, j / down];
		const slope = (depth(u + 0.012, v) - depth(u - 0.012, v)) / 0.024;
		return lit * (0.86 + Math.max(-0.42, Math.min(0.2, -slope * 0.62)) + 0.06 * (1 - v)) * (v < 0.02 ? 1.08 : 1);
	};
	for (let i = 0; i < across; i++) for (let j = 0; j < down; j++) cloth.quad([at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j)], palette.linen, [shade(i, j + 1), shade(i + 1, j + 1), shade(i + 1, j), shade(i, j)]);
	for (const [i, side] of [[0, 0.6], [across, 0.72]] as const) {
		for (let j = 0; j < down; j++) {
			const [p, q] = [at(i, j), at(i, j + 1)];
			cloth.quad([add(q, b.out, -front), q, p, add(p, b.out, -front)], palette.linen, lit * side);
		}
	}
	return cloth.geometry();
}
