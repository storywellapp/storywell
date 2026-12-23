/** Draws the rooms and moves the visitor through them. The page around it holds the words. */
import type { Translate } from '../../i18n/say.ts';
import { CanvasTexture, Color, Group, LinearFilter, LinearMipmapLinearFilter, type Object3D, PerspectiveCamera, Raycaster, Scene, SRGBColorSpace, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import type { Look } from '../../exhibit/types.ts';
import { EYE, standAt, type Hall, type Standing, type Thing } from '../hang.ts';
import { buildRoom, type BuiltRoom, type Shared } from './build.ts';
import { readyFaces } from './lettering.ts';
import { boards, grain, PALETTES, plaster, softShadow } from './materials.ts';
import type { Scan } from './scan.ts';

export interface WalkOptions {
	/** The language of the few words the room writes itself. */
	t?: Translate;
	canvas: HTMLCanvasElement;
	hall: Hall;
	look: Look;
	/** Where the web copy of a picture is. */
	src: (thing: Thing) => string;
	scan: (thing: Thing) => string;
	/** Jumps instead of gliding. */
	still: () => boolean;
	covered: (thing: Thing) => boolean;
	/** Somebody tapped on something. */
	onpick: (at: number) => void;
	/** The computer stopped drawing and did not start again. */
	onlost: () => void;
}

const NEAR = 1024;
const TURN = Math.PI * 2;
const short = (angle: number) => ((((angle + Math.PI) % TURN) + TURN) % TURN) - Math.PI;
const glide = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface Picture {
	thing: Thing;
	image: HTMLImageElement | null;
	small: CanvasTexture | null;
	large: CanvasTexture | null;
	gone: boolean;
}

export async function startWalk(options: WalkOptions) {
	const { canvas, hall } = options;
	await readyFaces();
	const palette = PALETTES[options.look];
	const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'default', alpha: false });
	renderer.info.autoReset = false;
	const scene = new Scene();
	scene.background = new Color(palette.wall).multiplyScalar(0.5);
	const world = new Group();
	scene.add(world);
	const camera = new PerspectiveCamera(50, 1, 0.05, 80);
	camera.rotation.order = 'YXZ';
	const mirror = new WebGLRenderTarget(4, 4, { samples: 0 });
	mirror.texture.minFilter = mirror.texture.magFilter = LinearFilter;
	const shared: Shared = {
		t: options.t,
		palette,
		plaster: plaster(),
		wood: boards(palette.boards),
		grain: grain(),
		shadow: softShadow(),
		mirror: { value: mirror.texture },
		screen: { value: new Vector2(1, 1) },
		strength: { value: palette.mirror }
	};

	const rooms = new Map<number, BuiltRoom>();
	const pictures = new Map<Thing, Picture>();
	const scans = new Map<Thing, Scan>();
	const largest = Math.min(4096, renderer.capabilities.maxTextureSize);
	let stopped = false;
	let current = 0;
	let detail = Math.min(devicePixelRatio || 1, 2);
	let here: Standing = standAt(hall, hall.things[0], 1);
	/** How far the visitor has turned their head from where the walk put it. */
	const head = { yaw: 0, pitch: 0 };
	let move: { from: Standing; path: Standing[]; long: number; start: number; end: () => void } | null = null;

	/* ----------------------------------------------------------- drawing, only when something changed */

	let asked = 0;
	const frames: number[] = [];
	function draw() {
		if (!asked && !stopped) asked = requestAnimationFrame(frame);
	}
	function frame(now: number) {
		asked = 0;
		if (stopped) return;
		if (move) step(now);
		camera.position.set(here.x, here.y, here.z);
		camera.rotation.set(here.pitch + head.pitch, here.yaw + head.yaw, 0);
		if (camera.fov !== here.fov) {
			camera.fov = here.fov;
			camera.updateProjectionMatrix();
		}
		renderer.info.reset();
		if (shared.strength.value > 0) reflect();
		renderer.setRenderTarget(null);
		renderer.render(scene, camera);
		canvas.dataset.calls = String(renderer.info.render.calls);
		if (move) {
			frames.push(now);
			draw();
		}
	}
	/** The same view of the room turned upside down, small and soft, for the floor to show. */
	function reflect() {
		const floors = [...rooms.values()].map((room) => room.floor);
		for (const floor of floors) floor.visible = false;
		world.scale.y = -1;
		world.updateMatrixWorld(true);
		renderer.setRenderTarget(mirror);
		renderer.render(scene, camera);
		world.scale.y = 1;
		world.updateMatrixWorld(true);
		for (const floor of floors) floor.visible = true;
	}
	/** A slower phone gets a coarser picture, then a duller floor, before it gets a jerky walk. */
	function ease() {
		const between = frames.slice(1).map((at, n) => at - frames[n]).sort((a, b) => a - b);
		frames.length = 0;
		if (between.length < 12) return;
		const usual = between[Math.floor(between.length * 0.6)];
		if (usual < 34) return;
		if (detail > 1.25) detail = Math.max(1.25, detail * 0.75);
		else if (shared.strength.value > 0) shared.strength.value = 0;
		else if (detail > 0.8) detail = 0.8;
		resize();
	}

	function resize() {
		const { clientWidth: width, clientHeight: height } = canvas;
		if (!width || !height || stopped) return;
		renderer.setPixelRatio(detail);
		renderer.setSize(width, height, false);
		renderer.getDrawingBufferSize(shared.screen.value);
		mirror.setSize(Math.ceil(shared.screen.value.x * 0.35), Math.ceil(shared.screen.value.y * 0.35));
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		if (!move) here = standAt(hall, hall.things[current], camera.aspect);
		draw();
	}
	const watching = new ResizeObserver(resize);
	watching.observe(canvas);

	/* ------------------------------------------------------------------ rooms come and go */

	/** Keeps this room and the next, and lets go of everything else. */
	function keep(wanted: number[]) {
		for (const [index, built] of rooms) if (!wanted.includes(index)) forget(index, built);
		for (const index of wanted) {
			if (rooms.has(index) || !hall.rooms[index]) continue;
			const built = buildRoom(hall.rooms[index], shared, options.covered);
			rooms.set(index, built);
			world.add(built.group);
			for (const thing of built.art.keys()) if (!options.covered(thing)) want(thing);
			for (const thing of built.room.things) if (thing.kind === 'object' && !options.covered(thing)) bring(thing, built);
		}
		for (const [index, built] of rooms) {
			if (built.door) built.door.visible = !rooms.has(index + 1);
			if (built.entrance) built.entrance.visible = !rooms.has(index - 1);
		}
		draw();
	}
	function forget(index: number, built: BuiltRoom) {
		for (const thing of built.room.things) {
			drop(thing);
			scans.get(thing)?.dispose();
			scans.delete(thing);
		}
		world.remove(built.group);
		built.dispose();
		rooms.delete(index);
	}

	/* ------------------------------------------------------------------ pictures */

	const waiting: Picture[] = [];
	let busy = 0;
	function want(thing: Thing) {
		if (pictures.has(thing)) return;
		const picture: Picture = { thing, image: null, small: null, large: null, gone: false };
		pictures.set(thing, picture);
		waiting.push(picture);
		next();
	}
	function next() {
		while (busy < 4 && waiting.length) {
			// What the visitor is standing at comes first, then what is near it in the walk.
			waiting.sort((a, b) => Math.abs(a.thing.at - current) - Math.abs(b.thing.at - current));
			const picture = waiting.shift()!;
			if (picture.gone) continue;
			busy++;
			fetchPicture(picture).finally(() => (busy--, next()));
		}
	}
	async function fetchPicture(picture: Picture) {
		const image = new Image();
		image.decoding = 'async';
		image.src = options.src(picture.thing);
		try {
			await image.decode();
		} catch {
			return;
		}
		if (picture.gone || stopped) return;
		picture.image = image;
		picture.small = print(image, NEAR);
		show(picture, picture.small);
		if (hall.things[current] === picture.thing && !move) closer(picture);
	}
	function print(image: HTMLImageElement, most: number): CanvasTexture {
		const scale = Math.min(1, most / Math.max(image.naturalWidth, image.naturalHeight));
		const copy = document.createElement('canvas');
		copy.width = Math.max(1, Math.round(image.naturalWidth * scale));
		copy.height = Math.max(1, Math.round(image.naturalHeight * scale));
		const context = copy.getContext('2d')!;
		context.imageSmoothingQuality = 'high';
		context.drawImage(image, 0, 0, copy.width, copy.height);
		const texture = new CanvasTexture(copy);
		texture.colorSpace = SRGBColorSpace;
		texture.minFilter = LinearMipmapLinearFilter;
		texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
		renderer.initTexture(texture);
		return texture;
	}
	function show(picture: Picture, texture: CanvasTexture) {
		const material = rooms.get(picture.thing.room)?.art.get(picture.thing)?.material;
		if (!material) return;
		material.uniforms.map.value = texture;
		const { naturalWidth: w, naturalHeight: h } = picture.image!;
		const art = picture.thing.art!;
		const wider = w / h / (art.width / art.height);
		// The size on record and the scan rarely agree to the last hair, and that much is not worth a border.
		if (Math.abs(Math.log(wider)) > 0.015) material.uniforms.fit.value.set(wider > 1 ? 1 : 1 / wider, wider > 1 ? wider : 1);
		material.uniforms.ready.value = 1;
		draw();
	}
	/** The whole web copy, while somebody is standing at it. */
	function closer(picture: Picture) {
		if (!picture.image || picture.large || Math.max(picture.image.naturalWidth, picture.image.naturalHeight) <= NEAR) return;
		picture.large = print(picture.image, largest);
		show(picture, picture.large);
	}
	function further(picture: Picture) {
		if (!picture.large || !picture.small) return;
		show(picture, picture.small);
		picture.large.dispose();
		picture.large = null;
	}
	function drop(thing: Thing) {
		const picture = pictures.get(thing);
		if (!picture) return;
		picture.gone = true;
		picture.small?.dispose();
		picture.large?.dispose();
		if (picture.image) picture.image.src = '';
		pictures.delete(thing);
	}

	/* ------------------------------------------------------------------ scanned objects */

	async function bring(thing: Thing, built: BuiltRoom) {
		try {
			const { loadScan, roomLight } = await import('./scan.ts');
			const scan = await loadScan(options.scan(thing), thing.entry!.thing.model!.facing);
			if (stopped || rooms.get(thing.room) !== built) return scan.dispose();
			scene.environment ??= roomLight(renderer);
			scene.environmentIntensity = options.look === 'dark' ? 0.75 : 1;
			scan.fit(thing.width, thing.height, 0.5);
			scan.holder.position.set(thing.x, thing.y - thing.height / 2, thing.z);
			scan.holder.rotation.y = thing.yaw;
			built.group.add(scan.holder as Object3D);
			built.group.updateMatrixWorld(true);
			scans.set(thing, scan);
			draw();
		} catch {
			// The label beside it still says what it is, and leads to its own page.
		}
	}

	/* ------------------------------------------------------------------ walking */

	const mix = (a: number, b: number, t: number) => a + (b - a) * t;
	function between(a: Standing, b: Standing, t: number): Standing {
		return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t), yaw: a.yaw + short(b.yaw - a.yaw) * t, pitch: mix(a.pitch, b.pitch, t), fov: mix(a.fov, b.fov, t) };
	}
	function step(now: number) {
		if (!move) return;
		const t = Math.min(1, Math.max(0, (now - move.start) / move.long));
		const along = glide(t) * (move.path.length - 1);
		const leg = Math.min(move.path.length - 2, Math.floor(along));
		// A curve through every point of the way, so a doorway is walked through and not turned at.
		const [a, b, c, d] = [-1, 0, 1, 2].map((n) => move!.path[Math.min(move!.path.length - 1, Math.max(0, leg + n))]);
		const s = along - leg;
		const curve = (p: number, q: number, r: number, u: number) => 0.5 * (2 * q + (r - p) * s + (2 * p - 5 * q + 4 * r - u) * s * s + (3 * q - p - 3 * r + u) * s * s * s);
		here = { ...between(b, c, s), x: curve(a.x, b.x, c.x, d.x), z: curve(a.z, b.z, c.z, d.z) };
		head.yaw *= 0.9;
		head.pitch *= 0.9;
		if (t >= 1) arrive();
	}
	function arrive() {
		const done = move;
		move = null;
		head.yaw = head.pitch = 0;
		here = standAt(hall, hall.things[current], camera.aspect);
		const thing = hall.things[current];
		keep([thing.room, thing.room + 1]);
		const picture = pictures.get(thing);
		if (picture) closer(picture);
		ease();
		done?.end();
		draw();
	}

	/** Walks to a thing, through the doorways on the way, or is simply there when motion is not wanted. */
	function go(at: number, jump = false): Promise<void> {
		const before = hall.things[current];
		const thing = hall.things[at];
		const picture = pictures.get(before);
		if (picture) further(picture);
		if (move) {
			// Already on the way somewhere: set off from here instead.
			move.end();
			move = null;
		}
		current = at;
		const there = standAt(hall, thing, camera.aspect);
		const rooms = Math.abs(thing.room - before.room);
		if (jump || options.still() || rooms > 1) {
			here = there;
			keep([thing.room, thing.room + 1]);
			arrive();
			return Promise.resolve();
		}
		const wanted = [...new Set([before.room, thing.room, thing.room + 1])];
		keep(wanted);
		const start = { ...here, yaw: here.yaw + head.yaw, pitch: here.pitch + head.pitch };
		head.yaw = head.pitch = 0;
		const path = [start];
		if (rooms === 1) {
			const forward = thing.room > before.room;
			const [out, into] = forward ? [hall.rooms[before.room], hall.rooms[thing.room]] : [hall.rooms[thing.room], hall.rooms[before.room]];
			const door = out.exit!;
			const yaw = forward ? 0 : Math.PI;
			const stops = [{ z: out.far + 0.9 }, { z: into.near - (thing.kind === 'room' && forward ? 0.0 : 0.6) }];
			for (const { z } of forward ? stops : stops.reverse()) path.push({ x: door.x, y: EYE, z, yaw, pitch: 0, fov: 56 });
		}
		path.push(there);
		const far = path.slice(1).reduce((sum, one, n) => sum + Math.hypot(one.x - path[n].x, one.z - path[n].z) + Math.abs(short(one.yaw - path[n].yaw)) * 0.5, 0);
		return new Promise((end) => {
			move = { from: start, path, long: Math.min(4200, Math.max(700, 420 + far * 470)), start: performance.now(), end };
			draw();
		});
	}

	/* ------------------------------------------------------------------ looking and tapping */

	const ray = new Raycaster();
	function thingAt(x: number, y: number): number | null {
		const box = canvas.getBoundingClientRect();
		ray.setFromCamera(new Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), camera);
		const targets = [...rooms.values()].flatMap((built) => built.targets);
		for (const target of targets) target.visible = true;
		const [hit] = ray.intersectObjects(targets, false);
		for (const target of targets) target.visible = false;
		const place = hall.rooms[hall.things[current].room];
		if (hit) {
			const thing = hall.things[hit.object.userData.at as number];
			if (thing.room === place.index) return thing.at;
		}
		// Anything seen through the doorway means the next room.
		const door = place.exit;
		const { origin, direction } = ray.ray;
		if (door && direction.z < 0) {
			const t = (place.far - origin.z) / direction.z;
			if (t > 0 && Math.abs(origin.x + direction.x * t - door.x) < door.width / 2 && origin.y + direction.y * t < door.height && origin.y + direction.y * t > 0) return hall.rooms[place.index + 1].things[0].at;
		}
		return null;
	}
	function look(dx: number, dy: number) {
		if (move) return;
		const half = Math.tan((here.fov * Math.PI) / 360);
		const each = (2 * half) / canvas.clientHeight;
		head.yaw += dx * each;
		head.pitch = Math.max(-0.7 - here.pitch, Math.min(0.7 - here.pitch, head.pitch + dy * each));
		draw();
	}

	let hold: { x: number; y: number; far: number } | null = null;
	const listeners = new AbortController();
	const on = <K extends keyof HTMLElementEventMap>(type: K, run: (event: HTMLElementEventMap[K]) => void) => canvas.addEventListener(type, run, { signal: listeners.signal });
	on('pointerdown', (event) => {
		if (!event.isPrimary || event.button) return;
		hold = { x: event.clientX, y: event.clientY, far: 0 };
		canvas.setPointerCapture(event.pointerId);
	});
	on('pointermove', (event) => {
		if (!hold) {
			if (event.pointerType === 'mouse' && !move) canvas.style.cursor = thingAt(event.clientX, event.clientY) === null ? 'grab' : 'pointer';
			return;
		}
		const [dx, dy] = [event.clientX - hold.x, event.clientY - hold.y];
		hold = { x: event.clientX, y: event.clientY, far: hold.far + Math.hypot(dx, dy) };
		if (hold.far > 6) {
			canvas.style.cursor = 'grabbing';
			look(dx, event.pointerType === 'mouse' ? dy : 0);
		}
	});
	on('pointerup', (event) => {
		const tapped = hold && hold.far <= 6;
		hold = null;
		canvas.style.cursor = 'grab';
		const at = tapped ? thingAt(event.clientX, event.clientY) : null;
		if (at !== null) options.onpick(at);
	});
	on('pointercancel', () => (hold = null));

	let lost: ReturnType<typeof setTimeout> | undefined;
	canvas.addEventListener('webglcontextlost', () => (lost = setTimeout(options.onlost, 4000)), { signal: listeners.signal });
	canvas.addEventListener('webglcontextrestored', () => (clearTimeout(lost), resize()), { signal: listeners.signal });

	keep([0, 1]);
	resize();

	return {
		go,
		/** Takes the cloth off, and only then asks for the picture. */
		cover(at: number, on: boolean) {
			const thing = hall.things[at];
			const cloth = rooms.get(thing.room)?.cloths.get(thing);
			if (cloth) cloth.visible = on;
			if (thing.kind === 'object') {
				const built = rooms.get(thing.room);
				const scan = scans.get(thing);
				if (on && scan) {
					built?.group.remove(scan.holder);
					scan.dispose();
					scans.delete(thing);
				} else if (!on && built && !scan) bring(thing, built);
			} else if (on) {
				drop(thing);
				const material = rooms.get(thing.room)?.art.get(thing)?.material;
				if (material) material.uniforms.ready.value = 0;
			} else want(thing);
			draw();
		},
		turn(at: number, degrees: number) {
			scans.get(hall.things[at])?.turn((degrees * Math.PI) / 180);
			draw();
		},
		look,
		dispose() {
			stopped = true;
			clearTimeout(lost);
			cancelAnimationFrame(asked);
			move?.end();
			listeners.abort();
			watching.disconnect();
			for (const [index, built] of [...rooms]) forget(index, built);
			for (const texture of [shared.plaster, shared.wood, shared.grain, shared.shadow]) texture.dispose();
			scene.environment?.dispose();
			mirror.dispose();
			renderer.dispose();
		}
	};
}

export type Walk = Awaited<ReturnType<typeof startWalk>>;
