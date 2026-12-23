import { recordClause, fileClause, type Viewer } from './access.ts';
import { all, newId, one, placeholders, run, stmt } from './db.ts';
import { record } from './audit.ts';
import { blobKey, cleanFileName } from './files.ts';
import { pagesBefore } from '../shared/pages.ts';
import { recordRows } from './record-search.ts';
import { CHANGED_SINCE, reopenItem } from './review.ts';
import { groupSeries } from '../shared/series.ts';
import { shownCue } from './cues.ts';

export interface ItemRow {
	id: string;
	collection_id: string;
	accession: string;
	title: string;
	title_as_found: string;
	kind: string;
	summary: string;
	description: string;
	creator: string;
	publisher: string;
	date_text: string;
	date_sort: number | null;
	language: string;
	place: string;
	source: string;
	source_url: string;
	rights: string;
	rights_holder: string;
	rights_note: string;
	content_note: string;
	status: 'draft' | 'review' | 'published' | 'withdrawn';
	record_access: 'public' | 'circle' | 'stewards';
	file_access: 'public' | 'circle' | 'stewards' | 'none';
	ai_allowed: number;
	deposit_id: string | null;
	checklist: string;
	thumb_file_id: string | null;
	created_by: string | null;
	submitted_by: string | null;
	reviewed_by: string | null;
	created_at: number;
	updated_at: number;
	/** Goes up with every change while the item waits for review. */
	revision: number;
	published_at: number | null;
	/** When anyone at all could first see it. The database writes this down. See migrations/0005. */
	public_at: number | null;
	withdrawn_at: number | null;
	withdrawn_by: string | null;
	sealed_until: number | null;
	tombstone: string;
	import_id: string | null;
	/** Its real size, once a steward has confirmed it. */
	height_mm: number | null;
	width_mm: number | null;
	/** The number the organization already uses for this. */
	local_id: string;
	series: string;
	alt_text: string;
}

export interface ListedItem {
	id: string;
	accession: string;
	local_id: string;
	title: string;
	kind: string;
	summary: string;
	creator: string;
	date_text: string;
	date_sort: number | null;
	status: string;
	thumb: string | null;
	/** How wide the picture is for its height, so a page can hold its place before it loads. */
	shape: number | null;
	/** 1 when there is a note to read before looking, so lists leave the picture out. */
	noted: number;
	collection_id: string;
	collection_slug: string;
	collection_title: string;
}

export interface ListOptions {
	collectionId?: string;
	/** These items and no others. */
	ids?: string[];
	/** Several collections at once. */
	collections?: string[];
	/** Dated on one of these days of the year, each written as month times 100 plus day. */
	days?: number[];
	/** Only items with a picture this viewer may see. */
	pictured?: boolean;
	kind?: string;
	subject?: string;
	decadeStart?: number;
	/** Every spelling of one series. See src/lib/shared/series.ts. */
	series?: string[];
	order?: 'date' | 'added' | 'title';
	limit?: number;
	offset?: number;
}

/** Items this viewer may see. Thumbnails count as files, so they follow file access. */
export async function listItems(db: D1Database, viewer: Viewer, options: ListOptions = {}) {
	const record = recordClause(viewer, 'item');
	const file = fileClause(viewer, 'item');
	const where: string[] = [record.sql, "item.status = 'published'"];
	const params: (string | number | null)[] = [...file.params, ...record.params];
	if (options.collectionId) {
		where.push('item.collection_id = ?');
		params.push(options.collectionId);
	}
	if (options.ids) {
		where.push('item.id IN (SELECT value FROM json_each(?))');
		params.push(JSON.stringify(options.ids));
	}
	if (options.collections) {
		where.push('item.collection_id IN (SELECT value FROM json_each(?))');
		params.push(JSON.stringify(options.collections));
	}
	if (options.days) {
		where.push('item.date_sort % 10000 IN (SELECT value FROM json_each(?))');
		params.push(JSON.stringify(options.days));
	}
	if (options.pictured) {
		where.push(`item.thumb_file_id IS NOT NULL AND item.content_note = '' AND ${file.sql}`);
		params.push(...file.params);
	}
	if (options.kind) {
		where.push('item.kind = ?');
		params.push(options.kind);
	}
	if (options.subject) {
		where.push('EXISTS (SELECT 1 FROM item_subject s WHERE s.item_id = item.id AND s.subject = ?)');
		params.push(options.subject);
	}
	if (options.decadeStart !== undefined) {
		where.push('item.date_sort >= ? AND item.date_sort < ?');
		params.push(options.decadeStart * 10000, (options.decadeStart + 10) * 10000);
	}
	if (options.series) {
		where.push(`item.series IN (${placeholders(options.series)})`);
		params.push(...options.series);
	}
	const order = {
		date: 'item.date_sort IS NULL, item.date_sort, item.accession',
		added: 'item.published_at DESC, item.accession DESC',
		title: 'item.title COLLATE NOCASE'
	}[options.order ?? 'date'];
	params.push(options.limit ?? 60, options.offset ?? 0);
	const items = await all<ListedItem>(
		db,
		`SELECT item.id, item.accession, item.local_id, item.title, item.kind, item.summary, item.creator,
			item.date_text, item.date_sort, item.status, item.collection_id,
			collection.slug AS collection_slug, collection.title AS collection_title,
			CASE WHEN ${file.sql} AND item.content_note = '' THEN item.thumb_file_id END AS thumb, item.content_note <> '' AS noted,
			(SELECT 1.0 * f.width / f.height FROM file f WHERE f.item_id = item.id AND f.role = 'original' AND f.width > 0 AND f.height > 0
			 ORDER BY f.sort, f.created_at, f.id LIMIT 1) AS shape
		 FROM item JOIN collection ON collection.id = item.collection_id
		 WHERE ${where.join(' AND ')}
		 ORDER BY ${order} LIMIT ? OFFSET ?`,
		params
	);
	// Not even its proportions, if the picture itself may not be seen.
	return items.map((item) => (item.thumb ? item : { ...item, shape: null }));
}

export async function countItems(db: D1Database, viewer: Viewer, collectionId: string): Promise<number> {
	const clause = recordClause(viewer, 'item');
	const row = await one<{ n: number }>(
		db,
		`SELECT COUNT(*) AS n FROM item WHERE ${clause.sql} AND item.status = 'published' AND item.collection_id = ?`,
		[...clause.params, collectionId]
	);
	return row?.n ?? 0;
}

export async function facets(db: D1Database, viewer: Viewer, collectionId: string | string[]) {
	const clause = recordClause(viewer, 'item');
	const scope = `FROM item WHERE ${clause.sql} AND item.status = 'published' AND item.collection_id IN (SELECT value FROM json_each(?))`;
	const params = [...clause.params, JSON.stringify([collectionId].flat())];
	const [kinds, subjects, decades, series] = await Promise.all([
		all<{ kind: string; n: number }>(db, `SELECT item.kind, COUNT(*) AS n ${scope} GROUP BY item.kind ORDER BY n DESC`, params),
		all<{ subject: string; n: number }>(
			db,
			`SELECT s.subject, COUNT(*) AS n FROM item_subject s JOIN item ON item.id = s.item_id
			 WHERE ${clause.sql} AND item.status = 'published' AND item.collection_id IN (SELECT value FROM json_each(?))
			 GROUP BY s.subject ORDER BY n DESC, s.subject LIMIT 30`,
			params
		),
		all<{ decade: number; n: number }>(
			db,
			`SELECT (item.date_sort / 100000) * 10 AS decade, COUNT(*) AS n ${scope}
			 AND item.date_sort IS NOT NULL GROUP BY decade ORDER BY decade`,
			params
		),
		all<{ series: string; n: number }>(db, `SELECT item.series, COUNT(*) AS n ${scope} AND item.series != '' GROUP BY item.series LIMIT 2000`, params)
	]);
	return { kinds, subjects, decades, series: groupSeries(series) };
}

/** Next permanent number. Numbers are never reused, even after deletion. */
export async function nextAccession(db: D1Database, collectionId: string): Promise<string> {
	const row = await one<{ prefix: string; n: number }>(
		db,
		`UPDATE collection SET next_number = next_number + 1 WHERE id = ?
		 RETURNING prefix, next_number - 1 AS n`,
		[collectionId]
	);
	if (!row) throw new Error('Unknown collection');
	return `${row.prefix}-${String(row.n).padStart(4, '0')}`;
}

export const EDITABLE_FIELDS = [
	'title',
	'title_as_found',
	'kind',
	'summary',
	'description',
	'creator',
	'publisher',
	'date_text',
	'date_sort',
	'language',
	'place',
	'source',
	'source_url',
	'rights',
	'rights_holder',
	'rights_note',
	'content_note',
	'ai_allowed',
	'alt_text',
	'local_id',
	'series'
] as const;

type EditableField = (typeof EDITABLE_FIELDS)[number];
export type ItemFields = Partial<Record<EditableField, string | number | null>>;

export async function createItem(
	db: D1Database,
	options: { collectionId: string; createdBy: string | null; fields: ItemFields; depositId?: string }
): Promise<{ id: string; accession: string }> {
	const id = newId();
	const accession = await nextAccession(db, options.collectionId);
	const now = Date.now();
	const entries = Object.entries(options.fields).filter(([key]) =>
		(EDITABLE_FIELDS as readonly string[]).includes(key)
	);
	// The collection's usual language, or none at all. A guess would go out to libraries as a fact.
	if (options.fields.language === undefined) {
		const usual = await one<{ usual_language: string }>(db, 'SELECT usual_language FROM collection WHERE id = ?', [options.collectionId]);
		entries.push(['language', usual?.usual_language ?? '']);
	}
	await run(
		db,
		`INSERT INTO item (id, collection_id, accession, created_by, deposit_id, created_at, updated_at
			${entries.map(([key]) => `, ${key}`).join('')})
		 VALUES (?, ?, ?, ?, ?, ?, ?${entries.map(() => ', ?').join('')})`,
		[
			id,
			options.collectionId,
			accession,
			options.createdBy,
			options.depositId ?? null,
			now,
			now,
			...entries.map(([, value]) => value ?? null)
		]
	);
	await reindexItem(db, id);
	return { id, accession };
}

export async function updateItem(db: D1Database, id: string, fields: ItemFields) {
	const entries = Object.entries(fields).filter(([key]) =>
		(EDITABLE_FIELDS as readonly string[]).includes(key)
	);
	if (entries.length === 0) return;
	await run(
		db,
		`UPDATE item SET ${entries.map(([key]) => `${key} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
		[...entries.map(([, value]) => value ?? null), Date.now(), id]
	);
	await reindexItem(db, id);
}

export const cleanSubjects = (subjects: string[]) => [...new Set(subjects.map((s) => s.trim()).filter(Boolean))].slice(0, 30);

/** `uris` holds the addresses of standard terms chosen just now. A subject that stays keeps the one it had. */
export async function setSubjects(db: D1Database, itemId: string, subjects: string[], uris: Map<string, string> = new Map()) {
	const clean = cleanSubjects(subjects);
	await db.batch([
		stmt(db, 'DELETE FROM item_subject WHERE item_id = ? AND subject NOT IN (SELECT value FROM json_each(?))', [itemId, JSON.stringify(clean)]),
		...clean.map((subject) =>
			stmt(db, "INSERT INTO item_subject (item_id, subject, uri) VALUES (?, ?, ?) ON CONFLICT (item_id, subject) DO UPDATE SET uri = excluded.uri WHERE excluded.uri != ''", [
				itemId,
				subject,
				uris.get(subject) ?? ''
			])
		)
	]);
	await reindexItem(db, itemId);
}

/**
 * Rebuilds the search rows for one item. Record fields are one row, protected
 * by record access, and private fields another, for the Desk only. Each page of text is another, protected by file access.
 * Withdrawn items leave the index entirely.
 */
export async function reindexItem(db: D1Database, itemId: string) {
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [itemId]);
	const statements = [stmt(db, 'DELETE FROM search WHERE item_id = ?', [itemId])];
	if (item && item.status !== 'withdrawn') {
		statements.push(...recordRows(db, 'item.id = ?', [itemId]));
		const [passages, files] = await Promise.all([
			all<{ file_id: string; page: number; body: string }>(
				db,
				'SELECT file_id, page, body FROM passage WHERE item_id = ? ORDER BY page',
				[itemId]
			),
			all<{ id: string; pages: number | null }>(
				db,
				"SELECT id, pages FROM file WHERE item_id = ? AND role = 'original' ORDER BY sort, created_at",
				[itemId]
			)
		]);
		// A hit on the third scan of a letter opens page 3 of the letter.
		const before = pagesBefore(files);
		for (const passage of passages) {
			statements.push(
				stmt(db, "INSERT INTO search (item_id, page, scope, title, body) VALUES (?, ?, 'file', ?, ?)", [
					itemId,
					(before.get(passage.file_id) ?? 0) + passage.page,
					item.title,
					passage.body
				])
			);
		}
		// A transcript is searched in stretches of about a minute, and a hit opens
		// the recording at that point. Private lines are never indexed, and neither is
		// a software draft that nobody has checked.
		const interview = await one<{ terms: string }>(db, 'SELECT terms FROM interview WHERE item_id = ?', [itemId]);
		const searchable = interview ? JSON.parse(interview.terms || '{}').search !== false : true;
		const cues = searchable
			? await all<{ start_ms: number; speaker: string; body: string }>(
					db,
					`SELECT start_ms, speaker, body FROM cue WHERE item_id = ? AND ${shownCue()} ORDER BY start_ms`,
					[itemId]
				)
			: [];
		for (const stretch of stretches(cues)) {
			statements.push(
				stmt(db, "INSERT INTO search (item_id, page, scope, title, body) VALUES (?, ?, 'cue', ?, ?)", [
					itemId,
					stretch.second,
					item.title,
					stretch.body
				])
			);
		}
	}
	// D1 limits how much one batch can hold, so long documents go in groups.
	for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
}

function stretches(cues: { start_ms: number; speaker: string; body: string }[]) {
	const out: { second: number; body: string }[] = [];
	for (const cue of cues) {
		const last = out[out.length - 1];
		const line = cue.speaker ? `${cue.speaker}: ${cue.body}` : cue.body;
		if (last && cue.start_ms / 1000 - last.second < 60) last.body += `\n${line}`;
		else out.push({ second: Math.floor(cue.start_ms / 1000), body: line });
	}
	return out;
}

export interface ChecklistAnswers {
	rights: boolean;
	people: boolean;
	harm: boolean;
	accuracy: boolean;
}

const checklistDone = (answers: ChecklistAnswers) =>
	answers.rights && answers.people && answers.harm && answers.accuracy;

/** An interview is the narrator's before it is the archive's. */
async function narratorBlocks(db: D1Database, itemId: string): Promise<string | null> {
	const interview = await one<{ review_status: string }>(db, 'SELECT review_status FROM interview WHERE item_id = ?', [itemId]);
	if (!interview || interview.review_status === 'approved' || interview.review_status === 'waived') return null;
	if (interview.review_status === 'withdrawn') return 'The narrator withdrew this interview.';
	return 'The narrator has not approved this interview yet. Send them a review link from the interview page.';
}

/** New words on a published item take a second person, like the first ones did. Call this before writing them. */
export const sendBackForReview = (db: D1Database, item: Pick<ItemRow, 'id'>, viewer: Viewer): Promise<boolean> => reopenItem(db, item, viewer.memberId);

export type PublishResult = { ok: true; status: 'published' | 'review' } | { ok: false; reason: string };

/** Sends an item for review, or publishes it if this collection needs no second person. */
export async function submitItem(
	db: D1Database,
	viewer: Viewer,
	item: ItemRow,
	secondReview: boolean,
	answers: ChecklistAnswers
): Promise<PublishResult> {
	if (!checklistDone(answers)) return { ok: false, reason: 'Answer all four questions first.' };
	const blocked = await narratorBlocks(db, item.id);
	if (blocked) return { ok: false, reason: blocked };
	const now = Date.now();
	const steward = viewer.steward.includes(item.collection_id);
	const status = !secondReview && steward ? 'published' : 'review';
	await run(
		db,
		`UPDATE item SET status = ?, checklist = ?, submitted_by = ?, updated_at = ?,
			published_at = CASE WHEN ? = 'published' THEN ? ELSE published_at END WHERE id = ?`,
		[status, JSON.stringify(answers), viewer.memberId, now, status, now, item.id]
	);
	await reindexItem(db, item.id);
	await record(db, {
		actor: viewer,
		action: status === 'published' ? 'item.published' : 'item.submitted',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, checklist: answers }
	});
	return { ok: true, status };
}

/** Publishing takes two people. The person who submitted cannot approve. */
export async function approveItem(
	db: D1Database,
	viewer: Viewer,
	item: ItemRow,
	secondReview: boolean,
	seen: number | null
): Promise<PublishResult> {
	if (item.status !== 'review') return { ok: false, reason: 'This item is not waiting for review.' };
	if (secondReview && item.submitted_by === viewer.memberId) {
		return { ok: false, reason: 'A second steward needs to approve this.' };
	}
	const blocked = await narratorBlocks(db, item.id);
	if (blocked) return { ok: false, reason: blocked };
	const now = Date.now();
	const approved = await one(
		db,
		"UPDATE item SET status = 'published', reviewed_by = ?, published_at = ?, updated_at = ? WHERE id = ? AND status = 'review' AND revision = ? RETURNING id",
		[viewer.memberId, now, now, item.id, seen]
	);
	if (!approved) return { ok: false, reason: CHANGED_SINCE };
	await reindexItem(db, item.id);
	await record(db, {
		actor: viewer,
		action: 'item.published',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, submitted_by: item.submitted_by }
	});
	return { ok: true, status: 'published' };
}

export async function returnToDraft(db: D1Database, viewer: Viewer, item: ItemRow, note: string) {
	await run(db, "UPDATE item SET status = 'draft', updated_at = ? WHERE id = ?", [Date.now(), item.id]);
	await reindexItem(db, item.id);
	await record(db, {
		actor: viewer,
		action: 'item.returned',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, note }
	});
}

/** Hiding is instant and takes one person. Safety does not wait for a second opinion. */
export async function withdrawItem(db: D1Database, viewer: Viewer, item: ItemRow, tombstone: string) {
	const now = Date.now();
	await run(
		db,
		"UPDATE item SET status = 'withdrawn', withdrawn_at = ?, withdrawn_by = ?, tombstone = ?, updated_at = ? WHERE id = ?",
		[now, viewer.memberId, tombstone, now, item.id]
	);
	await reindexItem(db, item.id);
	await record(db, {
		actor: viewer,
		action: 'item.withdrawn',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession }
	});
}

/** Restored items go back to review. Nothing returns to public view by itself. */
export async function restoreItem(db: D1Database, viewer: Viewer, item: ItemRow) {
	await run(db, "UPDATE item SET status = 'review', submitted_by = ?, withdrawn_at = NULL, tombstone = '', updated_at = ? WHERE id = ?", [
		viewer.memberId,
		Date.now(),
		item.id
	]);
	await reindexItem(db, item.id);
	await record(db, {
		actor: viewer,
		action: 'item.restored',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession }
	});
}

/** Removes the record and its bytes. The history keeps only the number and the hashes. */
export async function deleteItemForGood(env: Env, viewer: Viewer, item: ItemRow) {
	const db = env.DB;
	const files = await all<{ sha256: string }>(
		db,
		`SELECT sha256 FROM file WHERE item_id = ?
		 UNION SELECT access_copy.sha256 FROM access_copy JOIN file ON file.id = access_copy.file_id WHERE file.item_id = ?
		 UNION SELECT rendition.sha256 FROM rendition JOIN file ON file.id = rendition.file_id WHERE file.item_id = ?
		 UNION SELECT consent_sha256 FROM interview WHERE item_id = ? AND consent_sha256 IS NOT NULL`,
		[item.id, item.id, item.id, item.id]
	);
	await run(db, 'DELETE FROM search WHERE item_id = ?', [item.id]);
	// Quotes from it would otherwise outlive it, shown with no source.
	await run(db, "DELETE FROM story_block WHERE item_id = ? AND kind IN ('item', 'quote')", [item.id]);
	await run(db, "DELETE FROM exhibit_block WHERE kind IN ('item', 'quote', 'recording') AND id IN (SELECT block_id FROM exhibit_entry WHERE item_id = ?)", [item.id]);
	await run(db, 'DELETE FROM item WHERE id = ?', [item.id]);
	for (const { sha256 } of files) {
		const used = await one(
			db,
			`SELECT 1 FROM file WHERE sha256 = ? UNION ALL SELECT 1 FROM access_copy WHERE sha256 = ?
			 UNION ALL SELECT 1 FROM rendition WHERE sha256 = ?
			 UNION ALL SELECT 1 FROM interview WHERE consent_sha256 = ? LIMIT 1`,
			[sha256, sha256, sha256, sha256]
		);
		if (used) continue;
		await run(db, 'DELETE FROM blob WHERE sha256 = ?', [sha256]);
		await env.FILES.delete(blobKey(sha256));
	}
	await record(db, {
		actor: viewer,
		action: 'item.deleted',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, sha256: files.map((f) => f.sha256) }
	});
}

export interface IncomingFile {
	sha256: string;
	name: string;
	pages?: number | null;
	textState?: 'none' | 'extracted' | 'transcribed' | 'needs_ocr';
	passages?: { page: number; body: string }[];
	thumbSha256?: string | null;
	/** Size of a picture as it is seen, after any rotation the camera noted. */
	width?: number | null;
	height?: number | null;
	/** A web-size copy of a picture, already uploaded. */
	web?: { sha256: string; width: number; height: number } | null;
}

/** Every fingerprint in an incoming file, each of which the sender must have uploaded. */
export const incomingHashes = (file: IncomingFile | undefined) =>
	[file?.sha256, file?.thumbSha256, file?.web?.sha256].filter((sha): sha is string => Boolean(sha));

const pixels = (value: unknown) => (Number.isInteger(value) && (value as number) > 0 && (value as number) < 1000000 ? (value as number) : null);

/** Links stored bytes to an item, keeps their text, and picks the thumbnail. `after` is how many files it already has. */
export async function attachFiles(db: D1Database, itemId: string, files: IncomingFile[], after = 0, addedBy: string | null = null) {
	let thumbId: string | null = null;
	for (const [index, file] of files.entries()) {
		const fileId = newId();
		const statements = [
			stmt(
				db,
				`INSERT INTO file (id, item_id, sha256, name, pages, text_state, text_source, width, height, sort, created_at, added_by)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
					fileId,
					itemId,
					file.sha256,
					cleanFileName(file.name),
					file.pages ?? null,
					file.textState ?? 'none',
					file.textState === 'extracted' ? 'document' : '',
					pixels(file.width),
					pixels(file.height),
					after + index,
					Date.now(),
					addedBy
				]
			),
			...(file.web && pixels(file.web.width) && pixels(file.web.height)
				? [
						stmt(db, 'INSERT INTO rendition (file_id, sha256, width, height, created_at) VALUES (?, ?, ?, ?, ?)', [
							fileId,
							file.web.sha256,
							file.web.width,
							file.web.height,
							Date.now()
						])
					]
				: []),
			...(file.passages ?? [])
				.filter((passage) => passage.body.trim())
				.slice(0, 5000)
				.map((passage) =>
					stmt(db, 'INSERT INTO passage (id, item_id, file_id, page, body) VALUES (?, ?, ?, ?, ?)', [
						newId(),
						itemId,
						fileId,
						passage.page,
						passage.body.slice(0, 50000)
					])
				)
		];
		for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
		if (file.thumbSha256 && !thumbId) {
			thumbId = newId();
			await run(
				db,
				"INSERT INTO file (id, item_id, sha256, name, role, sort, created_at) VALUES (?, ?, ?, 'thumbnail.webp', 'thumb', 999, ?)",
				[thumbId, itemId, file.thumbSha256, Date.now()]
			);
		}
	}
	if (thumbId) await run(db, 'UPDATE item SET thumb_file_id = ? WHERE id = ? AND (thumb_file_id IS NULL OR ? = 0)', [thumbId, itemId, after]);
	await reindexItem(db, itemId);
}
