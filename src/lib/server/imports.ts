import { isSteward, type Viewer } from './access.ts';
import { record, recordMany } from './audit.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { blobKey } from './files.ts';
import { attachFiles, type IncomingFile, type ItemRow } from './items.ts';
import { recordRows } from './record-search.ts';
import { unchanged } from './review.ts';
import { dateSort } from '../shared/dates.ts';
import { standardField } from '../shared/standard-fields.ts';
import { isRights, KINDS } from '../shared/vocab.ts';
import { FIELD_LIMIT, fieldKey, LIMITS, MOST_FIELDS, MOST_PER_REQUEST, MOST_ROWS, MOST_SUBJECTS, type Existing, type ItemColumn, type SentRow } from '../shared/import.ts';

/**
 * Bringing in a spreadsheet.
 *
 * Cloudflare's free plan gives one request 50 database calls, and the paid plan
 * 1,000, but a batch counts as one call. A statement takes at most 100 values
 * and a value at most 2 MB. So each request carries up to 100 rows as one JSON
 * value, and SQLite unpacks it with json_each. That also makes each group of
 * rows one transaction: it lands whole, or not at all.
 */

export const isImportId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-hjkmnp-tv-z]{22}$/.test(value);

export interface ImportRow {
	id: string;
	collection_id: string;
	name: string;
	mapping: string;
	items: number;
	created_by: string | null;
	created_at: number;
	undone_at: number | null;
}

export class ImportProblem extends Error {}

/**
 * Rebuilds the record words of many items in one pass. The search table can only
 * be cleared by reading all of it, so doing this once for a hundred items costs
 * a hundredth of doing it for each.
 */
export function reindexItems(db: D1Database, ids: string[]): D1PreparedStatement[] {
	const list = JSON.stringify(ids);
	return [
		stmt(db, "DELETE FROM search WHERE scope IN ('record', 'desk', 'translation') AND item_id IN (SELECT value FROM json_each(?))", [list]),
		...recordRows(db, 'item.id IN (SELECT value FROM json_each(?))', [list])
	];
}

/** An import belongs to one collection. Anyone who is not a steward of it is told it does not exist. */
export async function loadImport(db: D1Database, viewer: Viewer, id: string): Promise<ImportRow | null> {
	const row = await one<ImportRow>(db, 'SELECT * FROM import_batch WHERE id = ?', [id]);
	return row && isSteward(viewer, row.collection_id) ? row : null;
}

/** Items already here with any of these numbers. Rows this import brought in earlier do not count. */
export async function findExisting(db: D1Database, collectionId: string, numbers: string[], accessions: string[], importId: string): Promise<Existing[]> {
	return all<Existing>(
		db,
		`SELECT id, accession, local_id, title, status FROM item
		 WHERE collection_id = ? AND COALESCE(import_id, '') != ? AND (
			(local_id != '' AND lower(local_id) IN (SELECT lower(value) FROM json_each(?)))
			OR lower(accession) IN (SELECT lower(value) FROM json_each(?)))
		 ORDER BY status = 'withdrawn', accession`,
		[collectionId, importId, JSON.stringify(numbers.slice(0, MOST_ROWS)), JSON.stringify(accessions.slice(0, MOST_ROWS))]
	);
}

export interface NewField {
	label: string;
	shown: boolean;
	/** A field of the standard library to switch on, by its key. */
	standard?: string;
}

/** Opens an import and makes any new fields. Starting the same one again is harmless and picks it up where it stopped. */
export async function startImport(
	db: D1Database,
	viewer: Viewer,
	input: { id: string; collectionId: string; name: string; total: number; sheet: string; mapping: unknown; newFields: NewField[] }
): Promise<Record<string, string>> {
	const known = await one<ImportRow>(db, 'SELECT * FROM import_batch WHERE id = ?', [input.id]);
	if (known && known.collection_id !== input.collectionId) throw new ImportProblem('We could not find that import.');
	if (known?.undone_at) throw new ImportProblem('This import was undone. Start a new one.');
	const own = await all<{ id: string; key: string; label: string; standard: string }>(db, 'SELECT id, key, label, standard FROM field WHERE collection_id = ?', [input.collectionId]);
	const byLabel = new Map(own.map((field) => [field.label.trim().toLowerCase(), field.id]));
	const keys = new Set(own.map((field) => field.key));
	const labels = input.newFields
		.map((field) => {
			const known = standardField(field.standard);
			// A standard field that starts private stays private here. Settings is where a second steward can agree to show it.
			if (known) return { label: known.label, shown: known.shown && field.shown === true ? 1 : 0, standard: known.key, help: known.help };
			return { label: String(field.label).trim().slice(0, 80), shown: field.shown === true ? 1 : 0, standard: '', help: '' };
		})
		.filter((field) => field.label);
	const fields: { id: string; key: string; label: string; shown: number; standard: string; help: string }[] = [];
	for (const { label, shown, standard, help } of labels) {
		if (byLabel.has(label.toLowerCase())) continue;
		const same = standard && own.find((field) => field.standard === standard);
		if (same) {
			byLabel.set(label.toLowerCase(), same.id);
			continue;
		}
		const base = standard || fieldKey(label);
		let key = base;
		for (let n = 2; keys.has(key); n++) key = `${base}_${n}`;
		keys.add(key);
		const id = newId();
		byLabel.set(label.toLowerCase(), id);
		fields.push({ id, key, label, shown, standard, help });
	}
	const ownCount = [...own, ...fields].filter((field) => !field.standard).length;
	if (fields.some((field) => !field.standard) && ownCount > MOST_FIELDS) {
		throw new ImportProblem(`A collection can have ${MOST_FIELDS} fields of its own. This sheet would make ${ownCount}. Go back and leave some columns out, or send them to Description.`);
	}
	const statements = [
		stmt(
			db,
			`INSERT INTO field (id, collection_id, key, label, shown, standard, help, sort)
			 SELECT value ->> 'id', ?, value ->> 'key', value ->> 'label', value ->> 'shown', value ->> 'standard', value ->> 'help',
				(SELECT COALESCE(MAX(sort), 0) FROM field WHERE collection_id = ?) + 1 + key
			 FROM json_each(?)`,
			[input.collectionId, input.collectionId, JSON.stringify(fields)]
		),
		stmt(
			db,
			'INSERT INTO import_batch (id, collection_id, name, mapping, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING',
			[
				input.id,
				input.collectionId,
				input.name.slice(0, 200) || 'Spreadsheet',
				JSON.stringify({ sheet: input.sheet, total: input.total, plan: input.mapping }),
				viewer.memberId,
				Date.now()
			]
		)
	];
	if (known) await db.batch(statements);
	else {
		await recordMany(
			db,
			[
				{
					actor: viewer,
					action: 'import.started',
					targetType: 'import',
					targetId: input.id,
					collectionId: input.collectionId,
					detail: { name: input.name.slice(0, 200), rows: input.total, sheet_sha256: input.sheet, new_fields: fields.map((field) => field.label) }
				}
			],
			statements
		);
	}
	return Object.fromEntries(labels.map(({ label }) => [label, byLabel.get(label.toLowerCase())!]));
}

/** The browser already did this. Doing it again here means a changed request cannot store anything a form could not. */
function tidy(row: SentRow): SentRow & { date_sort: number | null } {
	const values: Partial<Record<ItemColumn, string>> = {};
	for (const [column, limit] of Object.entries(LIMITS) as [ItemColumn, number][]) {
		const value = row.values?.[column];
		if (typeof value === 'string' && value.trim()) values[column] = value.trim().slice(0, limit);
	}
	if (values.kind && !KINDS.some(([kind]) => kind === values.kind)) delete values.kind;
	if (values.rights && !isRights(values.rights)) delete values.rights;
	if (values.source_url && !/^https?:\/\//.test(values.source_url)) delete values.source_url;
	return {
		n: Number(row.n) || 0,
		id: String(row.id),
		values,
		subjects: [...new Set((row.subjects ?? []).map((subject) => String(subject).trim().slice(0, 200)).filter(Boolean))].slice(0, MOST_SUBJECTS),
		fields: Object.fromEntries(
			Object.entries(row.fields ?? {})
				.map(([id, value]) => [id, String(value).trim().slice(0, FIELD_LIMIT)])
				.filter(([, value]) => value)
		),
		files: (row.files ?? []).map((name) => String(name).slice(0, 300)).slice(0, 200),
		date_sort: dateSort(values.date_text ?? '')
	};
}

/** Whoever adds words to a field that waits for a second steward becomes the one who asked, as on the item page. */
const askedAgain = (db: D1Database, viewer: Viewer, collectionId: string, json: string) =>
	stmt(
		db,
		`UPDATE field SET asked_by = ? WHERE collection_id = ? AND asked_at IS NOT NULL
			AND id IN (SELECT own.key FROM json_each(?) AS sent, json_each(sent.value, '$.fields') AS own)`,
		[viewer.memberId, collectionId, json]
	);

const DEFAULTS: Partial<Record<ItemColumn, string>> = { title: 'Untitled', kind: 'document', rights: 'CNE' };

/**
 * Adds one group of rows as private drafts, all or nothing. Each row's id comes
 * from the import and the row number, so a group sent twice adds nothing the
 * second time. Numbers continue from the collection's own count and leave no gaps.
 */
export async function addRows(db: D1Database, viewer: Viewer, batch: ImportRow, sent: SentRow[]): Promise<{ added: number }> {
	if (batch.undone_at) throw new ImportProblem('This import was undone. Start a new one.');
	const rows = sent.slice(0, MOST_PER_REQUEST).map(tidy);
	const head = batch.id.slice(0, 16);
	if (rows.some((row) => row.id.length !== 22 || !row.id.startsWith(head))) throw new ImportProblem('These rows belong to another import.');
	const now = Date.now();
	const json = JSON.stringify(rows);
	const columns = Object.keys(LIMITS) as ItemColumn[];
	// Rows added just now carry this moment. A row from an earlier try does not, so nothing is written to it again.
	const mine = `JOIN item ON item.id = sent.value ->> 'id' AND item.import_id = ? AND item.created_at = ?`;
	const results = await db.batch([
		stmt(
			db,
			`INSERT INTO item (id, collection_id, accession, import_id, created_by, created_at, updated_at, date_sort, ${columns.join(', ')})
			 SELECT new.id, collection.id, collection.prefix || '-' || printf('%04d', collection.next_number + new.place), ?, ?, ?, ?, new.value ->> 'date_sort',
				${columns.map((column) => `COALESCE(new.value ->> '$.values.${column}', ${column === 'language' ? 'collection.usual_language' : `'${DEFAULTS[column] ?? ''}'`})`).join(', ')}
			 FROM (SELECT value ->> 'id' AS id, value, ROW_NUMBER() OVER (ORDER BY key) - 1 AS place FROM json_each(?)
				WHERE NOT EXISTS (SELECT 1 FROM item WHERE item.id = value ->> 'id')) AS new
			 JOIN collection ON collection.id = ? ORDER BY new.place`,
			[batch.id, viewer.memberId, now, now, json, batch.collection_id]
		),
		stmt(
			db,
			`UPDATE collection SET next_number = next_number + (SELECT COUNT(*) FROM json_each(?) AS sent ${mine}) WHERE id = ?`,
			[json, batch.id, now, batch.collection_id]
		),
		stmt(
			db,
			`INSERT OR IGNORE INTO item_subject (item_id, subject) SELECT item.id, subject.value FROM json_each(?) AS sent ${mine}, json_each(sent.value, '$.subjects') AS subject`,
			[json, batch.id, now]
		),
		stmt(
			db,
			`INSERT OR IGNORE INTO item_field (item_id, field_id, value) SELECT item.id, field.id, own.value
			 FROM json_each(?) AS sent ${mine}, json_each(sent.value, '$.fields') AS own JOIN field ON field.id = own.key AND field.collection_id = ?`,
			[json, batch.id, now, batch.collection_id]
		),
		askedAgain(db, viewer, batch.collection_id, json),
		...recordRows(db, "item.id IN (SELECT value ->> 'id' FROM json_each(?)) AND item.import_id = ? AND item.created_at = ?", [json, batch.id, String(now)]),
		stmt(
			db,
			`UPDATE import_batch SET items = items + (SELECT COUNT(*) FROM json_each(?) AS sent ${mine}) WHERE id = ?`,
			[json, batch.id, now, batch.id]
		),
		stmt(
			db,
			`INSERT OR IGNORE INTO import_names (item_id, import_id, names) SELECT item.id, item.import_id, sent.value ->> '$.files' FROM json_each(?) AS sent ${mine}
			 WHERE json_array_length(sent.value, '$.files') > 0`,
			[json, batch.id, now]
		),
		stmt(db, `SELECT COUNT(*) AS n FROM json_each(?) AS sent ${mine}`, [json, batch.id, now])
	]);
	return { added: (results[results.length - 1].results[0] as { n: number }).n };
}

/** A box counts as empty if nobody has filled it. "Copyright not evaluated" is how rights start. */
const isEmpty = (item: ItemRow, column: ItemColumn) => (column === 'rights' ? item.rights === 'CNE' : String(item[column] ?? '') === '');

/**
 * Fills the empty boxes of items that are already here, and changes nothing that
 * has words in it. New words that visitors would see send a published item back
 * for review, as they do on its own page. Without permission for that, a
 * published item only gains what stewards alone can see.
 */
export async function fillRows(db: D1Database, viewer: Viewer, batch: ImportRow, sent: SentRow[], published: boolean) {
	if (batch.undone_at) throw new ImportProblem('This import was undone. Start a new one.');
	const rows = new Map(sent.slice(0, MOST_PER_REQUEST).map((row) => [String(row.id), tidy(row)]));
	const ids = JSON.stringify([...rows.keys()]);
	const [items, subjects, own, fields, collection] = await db.batch([
		stmt(db, "SELECT * FROM item WHERE collection_id = ? AND status != 'withdrawn' AND id IN (SELECT value FROM json_each(?))", [batch.collection_id, ids]),
		stmt(db, 'SELECT DISTINCT item_id FROM item_subject WHERE item_id IN (SELECT value FROM json_each(?))', [ids]),
		stmt(db, 'SELECT item_id, field_id FROM item_field WHERE item_id IN (SELECT value FROM json_each(?))', [ids]),
		stmt(db, 'SELECT id, shown FROM field WHERE collection_id = ?', [batch.collection_id]),
		stmt(db, 'SELECT second_review FROM collection WHERE id = ?', [batch.collection_id])
	]);
	const secondReview = (collection.results[0] as { second_review: number } | undefined)?.second_review === 1;
	const hasSubjects = new Set((subjects.results as { item_id: string }[]).map((row) => row.item_id));
	const hasField = new Set((own.results as { item_id: string; field_id: string }[]).map((row) => `${row.item_id} ${row.field_id}`));
	const shown = new Map((fields.results as { id: string; shown: number }[]).map((field) => [field.id, field.shown === 1]));

	const read: ItemRow[] = [];
	const changes: { id: string; accession: string; set: Record<string, string | number | null>; subjects: string[]; fields: Record<string, string>; back: boolean; resent: boolean }[] = [];
	let leftPublished = 0;
	for (const item of items.results as unknown as ItemRow[]) {
		const row = rows.get(item.id)!;
		const set: Record<string, string | number | null> = {};
		for (const [column, value] of Object.entries(row.values) as [ItemColumn, string][]) {
			if (['title', 'kind', 'language'].includes(column) || !isEmpty(item, column)) continue;
			set[column] = value;
			if (column === 'date_text') set.date_sort = row.date_sort;
		}
		let addSubjects = hasSubjects.has(item.id) ? [] : row.subjects;
		let addFields = Object.entries(row.fields).filter(([id]) => shown.has(id) && !hasField.has(`${item.id} ${id}`));
		const visible = Object.keys(set).length > 0 || addSubjects.length > 0 || addFields.some(([id]) => shown.get(id));
		const protect = item.status === 'published' && secondReview;
		if (visible && protect && !published) {
			for (const key of Object.keys(set)) delete set[key];
			addSubjects = [];
			addFields = addFields.filter(([id]) => !shown.get(id));
			leftPublished++;
		}
		if (Object.keys(set).length === 0 && addSubjects.length === 0 && addFields.length === 0) continue;
		read.push(item);
		changes.push({
			id: item.id,
			accession: item.accession,
			set,
			subjects: addSubjects,
			fields: Object.fromEntries(addFields),
			back: visible && protect && published,
			resent: visible && item.status === 'review'
		});
	}
	if (changes.length === 0) return { filled: 0, sentBack: 0, leftPublished };

	const json = JSON.stringify(changes);
	const columns = [...(Object.keys(LIMITS) as ItemColumn[]).filter((column) => !['title', 'kind'].includes(column)), 'date_sort'];
	const sentBack = changes.filter((change) => change.back).map((change) => change.accession);
	await recordMany(
		db,
		[
			{
				actor: viewer,
				action: 'import.filled',
				targetType: 'import',
				targetId: batch.id,
				collectionId: batch.collection_id,
				detail: { name: batch.name, items: changes.map((change) => change.accession), sent_back: sentBack }
			}
		],
		[
			// Someone may have withdrawn or changed one of them since they were read.
			unchanged(db, read),
			stmt(
				db,
				`UPDATE item SET ${columns.map((column) => `${column} = COALESCE(sent.value ->> '$.set.${column}', item.${column})`).join(', ')}, updated_at = ?,
					status = CASE WHEN sent.value ->> 'back' THEN 'review' ELSE item.status END,
					submitted_by = CASE WHEN sent.value ->> 'back' OR sent.value ->> 'resent' THEN ? ELSE item.submitted_by END
				 FROM json_each(?) AS sent WHERE item.id = sent.value ->> 'id' AND item.collection_id = ?`,
				[Date.now(), viewer.memberId, json, batch.collection_id]
			),
			stmt(
				db,
				"INSERT OR IGNORE INTO item_subject (item_id, subject) SELECT sent.value ->> 'id', subject.value FROM json_each(?) AS sent, json_each(sent.value, '$.subjects') AS subject",
				[json]
			),
			stmt(
				db,
				"INSERT OR IGNORE INTO item_field (item_id, field_id, value) SELECT sent.value ->> 'id', own.key, own.value FROM json_each(?) AS sent, json_each(sent.value, '$.fields') AS own",
				[json]
			),
			askedAgain(db, viewer, batch.collection_id, json),
			...reindexItems(db, changes.map((change) => change.id))
		]
	);
	return { filled: changes.length, sentBack: sentBack.length, leftPublished };
}

/** Writes the one line in the history that says how the import ended. */
export async function finishImport(db: D1Database, viewer: Viewer, batch: ImportRow, filled: number) {
	const mapping = JSON.parse(batch.mapping) as { finished?: number };
	if (mapping.finished) return;
	const ends = await one<{ n: number; first: string | null; last: string | null }>(
		db,
		`SELECT COUNT(*) AS n, MIN(accession) AS first, MAX(accession) AS last FROM item WHERE collection_id = ? AND import_id = ?`,
		[batch.collection_id, batch.id]
	);
	await recordMany(
		db,
		[
			{
				actor: viewer,
				action: 'import.finished',
				targetType: 'import',
				targetId: batch.id,
				collectionId: batch.collection_id,
				detail: { name: batch.name, items: ends?.n ?? 0, first: ends?.first, last: ends?.last, filled }
			}
		],
		[stmt(db, "UPDATE import_batch SET mapping = json_set(mapping, '$.finished', ?, '$.filled', ?) WHERE id = ?", [Date.now(), filled, batch.id])]
	);
}

/**
 * Why a draft from this import cannot be undone, or null if it can. Every change
 * to an item writes to the history, so an item with a line of its own has been
 * worked on, and so has one with a scan that someone other than the person undoing
 * it added. Scans from before that was written down count as another's if anyone
 * else added scans to this import. The rest catches a draft that something else
 * already points to, or a printed marker opens. ?1 is the person undoing it.
 */
const KEPT = `CASE
	WHEN item.status != 'draft' THEN 'moved'
	WHEN item.updated_at != item.created_at OR EXISTS (SELECT 1 FROM event WHERE event.target_type = 'item' AND event.target_id = item.id) THEN 'edited'
	WHEN EXISTS (SELECT 1 FROM file WHERE file.item_id = item.id AND COALESCE(file.added_by, (SELECT actor_id FROM event
		WHERE event.target_type = 'import' AND event.target_id = item.import_id AND event.action = 'import.files_added' AND actor_id IS NOT ?1 LIMIT 1), ?1) IS NOT ?1) THEN 'edited'
	WHEN EXISTS (SELECT 1 FROM marker WHERE marker.target_type = 'item' AND marker.target_id = item.id) THEN 'used'
	WHEN ${[
		...['story_block', 'exhibit_entry', 'tour_stop', 'evidence', 'mention', 'voice', 'item_place', 'request', 'interview', 'tour_picture'].map((table) => [table, 'item_id']),
		['tour_stop', 'voice_item_id'],
		...['exhibit', 'story'].map((table) => [table, 'cover_item_id']),
		['item_link', 'item_id'],
		['item_link', 'other_id']
	]
		// One question for each table. D1 refuses a single SELECT joined from this many.
		.map(([table, column]) => `item.id IN (SELECT ${column} FROM ${table} WHERE ${column} IS NOT NULL)`)
		.join(' OR ')} THEN 'used'
	END`;

export type KeptWhy = 'moved' | 'edited' | 'used';

export async function undoOutlook(db: D1Database, batch: ImportRow, viewer: Viewer) {
	const rows = await all<{ why: KeptWhy | null; n: number }>(
		db,
		`SELECT ${KEPT} AS why, COUNT(*) AS n FROM item WHERE item.collection_id = ?2 AND item.import_id = ?3 GROUP BY why`,
		[viewer.memberId, batch.collection_id, batch.id]
	);
	const count = (why: KeptWhy | null) => rows.find((row) => row.why === why)?.n ?? 0;
	return { canUndo: count(null), moved: count('moved'), edited: count('edited'), used: count('used') };
}

/** Removes a group of untouched drafts and any bytes nothing else uses. Call it until `left` is 0. */
export async function undoSome(env: Env, viewer: Viewer, batch: ImportRow): Promise<{ removed: number; left: number }> {
	const db = env.DB;
	const items = await all<{ id: string; accession: string }>(
		db,
		`SELECT item.id, item.accession FROM item WHERE item.collection_id = ?2 AND item.import_id = ?3 AND ${KEPT} IS NULL ORDER BY item.accession LIMIT 200`,
		[viewer.memberId, batch.collection_id, batch.id]
	);
	if (items.length > 0) {
		const ids = JSON.stringify(items.map((item) => item.id));
		const shas = (
			await all<{ sha256: string }>(
				db,
				`SELECT sha256 FROM file WHERE item_id IN (SELECT value FROM json_each(?1))
				 UNION SELECT rendition.sha256 FROM rendition JOIN file ON file.id = rendition.file_id WHERE file.item_id IN (SELECT value FROM json_each(?1))
				 UNION SELECT access_copy.sha256 FROM access_copy JOIN file ON file.id = access_copy.file_id WHERE file.item_id IN (SELECT value FROM json_each(?1))`,
				[ids]
			)
		).map((row) => row.sha256);
		await recordMany(
			db,
			[
				{
					actor: viewer,
					action: 'import.undone',
					targetType: 'import',
					targetId: batch.id,
					collectionId: batch.collection_id,
					detail: { name: batch.name, items: items.map((item) => item.accession), sha256: shas }
				}
			],
			[
				stmt(db, 'DELETE FROM search WHERE item_id IN (SELECT value FROM json_each(?))', [ids]),
				stmt(db, `DELETE FROM item WHERE import_id = ? AND status = 'draft' AND id IN (SELECT value FROM json_each(?))`, [batch.id, ids])
			]
		);
		if (shas.length > 0) {
			const unused = await all<{ sha256: string }>(
				db,
				`DELETE FROM blob WHERE sha256 IN (SELECT value FROM json_each(?))
					AND NOT EXISTS (SELECT 1 FROM file WHERE file.sha256 = blob.sha256)
					AND NOT EXISTS (SELECT 1 FROM rendition WHERE rendition.sha256 = blob.sha256)
					AND NOT EXISTS (SELECT 1 FROM access_copy WHERE access_copy.sha256 = blob.sha256)
					AND NOT EXISTS (SELECT 1 FROM interview WHERE interview.consent_sha256 = blob.sha256)
					AND NOT EXISTS (SELECT 1 FROM permission WHERE permission.letter_sha256 = blob.sha256)
				 RETURNING sha256`,
				[JSON.stringify(shas)]
			);
			for (let i = 0; i < unused.length; i += 1000) await env.FILES.delete(unused.slice(i, i + 1000).map((row) => blobKey(row.sha256)));
		}
	}
	const { canUndo } = await undoOutlook(db, batch, viewer);
	if (canUndo === 0) await run(db, 'UPDATE import_batch SET undone_at = ? WHERE id = ? AND undone_at IS NULL', [Date.now(), batch.id]);
	return { removed: items.length, left: canUndo };
}

/** Adds uploaded files to one draft from this import. A file it already has is not added again. */
export async function addImportFiles(db: D1Database, viewer: Viewer, batch: ImportRow, itemId: string, files: IncomingFile[]) {
	if (batch.undone_at) throw new ImportProblem('This import was undone.');
	const item = await one<{ id: string; status: string }>(db, 'SELECT id, status FROM item WHERE id = ? AND import_id = ? AND collection_id = ?', [itemId, batch.id, batch.collection_id]);
	if (!item) throw new ImportProblem('That item is not part of this import.');
	if (item.status !== 'draft') throw new ImportProblem('That item is no longer a draft. Add files to it from its own page.');
	const have = await all<{ sha256: string }>(db, "SELECT sha256 FROM file WHERE item_id = ? AND role = 'original'", [itemId]);
	const known = new Set(have.map((file) => file.sha256));
	const fresh = files.filter((file) => !known.has(file.sha256) && known.add(file.sha256));
	if (fresh.length === 0) return { added: 0 };
	// One line in the history for each person and hour of adding files, instead of one for every scan.
	const said = await one(
		db,
		"SELECT 1 FROM event WHERE target_type = 'import' AND target_id = ? AND action = 'import.files_added' AND actor_id = ? AND at > ?",
		[batch.id, viewer.memberId, Date.now() - 3_600_000]
	);
	if (!said) {
		await record(db, {
			actor: viewer,
			action: 'import.files_added',
			targetType: 'import',
			targetId: batch.id,
			collectionId: batch.collection_id,
			detail: { name: batch.name }
		});
	}
	await attachFiles(db, itemId, fresh, have.length, viewer.memberId);
	return { added: fresh.length };
}

export interface ImportItem {
	id: string;
	accession: string;
	local_id: string;
	title: string;
	status: string;
	names: string[];
	have: { name: string; size: number }[];
}

/** What the browser needs to match a folder of scans: numbers, the names the sheet gave, and the files already there. */
export async function importItems(db: D1Database, batch: ImportRow): Promise<ImportItem[]> {
	const rows = await all<Omit<ImportItem, 'names' | 'have'> & { names: string | null; have: string }>(
		db,
		`SELECT item.id, item.accession, item.local_id, item.title, item.status, import_names.names,
			(SELECT json_group_array(json_object('name', file.name, 'size', blob.size)) FROM file JOIN blob ON blob.sha256 = file.sha256
				WHERE file.item_id = item.id AND file.role = 'original') AS have
		 FROM item LEFT JOIN import_names ON import_names.item_id = item.id WHERE item.collection_id = ? AND item.import_id = ? ORDER BY item.accession`,
		[batch.collection_id, batch.id]
	);
	return rows.map((row) => ({ ...row, names: JSON.parse(row.names ?? '[]'), have: JSON.parse(row.have) }));
}
