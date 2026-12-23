/** Opens a scanned object. The file is checked and rebuilt by readGlb before three.js sees any of it. */
import {
	Box3,
	Color,
	Group,
	LoadingManager,
	Material,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	Object3D,
	PerspectiveCamera,
	PlaneGeometry,
	PMREMGenerator,
	Scene,
	type Texture,
	TextureLoader,
	Vector3,
	WebGLRenderer
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { canvasBlob } from '../../client/pictures.ts';
import { LARGEST_GLB, readGlb } from '../glb.ts';
import { softShadow } from './materials.ts';

export class Unshowable extends Error {}

export interface Scan {
	/** Stands on its own base, turned to face the visitor. */
	holder: Group;
	/** Its size as it stands, in the file's own units. */
	size: Vector3;
	fit(width: number, height: number, depth: number): void;
	turn(radians: number): void;
	dispose(): void;
}

export async function openScan(bytes: ArrayBuffer, facing = 0): Promise<Scan> {
	const read = readGlb(bytes);
	if (!read.ok) throw new Unshowable(read.problem);
	const manager = new LoadingManager();
	// Its pictures are inside it, and a browser reads those from memory. Any other address is a mistake or worse.
	manager.setURLModifier((url) => {
		if (!url.startsWith('blob:')) throw new Unshowable('This scan asks for something outside itself.');
		return url;
	});
	const loader = new GLTFLoader(manager);
	loader.register((parser) => {
		// The usual loader reads pictures with fetch, which this site's security policy does not allow for blob: addresses. An image element may.
		(parser as unknown as { textureLoader: TextureLoader }).textureLoader = new TextureLoader(manager);
		return { name: 'STORYWELL_pictures' };
	});
	const { scene } = await loader.parseAsync(read.file, '');
	scene.traverse((part) => {
		if (part instanceof Mesh) for (const material of [part.material].flat()) if (material instanceof MeshStandardMaterial) material.metalness = Math.min(material.metalness, 0.85);
	});
	const turned = new Group();
	const holder = new Group();
	turned.add(scene);
	holder.add(turned);
	turned.rotation.y = (facing * Math.PI) / 180;
	turned.updateMatrixWorld(true);
	const box = new Box3().setFromObject(turned);
	const [size, middle] = [box.getSize(new Vector3()), box.getCenter(new Vector3())];
	if (!Number.isFinite(size.length()) || size.length() === 0) throw new Unshowable('There is no shape in this file.');
	// Turns about its own middle, standing on its lowest point.
	middle.applyAxisAngle(new Vector3(0, 1, 0), -turned.rotation.y);
	scene.position.sub(middle);
	scene.position.y += size.y / 2;
	return {
		holder,
		size,
		fit(width, height, depth) {
			turned.scale.setScalar(Math.min(width / Math.max(size.x, size.z * 0.8), height / size.y, (depth * 1.4) / Math.max(size.x, size.z)));
		},
		turn(radians) {
			turned.rotation.y += radians;
			turned.updateMatrixWorld(true);
		},
		dispose() {
			scene.traverse((part) => {
				if (!(part instanceof Mesh)) return;
				part.geometry.dispose();
				for (const material of [part.material].flat() as Material[]) {
					for (const value of Object.values(material)) if ((value as Texture)?.isTexture) (value as Texture).dispose();
					material.dispose();
				}
			});
		}
	};
}

export async function loadScan(url: string, facing = 0): Promise<Scan> {
	const response = await fetch(url);
	if (!response.ok) throw new Error('This scan could not be fetched.');
	if (Number(response.headers.get('content-length')) > LARGEST_GLB) throw new Unshowable('This scan is larger than 25 MB, which is too much to show on a phone.');
	return openScan(await response.arrayBuffer(), facing);
}

/** Soft light from a large window above and to the left, a smaller one opposite, and pale walls. Made here, not fetched. */
export function roomLight(renderer: WebGLRenderer): Texture {
	const place = new Scene();
	place.background = new Color('#8d8a84');
	const made: { dispose(): void }[] = [];
	const window = (x: number, y: number, z: number, w: number, h: number, bright: number) => {
		const [shape, light] = [new PlaneGeometry(w, h), new MeshBasicMaterial({ side: 2 })];
		light.color.setRGB(bright, bright * 0.97, bright * 0.92);
		const mesh = new Mesh(shape, light);
		mesh.position.set(x, y, z);
		mesh.lookAt(0, 0, 0);
		place.add(mesh);
		made.push(shape, light);
	};
	window(-3, 5, 4, 5, 4, 6.5);
	window(5, 2.5, 3, 2.5, 4, 2.4);
	window(0, 6, -3, 7, 3, 2.6);
	window(0, -4, 0, 9, 9, 0.35);
	const generator = new PMREMGenerator(renderer);
	const texture = generator.fromScene(place, 0.03).texture;
	generator.dispose();
	made.forEach((one) => one.dispose());
	return texture;
}

const GROUND = '#ece8df';

/** A scan on a plain ground, to turn around. */
export function stage(canvas: HTMLCanvasElement, scan: Scan, keep = false) {
	const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: keep });
	const scene = new Scene();
	scene.background = new Color(GROUND);
	scene.environment = roomLight(renderer);
	const camera = new PerspectiveCamera(28, 1, 0.01, 100);
	const { x, y, z } = scan.size;
	const reach = Math.hypot(x, y, z) / 2;
	scan.holder.scale.setScalar(1 / reach);
	const [tall, wide] = [y / reach, Math.max(x, z) / reach];
	scene.add(scan.holder);
	const soft = softShadow();
	const shapes: { dispose(): void }[] = [soft];
	for (const [spread, dark] of [[1.25, 0.34], [2.1, 0.2]]) {
		const [shape, material] = [new PlaneGeometry((x / reach) * spread + 0.1, (z / reach) * spread + 0.1), new MeshBasicMaterial({ color: 0x1a140c, alphaMap: soft, map: soft, transparent: true, opacity: dark, depthWrite: false })];
		material.alphaMap = null;
		const shadow = new Mesh(shape, material);
		shadow.rotation.x = -Math.PI / 2;
		shadow.position.y = 0.001 * spread;
		(scene as Object3D).add(shadow);
		shapes.push(shape, material);
	}
	const START = { yaw: 0, pitch: 0.2, near: 1 };
	const view = { ...START };
	let to = { ...START };
	let asked = 0;
	const put = () => {
		const half = Math.tan((camera.fov * Math.PI) / 360);
		const away = (Math.max((tall / 2 + 0.16) / half, (wide / 2 + 0.16) / (half * camera.aspect)) + wide / 2) / view.near;
		const up = Math.sin(view.pitch) * away;
		const out = Math.cos(view.pitch) * away;
		camera.position.set(Math.sin(view.yaw) * out, tall / 2 + up, Math.cos(view.yaw) * out);
		camera.lookAt(0, tall / 2 - 0.03, 0);
		renderer.render(scene, camera);
	};
	const frame = () => {
		asked = 0;
		let far = 0;
		for (const key of ['yaw', 'pitch', 'near'] as const) {
			const gap = to[key] - view[key];
			view[key] = Math.abs(gap) < 0.002 ? to[key] : view[key] + gap * 0.2;
			far += Math.abs(to[key] - view[key]);
		}
		put();
		if (far) draw();
	};
	const draw = () => (asked ||= requestAnimationFrame(frame));
	const resize = () => {
		if (!canvas.clientWidth) return;
		renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
		renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
		camera.aspect = canvas.clientWidth / canvas.clientHeight;
		camera.updateProjectionMatrix();
		draw();
	};
	return {
		resize,
		draw,
		/** Draws once at a given size, for the still picture. */
		once(width: number, height: number) {
			renderer.setPixelRatio(1);
			renderer.setSize(width, height, false);
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			put();
		},
		/** Turns by radians and looks nearer or further. With `now`, at once. */
		by(yaw: number, pitch: number, near = 1, now = false) {
			to = { yaw: to.yaw + yaw, pitch: Math.max(-0.35, Math.min(1.35, to.pitch + pitch)), near: Math.max(0.6, Math.min(4, to.near * near)) };
			if (now) Object.assign(view, to);
			draw();
		},
		/** One of its four sides, going round the short way. */
		side(yaw: number, now = false) {
			const turn = Math.PI * 2;
			to = { ...START, yaw: to.yaw + ((((yaw - to.yaw + Math.PI) % turn) + turn) % turn) - Math.PI };
			if (now) Object.assign(view, to);
			draw();
		},
		/** Degrees it has been turned from its front. */
		get turned() {
			return Math.round(((((-to.yaw * 180) / Math.PI) % 360) + 360) % 360);
		},
		dispose() {
			cancelAnimationFrame(asked);
			scan.dispose();
			shapes.forEach((shape) => shape.dispose());
			scene.environment?.dispose();
			renderer.dispose();
			renderer.forceContextLoss();
		}
	};
}
export type Stage = ReturnType<typeof stage>;

/** The picture that stands for a scan in lists, and before anybody turns it around. */
export async function stillOf(bytes: ArrayBuffer, facing = 0): Promise<Blob | null> {
	const canvas = document.createElement('canvas');
	const shown = stage(canvas, await openScan(bytes, facing), true);
	try {
		shown.once(960, 960);
		return await canvasBlob(canvas);
	} finally {
		shown.dispose();
	}
}
