/**
 * Looks inside a scanned object before anything draws it. A GLB file can name
 * addresses to fetch, ask for programs to unpack it, or claim to be far larger
 * than it is. This reads the file's own list of contents, refuses anything of
 * that kind, and gives back a file rebuilt from only the parts that make a shape
 * and its colors. Nothing here draws, and nothing here asks the network for anything.
 */

export const GLB_MIME = 'model/gltf-binary';
/** Above this a steward is told that it will open slowly on a phone. */
export const HEAVY_GLB = 10 * 1024 * 1024;
/** Above this it is kept and can be downloaded, and is not shown. */
export const LARGEST_GLB = 25 * 1024 * 1024;
const MOST_TRIANGLES = 1_500_000;
const MOST_POINTS = 2_000_000;
const MOST_NODES = 5000;
const MOST_PIXELS = 8192;
/** All its pictures together: six at 4,096 by 4,096. */
const MOST_PICTURE = 6 * 4096 * 4096;

export const isGlbName = (name: string) => /\.glb$/i.test(name);
/** The first four bytes spell glTF, whatever the file is called and whatever type a browser gave it. */
export const isGlb = (head: Uint8Array) => head.length >= 4 && head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46;

type Json = Record<string, any>;
export type ReadGlb = { ok: true; file: ArrayBuffer; triangles: number } | { ok: false; problem: string };

class Refuse extends Error {}
const refuse = (problem: string): never => {
	throw new Refuse(problem);
};
const BROKEN = 'This file is damaged, or it is not a 3D scan.';

/** Looks only. These change how a surface looks and bring in nothing. */
const LOOKS = /^(KHR_materials_(unlit|specular|ior|clearcoat|sheen|emissive_strength)|KHR_texture_transform|KHR_mesh_quantization|EXT_texture_webp)$/;
const PACKED = /draco|meshopt|basisu/i;

const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const PER: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

const list = (value: unknown, most = MOST_NODES): Json[] => {
	if (value === undefined) return [];
	if (!Array.isArray(value) || value.length > most || value.some((one) => !one || typeof one !== 'object')) refuse(BROKEN);
	return value as Json[];
};
const whole = (value: unknown, below = Infinity) => (Number.isInteger(value) && (value as number) >= 0 && (value as number) < below ? (value as number) : (refuse(BROKEN) as never));
/** Copies the named parts of something and leaves the rest behind. */
const only = (from: Json, names: string[]): Json => Object.fromEntries(names.filter((name) => from[name] !== undefined).map((name) => [name, from[name]]));

export function readGlb(bytes: ArrayBuffer): ReadGlb {
	try {
		return read(bytes);
	} catch (error) {
		return { ok: false, problem: error instanceof Refuse ? error.message : BROKEN };
	}
}

function read(bytes: ArrayBuffer): ReadGlb {
	if (bytes.byteLength > LARGEST_GLB) refuse('This scan is larger than 25 MB, which is too much to show on a phone.');
	const view = new DataView(bytes);
	if (bytes.byteLength < 20 || !isGlb(new Uint8Array(bytes, 0, 4))) refuse(BROKEN);
	if (view.getUint32(4, true) !== 2) refuse('This is an older kind of GLB file. Export it again as glTF 2.0.');
	const size = view.getUint32(12, true);
	if (view.getUint32(8, true) > bytes.byteLength || view.getUint32(16, true) !== 0x4e4f534a || 20 + size > bytes.byteLength || size > 8 * 1024 * 1024) refuse(BROKEN);
	const json: Json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes, 20, size)));
	const at = 20 + size;
	const held = at + 8 <= bytes.byteLength && view.getUint32(at + 4, true) === 0x004e4942 ? Math.min(view.getUint32(at, true), bytes.byteLength - at - 8) : 0;
	const inside = new Uint8Array(bytes, held ? at + 8 : 0, held);

	const needed = Array.isArray(json.extensionsRequired) ? json.extensionsRequired.map(String) : [];
	if (needed.some((name) => PACKED.test(name))) refuse('This scan is packed in a way that needs another program to open. Export it again with compression turned off.');
	if (needed.some((name) => !LOOKS.test(name))) refuse('This scan needs something that is not in the file. Export it again as a plain GLB.');

	const buffers = list(json.buffers, 8);
	if (buffers.length !== 1 || buffers[0].uri !== undefined || !held) refuse('This scan keeps part of itself in another file. Export it again as one GLB file.');
	const views = list(json.bufferViews, 20000).map((one) => {
		const start = whole(one.byteOffset ?? 0);
		const length = whole(one.byteLength);
		if (whole(one.buffer) !== 0 || start + length > held) refuse(BROKEN);
		return { ...only(one, ['buffer', 'byteOffset', 'byteLength', 'byteStride', 'target']), start, length } as Json & { start: number; length: number };
	});

	let points = 0;
	const accessors = list(json.accessors, 20000).map((one) => {
		const count = whole(one.count, MOST_POINTS * 3 + 1);
		const each = (BYTES[one.componentType] ?? refuse(BROKEN)) * (PER[one.type] ?? refuse(BROKEN));
		// Without this a tiny file could ask for a great deal of memory.
		if (one.bufferView === undefined || one.sparse !== undefined) refuse('This scan leaves out some of its points. Export it again as a plain GLB.');
		const from = views[whole(one.bufferView, views.length)];
		const stride = from.byteStride === undefined ? each : whole(from.byteStride, 253);
		if (stride < each || whole(one.byteOffset ?? 0) + (count ? (count - 1) * stride + each : 0) > from.length) refuse(BROKEN);
		points += count;
		return only(one, ['bufferView', 'byteOffset', 'componentType', 'normalized', 'count', 'type', 'min', 'max']);
	});
	if (points > MOST_POINTS * 6) refuse('This scan has too many points to show. Export it again with fewer.');

	let pixels = 0;
	const images = list(json.images, 64).map((one) => {
		if (one.uri !== undefined || one.bufferView === undefined) refuse('This scan names a picture that is kept somewhere else. Export it again as one GLB file.');
		const from = views[whole(one.bufferView, views.length)];
		const found = pictureSize(inside.subarray(from.start, from.start + from.length)) ?? refuse('This scan holds a picture that cannot be read. Export it again with JPEG or PNG pictures.');
		if (Math.max(found.width, found.height) > MOST_PIXELS) refuse('This scan holds a picture that is too large to show.');
		pixels += found.width * found.height;
		return { bufferView: one.bufferView, mimeType: found.mime };
	});
	if (pixels > MOST_PICTURE) refuse('The pictures in this scan are too large to show together. Export it again with smaller ones.');

	const extensions = (from: Json): Json => {
		const kept = Object.entries(from.extensions && typeof from.extensions === 'object' ? from.extensions : {}).filter(([name]) => LOOKS.test(name));
		return kept.length ? { extensions: Object.fromEntries(kept) } : {};
	};
	const textures = list(json.textures, 256).map((one) => {
		const webp = one.extensions?.EXT_texture_webp?.source;
		const source = one.source ?? webp;
		return { ...only(one, ['sampler']), ...(source === undefined ? {} : { source: whole(source, images.length) }) };
	});
	const materials = list(json.materials, 1000).map((one) => ({
		...only(one, ['pbrMetallicRoughness', 'normalTexture', 'occlusionTexture', 'emissiveTexture', 'emissiveFactor', 'alphaMode', 'alphaCutoff', 'doubleSided']),
		...extensions(one)
	}));

	const facesOf = list(json.meshes, 20000).map((mesh) =>
		list(mesh.primitives, 2000).reduce((sum, one) => {
			const index = one.indices ?? one.attributes?.POSITION;
			return sum + Math.ceil(accessors[whole(index, accessors.length)].count / 3);
		}, 0)
	);
	const meshes = list(json.meshes, 20000).map((mesh) => ({
		primitives: list(mesh.primitives, 2000).map((one) => {
			const attributes: Json = only(one.attributes ?? {}, ['POSITION', 'NORMAL', 'TANGENT', 'TEXCOORD_0', 'TEXCOORD_1', 'COLOR_0']);
			if (attributes.POSITION === undefined) refuse(BROKEN);
			for (const index of Object.values(attributes)) whole(index, accessors.length);
			if (one.material !== undefined) whole(one.material, materials.length);
			return { ...only(one, ['indices', 'material', 'mode']), attributes };
		})
	}));

	// Every part hangs from one other at most, so the file cannot go round in circles or multiply itself.
	const nodes = list(json.nodes);
	const parents = new Set<number>();
	let triangles = 0;
	const kept = nodes.map((one) => {
		const children = one.children === undefined ? [] : (Array.isArray(one.children) ? one.children : refuse(BROKEN)).map((child: unknown) => whole(child, nodes.length));
		for (const child of children) if (parents.has(child) || parents.size === parents.add(child).size) refuse(BROKEN);
		if (one.mesh !== undefined) triangles += facesOf[whole(one.mesh, meshes.length)];
		return { ...only(one, ['matrix', 'translation', 'rotation', 'scale', 'mesh']), ...(children.length ? { children } : {}) };
	});
	if (triangles > MOST_TRIANGLES) refuse('This scan is too detailed to show. Export it again with fewer triangles.');
	if (!triangles) refuse('There is no shape in this file.');
	const scenes = list(json.scenes, 64);
	const roots = scenes.length ? (scenes[whole(json.scene ?? 0, scenes.length)].nodes ?? []) : kept.map((_, index) => index).filter((index) => !parents.has(index));
	if (!Array.isArray(roots) || roots.some((root) => !Number.isInteger(root) || !kept[root] || parents.has(root)) || new Set(roots).size !== roots.length) refuse(BROKEN);

	const used = [...new Set([...needed, ...materials.flatMap((one) => Object.keys((one as Json).extensions ?? {}))])];
	const clean = {
		asset: { version: '2.0' },
		scene: 0,
		scenes: [{ nodes: roots }],
		nodes: kept,
		meshes,
		materials,
		textures,
		images,
		samplers: list(json.samplers, 256).map((one) => only(one, ['magFilter', 'minFilter', 'wrapS', 'wrapT'])),
		accessors,
		bufferViews: views.map(({ start: _start, length: _length, ...one }) => one),
		buffers: [{ byteLength: held }],
		...(used.length ? { extensionsUsed: used, extensionsRequired: needed } : {})
	};
	return { ok: true, file: pack(clean, inside), triangles };
}

export function pack(json: unknown, inside: Uint8Array): ArrayBuffer {
	const words = new TextEncoder().encode(JSON.stringify(json));
	const text = Math.ceil(words.length / 4) * 4;
	const held = Math.ceil(inside.length / 4) * 4;
	const out = new Uint8Array(28 + text + held);
	const view = new DataView(out.buffer);
	view.setUint32(0, 0x46546c67, true);
	view.setUint32(4, 2, true);
	view.setUint32(8, out.length, true);
	view.setUint32(12, text, true);
	view.setUint32(16, 0x4e4f534a, true);
	out.fill(32, 20, 20 + text);
	out.set(words, 20);
	view.setUint32(20 + text, held, true);
	view.setUint32(24 + text, 0x004e4942, true);
	out.set(inside, 28 + text);
	return out.buffer;
}

/** The size a picture says it has, from its first bytes, before a browser is asked to open it. */
export function pictureSize(data: Uint8Array): { width: number; height: number; mime: string } | null {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	if (data.length > 24 && view.getUint32(0) === 0x89504e47) return { width: view.getUint32(16), height: view.getUint32(20), mime: 'image/png' };
	if (data.length > 30 && view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250) {
		const kind = view.getUint32(12);
		const three = (at: number) => data[at] | (data[at + 1] << 8) | (data[at + 2] << 16);
		if (kind === 0x56503858) return { width: three(24) + 1, height: three(27) + 1, mime: 'image/webp' };
		if (kind === 0x56503820) return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff, mime: 'image/webp' };
		const bits = view.getUint32(21, true);
		return kind === 0x5650384c ? { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, mime: 'image/webp' } : null;
	}
	if (data.length < 4 || view.getUint16(0) !== 0xffd8) return null;
	for (let at = 2; at + 9 < data.length; ) {
		if (data[at] !== 0xff) return null;
		const mark = data[at + 1];
		if (mark === 0xff) at++;
		else if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5), mime: 'image/jpeg' };
		else at += 2 + view.getUint16(at + 2);
	}
	return null;
}
