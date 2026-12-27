import { error } from '@sveltejs/kit';
import { canOpenFiles, isSteward, loadCirclesFor, loadItemCircles, mayLeave, permitOpens, type ItemAccess, type ItemCircles, type Viewer } from './access.ts';
import { all, one, run } from './db.ts';
import type { Logo } from './site.ts';
import { findLocation, LOCATION, type Location } from '../shared/photo.ts';
import { sharingLimit } from './limits.ts';

export const SINGLE_UPLOAD_LIMIT = 90 * 1024 * 1024;
export const PART_SIZE = 50 * 1024 * 1024;
/** R2 writes one object of about this size at most, and the last step is one write. */
export const LARGEST_FILE = 4.5 * 1024 * 1024 * 1024;

/** Types a browser may show in place. Anything else, including SVG and HTML, downloads. */
const SHOWN_INLINE = new Set([
	'application/pdf',
	'image/jpeg',
	'image/png',
	'image/webp',
	'image/gif',
	'image/avif',
	'audio/mpeg',
	'audio/mp4',
	'audio/x-m4a',
	'audio/aac',
	'audio/flac',
	'audio/webm',
	'audio/ogg',
	'audio/wav',
	'audio/x-wav',
	'video/mp4',
	'video/webm',
	'video/quicktime'
]);

export const isSha256 = (value: string) => /^[0-9a-f]{64}$/.test(value);
export const blobKey = (sha256: string) => `blobs/${sha256.slice(0, 2)}/${sha256}`;

export function cleanMime(value: string | null): string {
	const mime = (value ?? '').split(';')[0].trim().toLowerCase();
	return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime) ? mime : 'application/octet-stream';
}

export function cleanFileName(name: string): string {
	const base = name.split(/[\\/]/).pop() ?? 'file';
	const safe = base.replace(/[\u0000-\u001f"<>|:*?]/g, '').trim();
	return (safe || 'file').slice(0, 200);
}

export async function rememberBlob(db: D1Database, sha256: string, size: number, mime: string) {
	await run(
		db,
		'INSERT INTO blob (sha256, size, mime, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(sha256) DO NOTHING',
		[sha256, size, mime, Date.now()]
	);
}

/**
 * Always writes, even if the bytes are already here. R2 refuses the write unless
 * they match the hash, so a completed upload proves the sender holds the file.
 */
export async function storeUpload(
	env: Env,
	sha256: string,
	mime: string,
	body: ReadableStream | ArrayBuffer,
	size: number
) {
	if (!isSha256(sha256)) error(400, 'That is not a valid file hash.');
	try {
		await env.FILES.put(blobKey(sha256), body, { sha256, httpMetadata: { contentType: mime } });
	} catch {
		error(422, 'The file changed on the way here. Please try again.');
	}
	await rememberBlob(env.DB, sha256, size, mime);
}

export async function recordProof(db: D1Database, sha256: string, owner: string) {
	await run(
		db,
		'INSERT INTO upload_proof (sha256, owner, created_at) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET created_at = excluded.created_at',
		[sha256, owner, Date.now()]
	);
}

export async function hasProof(db: D1Database, sha256: string, owner: string): Promise<boolean> {
	return (await one(db, 'SELECT 1 FROM upload_proof WHERE sha256 = ? AND owner = ?', [sha256, owner])) !== null;
}

interface FileRow {
	id: string;
	sha256: string;
	name: string;
	role: string;
	mime: string;
	size: number;
	item_id: string;
	collection_id: string;
	status: ItemAccess['status'];
	record_access: ItemAccess['record_access'];
	file_access: ItemAccess['file_access'];
	created_by: string | null;
	sealed_until: number | null;
	open_until: number | null;
	here_only: number;
	small_only: number;
	copy_sha256: string | null;
	copy_name: string | null;
	copy_mime: string | null;
	copy_size: number | null;
	has_private: number;
	narrator_terms: string | null;
	location: Location | null;
	original_open: number;
	web_sha256: string | null;
	web_mime: string | null;
	web_size: number | null;
}

/** A narrator's private stretches count even if no transcript line marks them. */
function narratorKeepsPrivate(terms: string | null): boolean {
	try {
		return (JSON.parse(terms || '{}').private_ranges ?? []).length > 0;
	} catch {
		return true;
	}
}

export interface Served {
	sha256: string;
	name: string;
	mime: string;
	size: number;
}

export interface ChooseOptions {
	/** False gives a steward what a visitor would get. */
	original?: boolean;
	/** The web-size copy of a picture, if it has one. */
	size?: 'web';
	/** Lets a file nobody has looked inside yet be looked at now. Without it, such a file is held back. */
	bucket?: R2Bucket;
	/**
	 * Only for deciding which links a page shows, never for sending bytes. A file
	 * nobody has looked inside yet is listed, and looked at when it is asked for.
	 */
	listing?: boolean;
}

/**
 * Looks inside a stored file, once, for the place where it was made, and
 * remembers the answer, "could not tell" included. The server does this itself,
 * so it does not depend on who sent the file or how. If storage does not answer,
 * nothing is remembered, and the file is held back until it does.
 */
export async function checkLocation(db: D1Database, bucket: R2Bucket, sha256: string, size: number): Promise<Location> {
	let missing = false;
	const found = await findLocation(async (offset, length) => {
		const bytes = await bucket
			.get(blobKey(sha256), { range: { offset, length: Math.min(length, size - offset) } })
			.then((object) => object?.arrayBuffer())
			.catch(() => null);
		if (bytes) return new Uint8Array(bytes);
		missing = true;
		throw new Error('Storage did not answer.');
	}, size);
	if (missing) return LOCATION.unsure;
	await run(db, 'UPDATE file SET location = ? WHERE sha256 = ? AND location IS NULL', [found, sha256]);
	return found;
}

/**
 * Looks inside a few files nobody has looked at yet, published ones first, so
 * that stewards hear of one that is held back before a visitor misses it.
 */
export async function lookInside(env: Env, limit: number, collectionId: string | null = null) {
	const files = await all<{ sha256: string; size: number }>(
		env.DB,
		`SELECT file.sha256, blob.size FROM file JOIN blob ON blob.sha256 = file.sha256 JOIN item ON item.id = file.item_id
		 WHERE file.location IS NULL AND (?1 IS NULL OR item.collection_id = ?1)
		 GROUP BY file.sha256 ORDER BY MAX(item.status = 'published') DESC, blob.size LIMIT ?2`,
		[collectionId, limit]
	);
	for (const file of files) await checkLocation(env.DB, env.FILES, file.sha256, file.size);
}

/** Published files of a collection that nobody has looked inside yet. */
export const countUnseen = async (db: D1Database, collectionId: string) =>
	(
		await all<{ n: number }>(
			db,
			`SELECT COUNT(DISTINCT file.sha256) AS n FROM file JOIN item ON item.id = file.item_id
			 WHERE file.location IS NULL AND item.collection_id = ? AND item.status = 'published' AND item.file_access = 'public'`,
			[collectionId]
		)
	)[0].n;

export const webCopyName = (name: string, mime: string) =>
	`${name.replace(/\.[a-z0-9]{1,5}$/i, '')}.${mime === 'image/webp' ? 'webp' : 'jpg'}`;

const FILE_ROW = `SELECT file.id, file.sha256, file.name, file.role, file.item_id, blob.mime, blob.size,
			item.collection_id, item.status, item.record_access, item.file_access, item.created_by, item.sealed_until,
			item.open_until, item.here_only, item.small_only,
			copy.sha256 AS copy_sha256, copy.name AS copy_name, copy_blob.mime AS copy_mime, copy_blob.size AS copy_size,
			EXISTS (SELECT 1 FROM cue WHERE cue.file_id = file.id AND cue.restricted = 1) AS has_private,
			interview.terms AS narrator_terms, file.location, file.original_open,
			web.sha256 AS web_sha256, web_blob.mime AS web_mime, web_blob.size AS web_size
		 FROM file
		 JOIN blob ON blob.sha256 = file.sha256
		 JOIN item ON item.id = file.item_id
		 LEFT JOIN interview ON interview.item_id = file.item_id
		 LEFT JOIN access_copy copy ON copy.file_id = file.id
		 LEFT JOIN blob copy_blob ON copy_blob.sha256 = copy.sha256
		 LEFT JOIN rendition web ON web.file_id = file.id
		 LEFT JOIN blob web_blob ON web_blob.sha256 = web.sha256`;

/**
 * Which bytes a viewer gets for a file, or null. Stewards get the original. A
 * recording with private lines reaches anyone else only through a public copy
 * with those parts removed, and never at all without one.
 *
 * An original of any kind that carries the place where it was made, or may do,
 * goes to stewards only. Everyone else gets the web copy, which carries nothing
 * but the picture, and nothing at all if there is no web copy. A steward may open
 * the original. A picture whose owner allows only a small copy works the same way.
 */
export async function chooseFile(db: D1Database, viewer: Viewer, fileId: string, options: ChooseOptions = {}): Promise<Served | null> {
	const file = await one<FileRow>(db, `${FILE_ROW} WHERE file.id = ?`, [fileId]);
	return file ? pickBytes(db, viewer, file, await loadItemCircles(db, file.item_id), options) : null;
}

/** The same decision for many files at once, for listing them on a page. Files the viewer gets nothing for are left out. */
export async function chooseFiles(db: D1Database, viewer: Viewer, fileIds: string[], options: Omit<ChooseOptions, 'bucket' | 'listing'> = {}): Promise<Map<string, Served>> {
	const out = new Map<string, Served>();
	if (!fileIds.length) return out;
	const files = await all<FileRow>(db, `${FILE_ROW} WHERE file.id IN (SELECT value FROM json_each(?))`, [JSON.stringify(fileIds)]);
	const circles = await loadCirclesFor(db, files.map((file) => file.item_id));
	for (const file of files) {
		const served = await pickBytes(db, viewer, file, circles.get(file.item_id)!, { ...options, listing: true });
		if (served) out.set(file.id, served);
	}
	return out;
}

async function pickBytes(db: D1Database, viewer: Viewer, file: FileRow, circles: ItemCircles, options: ChooseOptions): Promise<Served | null> {
	if (!canOpenFiles(viewer, file, circles)) return null;
	const manages = isSteward(viewer, file.collection_id) || (file.status === 'draft' && file.created_by === viewer.memberId);
	const original = { sha256: file.sha256, name: file.name, mime: file.mime, size: file.size };
	const web =
		file.web_sha256 && file.web_mime && file.web_size !== null
			? { sha256: file.web_sha256, name: webCopyName(file.name, file.web_mime), mime: file.web_mime, size: file.web_size }
			: null;
	if (manages && options.original !== false) return options.size === 'web' && web ? web : original;
	if (file.copy_sha256 && file.copy_mime && file.copy_size !== null) {
		return { sha256: file.copy_sha256, name: file.copy_name ?? file.name, mime: file.copy_mime, size: file.copy_size };
	}
	if (file.has_private || narratorKeepsPrivate(file.narrator_terms)) return manages ? original : null;
	if (options.size === 'web' && web) return web;
	if (file.small_only && file.role === 'original' && file.mime.startsWith('image/')) return web;
	if (file.original_open) return original;
	const location =
		file.location ??
		(options.bucket ? await checkLocation(db, options.bucket, file.sha256, file.size) : options.listing ? LOCATION.none : LOCATION.unsure);
	return location === LOCATION.none ? original : web;
}

/** What the narrator said about who may listen. Terms that cannot be read count as a no. */
function narratorLetsOut(terms: string | null): boolean {
	try {
		return terms === null || (JSON.parse(terms) as { listen?: string }).listen !== 'stewards';
	} catch {
		return false;
	}
}

/**
 * The files of an item that may go to somebody the stewards said yes to. They get
 * the original, which can hold the place where it was made. Promises made to other
 * people still count: a picture with covered faces goes out covered, a recording
 * with private parts goes out without them or not at all, a picture whose owner
 * allows a small copy goes out small, and what somebody sent for their group only,
 * or for later, stays.
 */
export async function filesToGive(db: D1Database, itemId: string, permit?: Parameters<typeof permitOpens>[0]): Promise<Map<string, Served>> {
	const out = new Map<string, Served>();
	const files = await all<FileRow>(db, `${FILE_ROW} WHERE file.item_id = ? AND file.role = 'original' ORDER BY file.sort`, [itemId]);
	if (!files.length || !(permit ? permitOpens(permit, files[0]) : mayLeave(files[0]))) return out;
	if (await sharingLimit(db, itemId, { access: 'public', circles: [] })) return out;
	for (const file of files) {
		if (!narratorLetsOut(file.narrator_terms)) continue;
		if (file.copy_sha256 && file.copy_mime && file.copy_size !== null) out.set(file.id, { sha256: file.copy_sha256, name: file.copy_name ?? file.name, mime: file.copy_mime, size: file.copy_size });
		else if (file.has_private || narratorKeepsPrivate(file.narrator_terms)) continue;
		else if (file.small_only && file.mime.startsWith('image/')) {
			if (file.web_sha256 && file.web_mime && file.web_size !== null) out.set(file.id, { sha256: file.web_sha256, name: webCopyName(file.name, file.web_mime), mime: file.web_mime, size: file.web_size });
		} else out.set(file.id, { sha256: file.sha256, name: file.name, mime: file.mime, size: file.size });
	}
	return out;
}

/** The only way bytes leave storage. Refusals look like a missing file. */
export async function serveFile(
	env: Env,
	viewer: Viewer,
	fileId: string,
	request: Request,
	download: boolean
): Promise<Response> {
	const asked = new URL(request.url).searchParams;
	const file = await chooseFile(env.DB, viewer, fileId, {
		original: asked.get('copy') !== '1',
		size: asked.get('size') === 'web' ? 'web' : undefined,
		bucket: env.FILES
	});
	if (!file) error(404, 'We could not find that.');
	return streamBlob(env, file, request, download);
}

export async function streamBlob(env: Env, file: Served, request: Request, download: boolean): Promise<Response> {
	const etag = `"${file.sha256}"`;
	const headers = new Headers({
		'Content-Type': SHOWN_INLINE.has(file.mime) ? file.mime : 'application/octet-stream',
		'Content-Disposition': `${download || !SHOWN_INLINE.has(file.mime) ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
		'Content-Security-Policy': "default-src 'none'; sandbox",
		'X-Content-Type-Options': 'nosniff',
		'Cross-Origin-Resource-Policy': 'same-origin',
		'Cache-Control': 'private, no-cache',
		'Accept-Ranges': 'bytes',
		ETag: etag
	});
	if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });

	const range = parseRange(request.headers.get('range'), file.size);
	const object = await env.FILES.get(blobKey(file.sha256), range ? { range } : undefined);
	if (!object) error(404, 'We could not find that.');

	if (range) {
		headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${file.size}`);
		headers.set('Content-Length', String(range.length));
		return new Response(object.body, { status: 206, headers });
	}
	headers.set('Content-Length', String(file.size));
	return new Response(object.body, { headers });
}

export function parseRange(header: string | null, size: number) {
	const match = header?.match(/^bytes=(\d*)-(\d*)$/);
	if (!match || (match[1] === '' && match[2] === '')) return null;
	if (match[1] === '') {
		const length = Math.min(Number(match[2]), size);
		return { offset: size - length, length };
	}
	const offset = Number(match[1]);
	const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
	if (offset >= size || end < offset) return null;
	return { offset, length: end - offset + 1 };
}

/**
 * The archive's logo is kept apart from the collections' files. It belongs to no
 * item, is public by nature, and deleting an item can never take it away.
 */
const logoKey = (sha256: string) => `site/logo/${sha256}`;

export const storeLogo = (env: Env, sha256: string, mime: string, bytes: ArrayBuffer) =>
	env.FILES.put(logoKey(sha256), bytes, { sha256, httpMetadata: { contentType: mime } });

export const deleteLogo = (env: Env, sha256: string) => env.FILES.delete(logoKey(sha256));

export async function serveLogo(env: Env, logo: Logo | null, sha256: string): Promise<Response> {
	const object = logo && logo.sha256 === sha256 && SHOWN_INLINE.has(logo.mime) ? await env.FILES.get(logoKey(sha256)) : null;
	if (!logo || !object) error(404, 'We could not find that.');
	return new Response(object.body, {
		headers: {
			'Content-Type': logo.mime,
			'Content-Length': String(object.size),
			'Content-Security-Policy': "default-src 'none'; sandbox",
			// The address names these exact bytes, so a new logo has a new address.
			'Cache-Control': 'public, max-age=31536000, immutable'
		}
	});
}
