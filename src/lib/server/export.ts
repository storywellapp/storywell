import { error } from '@sveltejs/kit';
import { one, randomToken, newId, run, sha256Hex } from './db.ts';
import { blobKey, isSha256 } from './files.ts';

const DAY = 24 * 60 * 60 * 1000;

/** A key that opens one collection for copying, for a day. Only its fingerprint is kept. */
export async function makeExportKey(db: D1Database, collectionId: string, memberId: string | null): Promise<string> {
	const token = randomToken();
	const now = Date.now();
	await run(db, 'INSERT INTO export_token (token_hash, id, collection_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)', [
		await sha256Hex(token),
		newId(),
		collectionId,
		memberId,
		now,
		now + DAY
	]);
	return token;
}

export async function collectionFromToken(request: Request, db: D1Database): Promise<string> {
	const header = request.headers.get('authorization') ?? '';
	const token = header.startsWith('Bearer ') ? header.slice(7) : '';
	if (!token) error(401, 'An export key is required.');
	const hash = await sha256Hex(token);
	const row = await one<{ collection_id: string; expires_at: number }>(
		db,
		'SELECT collection_id, expires_at FROM export_token WHERE token_hash = ?',
		[hash]
	);
	if (!row || row.expires_at < Date.now()) error(401, 'That export key is not valid.');
	await run(db, 'UPDATE export_token SET last_used_at = ? WHERE token_hash = ?', [Date.now(), hash]);
	return row.collection_id;
}

export async function exportFile(env: Env, collectionId: string, sha256: string): Promise<Response> {
	if (!isSha256(sha256)) error(400, 'That is not a valid hash.');
	const held = await one(
		env.DB,
		`SELECT 1 FROM file JOIN item ON item.id = file.item_id WHERE file.sha256 = ? AND item.collection_id = ?
		 UNION ALL SELECT 1 FROM access_copy JOIN file ON file.id = access_copy.file_id JOIN item ON item.id = file.item_id
			WHERE access_copy.sha256 = ? AND item.collection_id = ?
		 UNION ALL SELECT 1 FROM rendition JOIN file ON file.id = rendition.file_id JOIN item ON item.id = file.item_id
			WHERE rendition.sha256 = ? AND item.collection_id = ?
		 UNION ALL SELECT 1 FROM interview JOIN item ON item.id = interview.item_id WHERE interview.consent_sha256 = ? AND item.collection_id = ?
		 UNION ALL SELECT 1 FROM permission WHERE letter_sha256 = ? AND collection_id = ?
		 LIMIT 1`,
		[sha256, collectionId, sha256, collectionId, sha256, collectionId, sha256, collectionId, sha256, collectionId]
	);
	if (!held) error(404, 'We could not find that.');
	const object = await env.FILES.get(blobKey(sha256));
	if (!object) error(404, 'We could not find that.');
	return new Response(object.body, {
		headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(object.size) }
	});
}
