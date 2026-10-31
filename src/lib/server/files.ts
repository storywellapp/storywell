import { error } from '@sveltejs/kit';
import { canOpenFiles, loadItemCircles, type ItemAccess, type Viewer } from './access.ts';
import { one, run } from './db.ts';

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
	'audio/ogg',
	'audio/wav',
	'audio/x-wav',
	'video/mp4',
	'video/webm'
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
}

/** The only way bytes leave storage. Refusals look like a missing file. */
export async function serveFile(
	env: Env,
	viewer: Viewer,
	fileId: string,
	request: Request,
	download: boolean
): Promise<Response> {
	const file = await one<FileRow>(
		env.DB,
		`SELECT file.sha256, file.name, file.role, file.item_id, blob.mime, blob.size,
			item.collection_id, item.status, item.record_access, item.file_access, item.created_by
		 FROM file
		 JOIN blob ON blob.sha256 = file.sha256
		 JOIN item ON item.id = file.item_id
		 WHERE file.id = ?`,
		[fileId]
	);
	if (!file) error(404, 'We could not find that.');
	const circles = await loadItemCircles(env.DB, file.item_id);
	if (!canOpenFiles(viewer, file, circles)) error(404, 'We could not find that.');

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

function parseRange(header: string | null, size: number) {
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
