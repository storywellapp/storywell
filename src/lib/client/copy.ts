import { createCRC32, createSHA256 } from 'hash-wasm';
import { VISITOR_LIST, visitorList, wrongFolder, leftOver, planFiles, planTexts, readManifest, safePath, seal, type Sealed } from '../shared/copy/bag.ts';
import { readCopy } from '../shared/copy/fetch.ts';
import { readFonts } from '../shared/copy/look.ts';
import { safeName } from '../shared/copy/names.ts';
import { csv, type Placed } from '../shared/copy/texts.ts';
import type { Copy, Row } from '../shared/copy/tables.ts';
import { zipEnd, zipHeader, type ZipEntry } from '../shared/zip.ts';
import { plain, readLists, readText, type Shelf } from './shelf.ts';

/**
 * Makes a copy of an archive in the browser, so that nobody needs a terminal.
 * It writes the same folder as the terminal tool: straight into a folder or onto
 * a drive where the browser can do that, which today is Chrome and Edge on a
 * computer, or into ZIP files everywhere else. Every file is compared with its
 * fingerprint on the way.
 */
export interface Progress {
	stage: 'catalog' | 'files' | 'writing';
	done: number;
	total: number;
	bytes: number;
	totalBytes: number;
	/** Files that were already in the folder. */
	kept: number;
}

export interface Made {
	items: number;
	files: number;
	kept: number;
	bytes: number;
	/** The fingerprint of the list of fingerprints, which stands for the whole copy. */
	mark: string;
	/** Files the browser would not write, by path. */
	refused: string[];
	/** In the folder, and no longer in the archive. */
	leftOver: number;
	/** Taken out of a copy for visitors, because visitors can no longer see them. */
	removed: number;
	downloads: { name: string; url: string; size: number }[];
}

type Directory = FileSystemDirectoryHandle;
declare global {
	interface Window {
		showDirectoryPicker?: (options: { id?: string; mode: 'readwrite'; startIn?: string }) => Promise<Directory>;
	}
}

export const canWriteFolders = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
export const chooseFolder = () => window.showDirectoryPicker!({ id: 'storywell-copy', mode: 'readwrite' });

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks again when the connection drops, because a copy can take hours. */
async function ask(url: string, key: string): Promise<Response> {
	for (let attempt = 0; ; attempt++) {
		try {
			const response = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store', credentials: 'omit' });
			if (response.ok) return response;
			if (response.status < 500 && response.status !== 429) throw new Stop(response.status === 401 ? 'The key for this copy has run out. Start again, and it carries on where it stopped.' : `The archive would not give one of its files (${response.status}).`);
		} catch (problem) {
			if (problem instanceof Stop || attempt >= 6) throw problem instanceof Stop ? problem : new Error('The connection dropped. Start again, and it carries on where it stopped.');
		}
		await wait(1000 * 2 ** attempt);
	}
}
class Stop extends Error {}

const text = new TextEncoder();
const hashText = async (value: string) => {
	const digest = await crypto.subtle.digest('SHA-256', text.encode(value));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

/** Where the copy goes. */
interface Sink {
	/** True when the file is there already, whole. */
	has(path: string, size: number, sha256: string): Promise<boolean>;
	size(path: string): Promise<number | null>;
	/** Streams a stored file in, and says what its fingerprint turned out to be. */
	file(path: string, size: number, body: () => Promise<Response>, onBytes: (count: number) => void): Promise<string>;
	text(path: string, value: string): Promise<void>;
	read(path: string): Promise<string | null>;
	remove(path: string): Promise<boolean>;
	close(): Promise<Made['downloads']>;
}

async function folderSink(root: Directory, name: string): Promise<Sink> {
	const top = await root.getDirectoryHandle(name, { create: true });
	const known = new Map(readManifest((await readIn(top, 'manifest-sha256.txt')) ?? '').map((one) => [one.path, one.sha256]));
	const open = async (path: string, create: boolean) => {
		const parts = path.split('/');
		let folder = top;
		for (const part of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(part, { create });
		return folder.getFileHandle(parts.at(-1)!, { create });
	};
	return {
		async has(path, size, sha256) {
			const file = await open(path, false).then((handle) => handle.getFile(), () => null);
			if (!file || file.size !== size) return false;
			// A file that is not in the list, as after a copy that was cut short, is read to be sure.
			return known.get(path) === sha256 || (await hashOf(file)) === sha256;
		},
		size: (path) => open(path, false).then(async (handle) => (await handle.getFile()).size, () => null),
		async file(_path, _size, body, onBytes) {
			const handle = await open(_path, true);
			const writer = await handle.createWritable();
			const hash = await createSHA256();
			try {
				const reader = (await body()).body!.getReader();
				for (;;) {
					const { done, value } = await reader.read();
					if (done) break;
					hash.update(value);
					onBytes(value.length);
					await writer.write(value);
				}
				await writer.close();
			} catch (problem) {
				await writer.abort().catch(() => {});
				throw problem;
			}
			return hash.digest('hex');
		},
		async text(path, value) {
			const writer = await (await open(path, true)).createWritable();
			await writer.write(value);
			await writer.close();
		},
		read: (path) => readIn(top, path),
		async remove(path) {
			const parts = path.split('/');
			let folder = top;
			try {
				for (const part of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(part);
				await folder.removeEntry(parts.at(-1)!);
				return true;
			} catch (problem) {
				if ((problem as Error).name === 'NotFoundError') return false;
				throw new Error(`“${path}” is something visitors can no longer see, and it could not be taken out of the folder. Delete the folder and make the copy again.`);
			}
		},
		close: async () => []
	};
}

async function readIn(top: Directory, path: string): Promise<string | null> {
	try {
		return await (await (await top.getFileHandle(path)).getFile()).text();
	} catch {
		return null;
	}
}

export async function hashOf(file: Blob, onBytes?: (count: number) => void): Promise<string> {
	const hash = await createSHA256();
	const reader = file.stream().getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return hash.digest('hex');
		hash.update(value);
		onBytes?.(value.length);
	}
}

/** Two gigabytes, which every browser and every system can still handle in one piece. */
const ZIP_LIMIT = 2_000_000_000;

function zipSink(name: string): Sink {
	const made: Made['downloads'] = [];
	let parts: Blob[] = [];
	let entries: ZipEntry[] = [];
	let at = 0;
	const at0 = new Date();
	const finish = () => {
		if (!entries.length) return;
		const blob = new Blob([...parts, ...zipEnd(entries, at)], { type: 'application/zip' });
		made.push({ name: '', url: URL.createObjectURL(blob), size: blob.size });
		parts = [];
		entries = [];
		at = 0;
	};
	const add = async (path: string, blob: Blob, crc32: number) => {
		if (entries.length && at + blob.size > ZIP_LIMIT) finish();
		const entry = { path: `${name}/${path}`, size: blob.size, crc32, offset: at, at: at0 };
		const header = zipHeader(entry);
		parts.push(new Blob([header]), blob);
		entries.push(entry);
		at += header.length + blob.size;
	};
	return {
		has: async () => false,
		size: async () => null,
		async file(path, _size, body, onBytes) {
			// The browser keeps a large blob on disk, not in memory.
			const blob = await (await body()).blob();
			const [hash, sum] = await Promise.all([createSHA256(), createCRC32()]);
			const reader = blob.stream().getReader();
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				hash.update(value);
				sum.update(value);
				onBytes(value.length);
			}
			const sha256 = hash.digest('hex');
			await add(path, blob, parseInt(sum.digest('hex'), 16));
			return sha256;
		},
		async text(path, value) {
			const bytes = text.encode(value);
			const sum = await createCRC32();
			sum.update(bytes);
			await add(path, new Blob([bytes]), parseInt(sum.digest('hex'), 16));
		},
		read: async () => null,
		remove: async () => false,
		async close() {
			finish();
			return made.map((one, index) => ({ ...one, name: made.length === 1 ? `${name}.zip` : `${name} part ${index + 1} of ${made.length}.zip` }));
		}
	};
}

export async function makeCopy(options: { /** The archive, when it is not the one this page is from. */ from?: string; key: string; scope: Copy['scope']; folder: Directory | null; name: string; onProgress: (progress: Progress) => void }): Promise<Made> {
	const { key, scope, folder, onProgress, from: archive = '' } = options;
	const name = safeName(options.name, 80);
	const progress: Progress = { stage: 'catalog', done: 0, total: 0, bytes: 0, totalBytes: 0, kept: 0 };
	const tell = (change: Partial<Progress>) => onProgress(Object.assign(progress, change));
	tell({});

	const copy = await readCopy(async <T,>(path: string) => (await (await ask(archive + path, key)).json()) as T, scope);
	const files = planFiles(copy);
	tell({ stage: 'files', total: files.length, totalBytes: files.reduce((sum, file) => sum + Number(file.size), 0) });

	const sink = folder ? await folderSink(folder, name) : zipSink(name);
	const lists = { bag: await sink.read('manifest-sha256.txt'), visitors: await sink.read(VISITOR_LIST) };
	const wrong = wrongFolder(scope, { bag: lists.bag !== null, visitorList: lists.visitors !== null });
	if (wrong) throw new Error(wrong);
	const before = readManifest((scope === 'public' ? lists.visitors : lists.bag) ?? '').filter((one) => one.safe);
	// Written first as well, so that a copy that is cut short still knows everything that is in the folder.
	if (scope === 'public' && folder) await sink.text(VISITOR_LIST, visitorList([...before, ...(files as Placed[]).map((file) => ({ path: file.path, sha256: String(file.sha256) }))]));
	const entries: Sealed[] = [];
	const refused: string[] = [];
	for (const file of files as Placed[]) {
		const sha256 = String(file.sha256);
		const size = Number(file.size);
		if (!/^[0-9a-f]{64}$/.test(sha256) || !safePath(file.path)) throw new Error('The archive sent a file name that is not safe to write.');
		if (await sink.has(file.path, size, sha256)) tell({ kept: progress.kept + 1, bytes: progress.bytes + size });
		else {
			const from = progress.bytes;
			let arrived = '';
			for (let attempt = 0; attempt < 3 && arrived !== sha256; attempt++) {
				tell({ bytes: from });
				try {
					arrived = await sink.file(file.path, size, () => ask(`${archive}/api/export/file/${sha256}`, key), (count) => tell({ bytes: progress.bytes + count }));
				} catch (problem) {
					// A browser refuses a few kinds of file name, such as ones ending in .lnk. The rest of the copy goes on.
					if ((problem as Error).name === 'TypeError' || (problem as Error).name === 'NotAllowedError' || (problem as Error).name === 'SecurityError') break;
					throw problem;
				}
			}
			if (!arrived) {
				refused.push(file.path);
				tell({ done: progress.done + 1, bytes: from + size });
				continue;
			}
			if (arrived !== sha256) throw new Error(`“${file.name}” arrived damaged three times. The archive may hold a damaged file. Look at Safekeeping, and restore it from an earlier copy.`);
		}
		entries.push({ path: file.path, sha256, size });
		tell({ done: progress.done + 1 });
	}

	tell({ stage: 'writing' });
	const texts = planTexts(copy, files, await readFonts(copy, (path) => fetch(path)));
	const gone: Sealed[] = [];
	for (const one of scope === 'everything' ? leftOver(before, files) : []) {
		const size = await sink.size(one.path);
		if (size !== null) gone.push({ ...one, size });
	}
	if (gone.length) {
		texts.push({ path: 'data/catalog/left-over-files.csv', text: csv(['file', 'sha256'], gone.map((one) => [one.path, one.sha256])) });
		// Still in the folder, so still in its list.
		entries.push(...gone);
	}
	for (const one of texts) {
		await sink.text(one.path, one.text);
		entries.push({ path: one.path, sha256: await hashText(one.text), size: text.encode(one.text).length });
	}
	let mark = '';
	if (scope === 'everything') {
		for (const one of await seal(copy, entries, hashText)) {
			await sink.text(one.path, one.text);
			if (one.path === 'manifest-sha256.txt') mark = await hashText(one.text);
		}
	}
	let removed = 0;
	if (scope === 'public') {
		const now = new Set(entries.map((one) => one.path));
		for (const one of before) if (!now.has(one.path) && one.path !== VISITOR_LIST && (await sink.remove(one.path))) removed++;
		await sink.text(VISITOR_LIST, visitorList(entries));
	}
	return {
		items: (copy.items as Row[]).length,
		files: files.length - refused.length,
		kept: progress.kept,
		bytes: progress.totalBytes,
		mark,
		refused,
		leftOver: gone.length,
		removed,
		downloads: await sink.close()
	};
}

export interface Checked {
	title: string;
	made: string;
	checked: number;
	changed: string[];
	missing: string[];
	/** In the folder, and not in its list. */
	extra: number;
}

/** Reads every file in a copy again and compares it with the list made when the copy was. Nothing is sent anywhere. */
export async function checkCopy(shelf: Shelf, onProgress: (done: number, total: number) => void): Promise<Checked> {
	const all = await readLists(shelf);
	const info = (await readText(shelf, 'bag-info.txt')) ?? '';
	const line = (label: string) => new RegExp(`^${label}: (.*)$`, 'm').exec(info)?.[1].trim() ?? '';
	const out: Checked = { title: line('Source-Organization'), made: line('Bagging-Date'), checked: 0, changed: [], missing: [], extra: 0 };
	for (const [index, one] of all.entries()) {
		const held = shelf.get(plain(one.path));
		if (!held) out.missing.push(one.path);
		else if ((await hashOf(await held.open())) !== one.sha256) out.changed.push(one.path);
		out.checked++;
		onProgress(index + 1, all.length);
	}
	const listed = new Set([...all.map((one) => plain(one.path)), 'tagmanifest-sha256.txt']);
	out.extra = [...shelf.keys()].filter((path) => !listed.has(path) && !/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*)$/i.test(path)).length;
	return out;
}
