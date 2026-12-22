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
	const [interviews, cues, extraFiles, places, itemPlaces, stories, storyBlocks, tours, tourStops, markers, exhibits, exhibitBlocks, exhibitEntries] = await Promise.all([
		// A narrator's contact details and review link stay out of exports.
		all<Record<string, unknown>>(
			db,
			`SELECT interview.item_id, narrator, interviewer, recorded_on, recorded_where, consent_method, consent_at, consent_note,
				consent_sha256, terms, review_status, review_note, reviewed_at, interview.created_at
			 FROM interview JOIN item ON item.id = interview.item_id WHERE item.collection_id = ?`,
			[collectionId]
		),
		ofItems('cue'),
		all<Record<string, unknown>>(
			db,
			`SELECT access_copy.sha256, access_copy.name, access_copy.file_id, file.item_id, blob.mime, blob.size, 'access_copy' AS role
			 FROM access_copy JOIN file ON file.id = access_copy.file_id JOIN item ON item.id = file.item_id
			 JOIN blob ON blob.sha256 = access_copy.sha256 WHERE item.collection_id = ?
			 UNION ALL
			 SELECT rendition.sha256, 'web copy of ' || file.name, rendition.file_id, file.item_id, blob.mime, blob.size, 'web_copy'
			 FROM rendition JOIN file ON file.id = rendition.file_id JOIN item ON item.id = file.item_id
			 JOIN blob ON blob.sha256 = rendition.sha256 WHERE item.collection_id = ?
			 UNION ALL
			 SELECT interview.consent_sha256, 'consent', NULL, interview.item_id, blob.mime, blob.size, 'consent'
			 FROM interview JOIN item ON item.id = interview.item_id JOIN blob ON blob.sha256 = interview.consent_sha256
			 WHERE item.collection_id = ?`,
			[collectionId, collectionId, collectionId]
		),
		by('place'),
		all<Record<string, unknown>>(
			db,
			'SELECT item_place.* FROM item_place JOIN place ON place.id = item_place.place_id WHERE place.collection_id = ?',
			[collectionId]
		),
		by('story'),
		all<Record<string, unknown>>(
			db,
			'SELECT story_block.* FROM story_block JOIN story ON story.id = story_block.story_id WHERE story.collection_id = ?',
			[collectionId]
		),
		by('tour'),
		all<Record<string, unknown>>(
			db,
			'SELECT tour_stop.* FROM tour_stop JOIN tour ON tour.id = tour_stop.tour_id WHERE tour.collection_id = ?',
			[collectionId]
		),
		by('marker'),
		by('exhibit'),
		all<Record<string, unknown>>(
			db,
			`SELECT exhibit_block.* FROM exhibit_block JOIN exhibit ON exhibit.id = exhibit_block.exhibit_id
			 WHERE exhibit.collection_id = ? ORDER BY exhibit_block.exhibit_id, exhibit_block.sort`,
			[collectionId]
		),
		all<Record<string, unknown>>(
			db,
			`SELECT exhibit_entry.* FROM exhibit_entry JOIN exhibit_block ON exhibit_block.id = exhibit_entry.block_id
			 JOIN exhibit ON exhibit.id = exhibit_block.exhibit_id WHERE exhibit.collection_id = ? ORDER BY exhibit_entry.block_id, exhibit_entry.sort`,
			[collectionId]
		)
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
	// The organization's own fields, private ones included, because this copy is theirs.
	const [fields, itemFields] = await Promise.all([by('field'), ofItems('item_field')]);
	await record(db, { action: 'export.manifest_read', collectionId });
	return {
		format: 'storywell-export',
		version: 2,
		exported_at: new Date().toISOString(),
		collection,
		items,
		files: [...files, ...extraFiles],
		passages,
		interviews,
		cues,
		places,
		item_places: itemPlaces,
		stories,
		story_blocks: storyBlocks,
		exhibits,
		exhibit_blocks: exhibitBlocks,
		exhibit_entries: exhibitEntries,
		tours,
		tour_stops: tourStops,
		markers,
		subjects,
		fields,
		item_fields: itemFields,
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
		`SELECT 1 FROM file JOIN item ON item.id = file.item_id WHERE file.sha256 = ? AND item.collection_id = ?
		 UNION ALL SELECT 1 FROM access_copy JOIN file ON file.id = access_copy.file_id JOIN item ON item.id = file.item_id
			WHERE access_copy.sha256 = ? AND item.collection_id = ?
		 UNION ALL SELECT 1 FROM rendition JOIN file ON file.id = rendition.file_id JOIN item ON item.id = file.item_id
			WHERE rendition.sha256 = ? AND item.collection_id = ?
		 UNION ALL SELECT 1 FROM interview JOIN item ON item.id = interview.item_id WHERE interview.consent_sha256 = ? AND item.collection_id = ?
		 LIMIT 1`,
		[sha256, collectionId, sha256, collectionId, sha256, collectionId, sha256, collectionId]
	);
	if (!held) error(404, 'We could not find that.');
	const object = await env.FILES.get(blobKey(sha256));
	if (!object) error(404, 'We could not find that.');
	return new Response(object.body, {
		headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(object.size) }
	});
}
