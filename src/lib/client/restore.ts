import { COPY_TABLES, HELD_LISTS, allFiles, rows, type Copy, type Row } from '../shared/copy/tables.ts';
import { hashOf } from './copy.ts';
import { Refused } from './send.ts';
import { plain, readLists, readText, type Shelf } from './shelf.ts';

/** What a copy says about itself, before anything is sent. */
export interface Found {
	copy: Copy;
	title: string;
	from: string;
	made: string;
	items: number;
	files: number;
	bytes: number;
	/** Stored files the copy ought to have and does not. */
	missing: string[];
	/** Where each stored file is, by its fingerprint. */
	where: Map<string, string>;
}

export async function readFound(shelf: Shelf): Promise<Found> {
	const text = await readText(shelf, 'data/catalog/storywell-export.json');
	if (!text) throw new Error('This folder is a copy, but its catalog is missing. Look for data/catalog/storywell-export.json.');
	let copy: Copy;
	try {
		copy = JSON.parse(text) as Copy;
	} catch {
		throw new Error('The catalog in this copy is damaged and cannot be read. Try an earlier copy.');
	}
	if (copy.format !== 'storywell-export' || !copy.collection) throw new Error('This is not a copy that Storywell can bring in.');
	const where = new Map<string, string>();
	for (const one of await readLists(shelf)) if (one.safe && shelf.has(plain(one.path)) && !where.has(one.sha256)) where.set(one.sha256, plain(one.path));
	const wanted = needed(copy);
	const missing = [...wanted].filter(([sha256]) => !where.has(sha256)).map(([, file]) => String(file.name));
	return {
		copy,
		title: String(copy.collection.title ?? ''),
		from: copy.site?.address || copy.site?.name || '',
		made: String(copy.exported_at ?? '').slice(0, 10),
		items: rows(copy, 'items').length,
		files: wanted.size,
		bytes: [...wanted.values()].reduce((sum, file) => sum + Number(file.size ?? 0), 0),
		missing,
		where
	};
}

/** Every stored file once, by its fingerprint. */
function needed(copy: Copy): Map<string, Row> {
	return new Map(allFiles(copy).filter((file) => /^[0-9a-f]{64}$/.test(String(file.sha256))).map((file) => [String(file.sha256), file]));
}

export interface BringProgress {
	stage: 'files' | 'catalog' | 'finishing';
	done: number;
	total: number;
	bytes: number;
	totalBytes: number;
}

export interface Brought {
	items: number;
	files: number;
	/** Files that were missing or damaged, by name. */
	lost: string[];
	/** Rows that belonged to something that is not in the copy. */
	left: number;
}

const CHUNK_ROWS = 200;
const CHUNK_BYTES = 400_000;

function* chunks(list: Row[]): Generator<Row[]> {
	let part: Row[] = [];
	let size = 0;
	for (const row of list) {
		const length = JSON.stringify(row).length;
		if (part.length && (part.length >= CHUNK_ROWS || size + length > CHUNK_BYTES)) {
			yield part;
			part = [];
			size = 0;
		}
		part.push(row);
		size += length;
	}
	if (part.length) yield part;
}

/** How to reach the archive. The page uses the browser's ways, and the tests their own. */
export interface Road {
	get<T>(path: string): Promise<T>;
	post<T>(path: string, body: unknown): Promise<T>;
	upload(path: string, blob: Blob, sha256: string, mime: string, onPart: (part: number) => void): Promise<void>;
}

/** Sends a copy to this archive. `resume` is the id of one that was cut short. */
export async function bringIn(road: Road, shelf: Shelf, found: Found, resume: string | null, onProgress: (progress: BringProgress) => void): Promise<Brought> {
	const { copy } = found;
	const progress: BringProgress = { stage: 'files', done: 0, total: 0, bytes: 0, totalBytes: found.bytes };
	const tell = (change: Partial<BringProgress>) => onProgress(Object.assign(progress, change));

	let id = resume;
	if (!id) {
		id = (
			await road.post<{ id: string }>('/desk/api/restore', {
				version: copy.version,
				schema: copy.schema,
				scope: copy.scope,
				exported_at: copy.exported_at,
				address: copy.site?.address,
				collection: copy.collection,
				numbers: rows(copy, 'items').map((item) => item.accession)
			})
		).id;
	}
	// Every step says which copy it is from. Two copies of one collection must never be mixed.
	const step = <T,>(body: Record<string, unknown>) => road.post<T>(`/desk/api/restore/${id}`, { ...body, made: copy.exported_at });
	const already = new Set((await road.get<{ files: string[] }>(`/desk/api/restore/${id}`)).files);

	const lost: string[] = [];
	const files = [...needed(copy)];
	tell({ total: files.length });
	for (const [sha256, file] of files) {
		const size = Number(file.size ?? 0);
		const path = found.where.get(sha256);
		if (!path) lost.push(String(file.name));
		else if (!already.has(sha256)) {
			const blob = await shelf.get(path)!.open();
			// A damaged file stays out. The server would refuse it as well.
			if ((await hashOf(blob)) !== sha256) lost.push(String(file.name));
			else {
				const before = progress.bytes;
				await again(() => road.upload(`/desk/api/restore/${id}/file`, blob, sha256, String(file.mime ?? 'application/octet-stream'), (part) => tell({ bytes: before + size * part })));
				tell({ bytes: before });
			}
		}
		tell({ done: progress.done + 1, bytes: progress.bytes + size });
	}

	const lists = COPY_TABLES.map((table) => table.key).filter((key) => key !== 'collection');
	tell({ stage: 'catalog', done: 0, total: lists.reduce((sum, key) => sum + rows(copy, key).length, 0) });
	let left = 0;
	for (const list of lists) {
		for (const part of chunks(rows(copy, list))) {
			left += (await step<{ left: number }>({ step: 'rows', list, rows: part })).left;
			tell({ done: progress.done + part.length });
		}
	}

	const items = rows(copy, 'items').length;
	tell({ stage: 'finishing', done: 0, total: items });
	for (let after: string | null = ''; after !== null; ) {
		after = (await step<{ next: string | null }>({ step: 'search', after })).next;
		tell({ done: Math.min(items, progress.done + 4) });
	}
	for (const list of HELD_LISTS) {
		const standing = rows(copy, list).map((row) => ({ id: row.id, status: row.status }));
		for (const part of chunks(standing)) await step({ step: 'release', list, rows: part });
	}
	await step({ step: 'finish', left });
	return { items, files: files.length - lost.length, lost, left };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A long upload meets a dropped connection sooner or later. */
async function again(work: () => Promise<void>) {
	for (let attempt = 0; ; attempt++) {
		try {
			return await work();
		} catch (problem) {
			if (problem instanceof Refused || attempt >= 5) throw problem;
			await wait(1000 * 2 ** attempt);
		}
	}
}
