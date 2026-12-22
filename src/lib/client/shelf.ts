import { readManifest } from '../shared/copy/bag.ts';

/** One file of a copy, wherever the copy is. */
export interface Held {
	size: number;
	/** The file itself. For one squeezed inside a ZIP, this unpacks it. */
	open(): Promise<Blob>;
}
export type Shelf = Map<string, Held>;

/** Accents can be written in two ways, and each system has its own favorite. */
export const plain = (path: string) => path.normalize('NFC');

/**
 * Finds the copy in what somebody chose: a folder, or the ZIP files it was saved
 * as. The copy may sit inside another folder. Null when there is none.
 */
export async function findCopy(chosen: Iterable<File>): Promise<Shelf | null> {
	const everything: Shelf = new Map();
	for (const file of chosen) {
		if (!file.webkitRelativePath && /\.zip$/i.test(file.name)) {
			for (const [path, held] of await readZip(file)) everything.set(path, held);
		} else everything.set(file.webkitRelativePath || file.name, { size: file.size, open: async () => file });
	}
	const top = [...everything.keys()]
		.filter((path) => path === 'manifest-sha256.txt' || path.endsWith('/manifest-sha256.txt'))
		.sort((a, b) => a.length - b.length)[0]
		?.slice(0, -'manifest-sha256.txt'.length);
	if (top === undefined) return null;
	return new Map([...everything].filter(([path]) => path.startsWith(top)).map(([path, held]) => [plain(path.slice(top.length)), held]));
}

export const readText = async (shelf: Shelf, path: string) => {
	const held = shelf.get(plain(path));
	return held ? (await held.open()).text() : null;
};

/** The two lists of fingerprints, together. */
export async function readLists(shelf: Shelf) {
	const lists = await Promise.all(['manifest-sha256.txt', 'tagmanifest-sha256.txt'].map(async (name) => readManifest((await readText(shelf, name)) ?? '')));
	return lists.flat();
}

const view = async (file: Blob, from: number, to: number) => new DataView(await file.slice(from, to).arrayBuffer());

/** The files in a ZIP, without unpacking them. It reads only the list at the end. */
export async function readZip(file: Blob): Promise<Shelf> {
	const broken = () => new Error('This ZIP file is damaged or not complete. Try downloading it again.');
	// The end has a note of up to 64 KB after it.
	const from = Math.max(0, file.size - 65557);
	const tail = await view(file, from, file.size);
	let at = tail.byteLength - 22;
	while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--;
	if (at < 0) throw broken();
	let count = tail.getUint16(at + 10, true);
	let size = tail.getUint32(at + 12, true);
	let start = tail.getUint32(at + 16, true);
	if (count === 0xffff || size === 0xffffffff || start === 0xffffffff) {
		if (at < 20 || tail.getUint32(at - 20, true) !== 0x07064b50) throw broken();
		const where = Number(tail.getBigUint64(at - 12, true));
		const wide = await view(file, where, where + 56);
		if (wide.byteLength < 56 || wide.getUint32(0, true) !== 0x06064b50) throw broken();
		count = Number(wide.getBigUint64(32, true));
		size = Number(wide.getBigUint64(40, true));
		start = Number(wide.getBigUint64(48, true));
	}
	const list = await view(file, start, start + size);
	const shelf: Shelf = new Map();
	const words = new TextDecoder();
	let p = 0;
	for (let n = 0; n < count; n++) {
		if (p + 46 > list.byteLength || list.getUint32(p, true) !== 0x02014b50) throw broken();
		const flags = list.getUint16(p + 8, true);
		const method = list.getUint16(p + 10, true);
		let packed = list.getUint32(p + 20, true);
		let full = list.getUint32(p + 24, true);
		const nameLength = list.getUint16(p + 28, true);
		const extraLength = list.getUint16(p + 30, true);
		const noteLength = list.getUint16(p + 32, true);
		let offset = list.getUint32(p + 42, true);
		const name = words.decode(new Uint8Array(list.buffer, p + 46, nameLength));
		// Sizes too big for the old form are in an extra field.
		for (let e = p + 46 + nameLength; e + 4 <= p + 46 + nameLength + extraLength; e += 4 + list.getUint16(e + 2, true)) {
			if (list.getUint16(e, true) !== 1) continue;
			let q = e + 4;
			const next = () => {
				const value = Number(list.getBigUint64(q, true));
				q += 8;
				return value;
			};
			if (full === 0xffffffff) full = next();
			if (packed === 0xffffffff) packed = next();
			if (offset === 0xffffffff) offset = next();
		}
		p += 46 + nameLength + extraLength + noteLength;
		if (name.endsWith('/')) continue;
		const size = full;
		const [length, where] = [packed, offset];
		shelf.set(name, {
			size,
			async open() {
				if (flags & 1) throw new Error('This ZIP file is locked with a password. Unpack it first, then choose the folder.');
				const head = await view(file, where, where + 30);
				if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw broken();
				const begin = where + 30 + head.getUint16(26, true) + head.getUint16(28, true);
				const body = file.slice(begin, begin + length);
				if (method === 0) return body;
				if (method !== 8) throw new Error('This ZIP file was made in a way browsers cannot read. Unpack it first, then choose the folder.');
				return new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
			}
		});
	}
	return shelf;
}
