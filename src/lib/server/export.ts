import { error } from '@sveltejs/kit';
import { record } from './audit.ts';
import { all, one, run, sha256Hex } from './db.ts';
import { blobKey, isSha256 } from './files.ts';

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

/** Everything needed to rebuild this collection somewhere else. */
export async function buildManifest(db: D1Database, collectionId: string) {
	const by = (table: string, column = 'collection_id') =>
		all<Record<string, unknown>>(db, `SELECT * FROM ${table} WHERE ${column} = ?`, [collectionId]);
	const ofItems = (table: string) =>
		all<Record<string, unknown>>(
			db,
			`SELECT ${table}.* FROM ${table} JOIN item ON item.id = ${table}.item_id WHERE item.collection_id = ?`,
			[collectionId]
		);
	const [collection, items, files, passages, subjects, voices, findings, people, requests, deposits, circles, events, agreements] =
		await Promise.all([
			one<Record<string, unknown>>(db, 'SELECT * FROM collection WHERE id = ?', [collectionId]),
			by('item'),
			all<Record<string, unknown>>(
				db,
				`SELECT file.*, blob.mime, blob.size FROM file JOIN blob ON blob.sha256 = file.sha256
				 JOIN item ON item.id = file.item_id WHERE item.collection_id = ?`,
				[collectionId]
			),
			ofItems('passage'),
			ofItems('item_subject'),
			ofItems('voice'),
			by('finding'),
			by('person'),
			// Visitors' contact details stay out of exports.
			all<Record<string, unknown>>(
				db,
				'SELECT id, item_id, kind, relation, body, status, decision, created_at, decided_at FROM request WHERE collection_id = ?',
				[collectionId]
			),
			all<Record<string, unknown>>(
				db,
				'SELECT id, status, depositor_name, relation, message, terms, agreement_id, agreement_hash, created_at FROM deposit WHERE collection_id = ?',
				[collectionId]
			),
			by('circle'),
			by('event'),
			by('agreement')
		]);
	const [evidence, mentions, names] = await Promise.all([
		all<Record<string, unknown>>(
			db,
			'SELECT evidence.* FROM evidence JOIN finding ON finding.id = evidence.finding_id WHERE finding.collection_id = ?',
			[collectionId]
		),
		all<Record<string, unknown>>(
			db,
			'SELECT mention.* FROM mention JOIN person ON person.id = mention.person_id WHERE person.collection_id = ?',
			[collectionId]
		),
		all<Record<string, unknown>>(
			db,
			'SELECT person_name.* FROM person_name JOIN person ON person.id = person_name.person_id WHERE person.collection_id = ?',
			[collectionId]
		)
	]);
	await record(db, { action: 'export.manifest_read', collectionId });
	return {
		format: 'storywell-export',
		version: 1,
		exported_at: new Date().toISOString(),
		collection,
		items,
		files,
		passages,
		subjects,
		voices,
		findings,
		evidence,
		people,
		names,
		mentions,
		requests,
		deposits,
		circles,
		agreements,
		events
	};
}

export async function exportFile(env: Env, collectionId: string, sha256: string): Promise<Response> {
	if (!isSha256(sha256)) error(400, 'That is not a valid hash.');
	const held = await one(
		env.DB,
		'SELECT 1 FROM file JOIN item ON item.id = file.item_id WHERE file.sha256 = ? AND item.collection_id = ? LIMIT 1',
		[sha256, collectionId]
	);
	if (!held) error(404, 'We could not find that.');
	const object = await env.FILES.get(blobKey(sha256));
	if (!object) error(404, 'We could not find that.');
	return new Response(object.body, {
		headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(object.size) }
	});
}
