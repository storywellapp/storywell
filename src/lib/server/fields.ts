import type { Viewer } from './access.ts';
import { FIELD_LIMIT } from '../shared/import.ts';
import { record } from './audit.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { reindexRecords } from './record-search.ts';
import { CHANGED_SINCE, secondReviewOn } from './review.ts';
import type { SuggestedField } from '../shared/starting-points.ts';

/**
 * An organization's own fields: facts it keeps that Storywell has no box for.
 *
 * Each one is private until a steward says visitors can see it. A private field
 * is read here only by the Desk and the full export. Every public page and feed
 * asks `publicFields` or `publicFieldsOf`, which cannot return a private one.
 */
export interface FieldRow {
	id: string;
	collection_id: string;
	key: string;
	label: string;
	help: string;
	shown: number;
	sort: number;
	asked_by: string | null;
	asked_at: number | null;
	/** Goes up when the field or, while it waits for a second steward, anything written in it changes. */
	revision: number;
	/** Which field of the standard library it is, or empty. See shared/standard-fields.ts. */
	standard: string;
}

export interface OwnFact {
	key: string;
	/** The standard field it is, which decides its name in feeds. */
	standard?: string;
	label: string;
	value: string;
}

/** How many a collection may make up itself. Standard fields are extra. */
export const MOST_FIELDS = 40;
export const LONGEST_VALUE = FIELD_LIMIT;

export const fieldsOf = (db: D1Database, collectionId: string) =>
	all<FieldRow>(db, 'SELECT * FROM field WHERE collection_id = ? ORDER BY sort, label', [collectionId]);

/** Facts for an item page. The caller has already decided that this reader may see the record. */
export const publicFields = (db: D1Database, itemId: string) =>
	all<OwnFact>(
		db,
		`SELECT field.key, field.standard, field.label, item_field.value FROM item_field
		 JOIN field ON field.id = item_field.field_id JOIN item ON item.id = item_field.item_id
		 WHERE item_field.item_id = ? AND field.shown = 1 AND field.collection_id = item.collection_id
		 ORDER BY field.sort, field.label`,
		[itemId]
	);

/** The same for many fully public records at once, by item, for library systems. */
export async function publicFieldsFor(db: D1Database, itemIds: string[]) {
	const byItem = new Map<string, OwnFact[]>();
	const rows = await all<OwnFact & { item_id: string }>(
		db,
		`SELECT item_field.item_id, field.key, field.standard, field.label, item_field.value FROM item_field
		 JOIN field ON field.id = item_field.field_id JOIN item ON item.id = item_field.item_id
		 WHERE item_field.item_id IN (SELECT value FROM json_each(?)) AND field.shown = 1 AND field.collection_id = item.collection_id
			AND item.status = 'published' AND item.record_access = 'public' ORDER BY field.sort, field.label`,
		[JSON.stringify(itemIds)]
	);
	for (const { item_id, ...fact } of rows) byItem.set(item_id, [...(byItem.get(item_id) ?? []), fact]);
	return byItem;
}

/** The public facts of every fully public record in a collection, by item, for the spreadsheet. */
export async function publicFieldsOf(db: D1Database, collectionId: string) {
	const rows = await all<OwnFact & { item_id: string }>(
		db,
		`SELECT item_field.item_id, field.key, field.standard, field.label, item_field.value FROM item_field
		 JOIN field ON field.id = item_field.field_id JOIN item ON item.id = item_field.item_id
		 WHERE item.collection_id = ? AND field.collection_id = item.collection_id AND field.shown = 1
			AND item.status = 'published' AND item.record_access = 'public'`,
		[collectionId]
	);
	const byItem = new Map<string, OwnFact[]>();
	for (const { item_id, ...fact } of rows) byItem.set(item_id, [...(byItem.get(item_id) ?? []), fact]);
	const columns = (await fieldsOf(db, collectionId)).filter((field) => field.shown === 1).map(({ key, label, standard }) => ({ key, label, standard }));
	return { columns, byItem };
}

/**
 * The boxes to fill in for an item on the Desk. Contributors get only the
 * public ones, because the private ones are for the people who run the archive.
 */
export function editorFields(db: D1Database, collectionId: string, itemId: string, steward: boolean) {
	return all<{ id: string; key: string; standard: string; label: string; help: string; shown: number; value: string }>(
		db,
		`SELECT field.id, field.key, field.standard, field.label, field.help, field.shown, COALESCE(item_field.value, '') AS value
		 FROM field LEFT JOIN item_field ON item_field.field_id = field.id AND item_field.item_id = ?
		 WHERE field.collection_id = ? AND (field.shown = 1 OR ? = 1) ORDER BY field.sort, field.label`,
		[itemId, collectionId, steward ? 1 : 0]
	);
}

/**
 * Saves the values sent from the item editor. The caller rebuilds the item's
 * search rows afterwards. Returns the keys that changed, split by whether
 * visitors can see them, because only those need a second steward. The same
 * batch sends a published item back for review when a public one changed, so new
 * words are never on show before someone has read them.
 */
export async function saveOwnFields(
	db: D1Database,
	viewer: Viewer,
	item: { id: string; collection_id: string; status: string },
	steward: boolean,
	valueFor: (fieldId: string) => string | null
): Promise<{ shown: string[]; hidden: string[]; movedToReview: boolean }> {
	const changed = { shown: [] as string[], hidden: [] as string[], movedToReview: false };
	const ids: string[] = [];
	const statements: D1PreparedStatement[] = [];
	for (const field of await editorFields(db, item.collection_id, item.id, steward)) {
		const value = valueFor(field.id);
		if (value === null || value === field.value) continue;
		changed[field.shown ? 'shown' : 'hidden'].push(field.key);
		ids.push(field.id);
		statements.push(
			value
				? stmt(
						db,
						'INSERT INTO item_field (item_id, field_id, value) VALUES (?, ?, ?) ON CONFLICT (item_id, field_id) DO UPDATE SET value = excluded.value',
						[item.id, field.id, value]
					)
				: stmt(db, 'DELETE FROM item_field WHERE item_id = ? AND field_id = ?', [item.id, field.id]),
			// Whoever changes something that waits for a second steward becomes the one who asked.
			stmt(db, 'UPDATE field SET asked_by = ? WHERE id = ? AND asked_at IS NOT NULL', [viewer.memberId, field.id])
		);
	}
	if (!statements.length) return changed;
	// The database looks at who sees each field, because that may have changed since they were read above.
	const reopen = stmt(
		db,
		`UPDATE item SET status = 'review', submitted_by = ?, updated_at = ?
		 WHERE id = ? AND (status = 'review' OR (status = 'published' AND (SELECT second_review FROM collection WHERE id = item.collection_id) = 1))
			AND EXISTS (SELECT 1 FROM field WHERE shown = 1 AND id IN (SELECT value FROM json_each(?))) RETURNING id`,
		[viewer.memberId, Date.now(), item.id, JSON.stringify(ids)]
	);
	const [reopened] = await db.batch([reopen, ...statements]);
	changed.movedToReview = item.status === 'published' && reopened.results.length > 0;
	return changed;
}

export const fieldKey = (label: string) =>
	label
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_|_$/g, '')
		.slice(0, 40) || 'field';

export type FieldResult = { ok: true; asked?: boolean } | { ok: false; reason: string };

const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function addFields(
	db: D1Database,
	viewer: Viewer,
	collectionId: string,
	wanted: (Omit<SuggestedField, 'key'> & { key?: string })[]
): Promise<FieldResult> {
	const existing = await fieldsOf(db, collectionId);
	const keys = new Set(existing.map((field) => field.key));
	const already = (field: { label: string; standard?: string }) =>
		existing.find((other) => sameLabel(other.label, field.label) || (field.standard && other.standard === field.standard));
	const fresh = wanted.filter((field) => !already(field));
	// A field made by hand with the same name is the same thing, so it becomes the standard one and keeps its words and its privacy.
	const adopted = wanted.flatMap((field) => {
		const same = already(field);
		return field.standard && same && !same.standard && !existing.some((other) => other.standard === field.standard) ? [{ id: same.id, standard: field.standard }] : [];
	});
	if (fresh.length === 0 && adopted.length === 0) return { ok: false, reason: 'There is already a field with that name.' };
	const ownCount = [...existing, ...fresh].filter((field) => !field.standard).length;
	if (fresh.some((field) => !field.standard) && ownCount > MOST_FIELDS) return { ok: false, reason: `A collection can have up to ${MOST_FIELDS} fields of its own.` };
	let sort = Math.max(0, ...existing.map((field) => field.sort));
	const statements = fresh.map((field) => {
		const base = field.key ?? fieldKey(field.label);
		let key = base;
		for (let n = 2; keys.has(key); n++) key = `${base}_${n}`;
		keys.add(key);
		return stmt(db, 'INSERT INTO field (id, collection_id, key, label, help, shown, standard, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
			newId(),
			collectionId,
			key,
			field.label,
			field.help,
			field.shown ? 1 : 0,
			field.standard ?? '',
			++sort
		]);
	});
	statements.push(...adopted.map(({ id, standard }) => stmt(db, 'UPDATE field SET standard = ? WHERE id = ?', [standard, id])));
	await db.batch(statements);
	if (fresh.length === 0) return { ok: true };
	await record(db, {
		actor: viewer,
		action: 'field.added',
		collectionId,
		detail: { fields: fresh.map((field) => ({ label: field.label, visitors_see: field.shown })) }
	});
	return { ok: true };
}

const uses = async (db: D1Database, fieldId: string) =>
	(await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM item_field WHERE field_id = ?', [fieldId]))?.n ?? 0;

/** Libraries that collect these records look for a newer date. */
const markChanged = (db: D1Database, fieldId: string, shown: 0 | 1) =>
	stmt(
		db,
		"UPDATE item SET updated_at = ? WHERE status = 'published' AND id IN (SELECT item_id FROM item_field JOIN field ON field.id = field_id WHERE field_id = ? AND shown = ?)",
		[Date.now(), fieldId, shown]
	);

/**
 * Shows or hides a field everywhere in one step: pages, search and the feeds other
 * libraries collect. A second steward's yes also names the version they read, and
 * changes nothing, answering false, if that is no longer how it stands.
 */
async function setShown(db: D1Database, viewer: Viewer, field: FieldRow, shown: 0 | 1, agreed?: { askedBy: string | null; seen: number | null }) {
	const [done] = await db.batch([
		stmt(
			db,
			`UPDATE field SET shown = ?, asked_by = NULL, asked_at = NULL WHERE id = ?${agreed ? ' AND asked_at IS NOT NULL AND revision = ?' : ''} RETURNING id`,
			agreed ? [shown, field.id, agreed.seen] : [shown, field.id]
		),
		markChanged(db, field.id, shown),
		...reindexRecords(db, field.collection_id)
	]);
	if (!done.results.length) return false;
	await record(db, {
		actor: viewer,
		action: shown ? 'field.shown_to_visitors' : 'field.made_private',
		targetType: 'field',
		targetId: field.id,
		collectionId: field.collection_id,
		detail: { label: field.label, items: await uses(db, field.id), ...(agreed?.askedBy ? { asked_by: agreed.askedBy } : {}) }
	});
	return true;
}

/**
 * Saves a field's name, help and who sees it. Hiding a field is instant and
 * takes one steward. Showing one that already holds words shows those words to
 * the public for the first time, so it waits for a second steward, as
 * publishing does. Until then it stays private, and nothing already published
 * is hidden. A new name takes one steward even where visitors see it, so the
 * history keeps the old and the new one.
 */
export async function saveField(
	db: D1Database,
	viewer: Viewer,
	field: FieldRow,
	next: { label: string; help: string; shown: boolean }
): Promise<FieldResult> {
	if (!next.label) return { ok: false, reason: 'A field needs a name.' };
	const others = (await fieldsOf(db, field.collection_id)).filter((other) => other.id !== field.id);
	if (others.some((other) => sameLabel(other.label, next.label))) return { ok: false, reason: 'There is already a field with that name.' };
	if (next.label !== field.label || next.help !== field.help) {
		await run(db, 'UPDATE field SET label = ?, help = ? WHERE id = ?', [next.label, next.help, field.id]);
		const renamed = next.label !== field.label;
		await record(db, {
			actor: viewer,
			action: renamed ? 'field.renamed' : 'field.help_changed',
			targetType: 'field',
			targetId: field.id,
			collectionId: field.collection_id,
			detail: renamed ? { from: field.label, to: next.label, visitors_see: field.shown === 1, items: await uses(db, field.id) } : { label: field.label }
		});
	}
	const named = { ...field, label: next.label };
	if (!next.shown) {
		if (field.shown) await setShown(db, viewer, named, 0);
		else if (field.asked_at) await run(db, 'UPDATE field SET asked_by = NULL, asked_at = NULL WHERE id = ?', [field.id]);
		return { ok: true };
	}
	if (field.shown || field.asked_at) return { ok: true, asked: !field.shown };
	if ((await uses(db, field.id)) === 0 || !(await secondReviewOn(db, field.collection_id))) {
		await setShown(db, viewer, named, 1);
		return { ok: true };
	}
	await run(db, 'UPDATE field SET asked_by = ?, asked_at = ? WHERE id = ?', [viewer.memberId, Date.now(), field.id]);
	await record(db, {
		actor: viewer,
		action: 'field.asked_to_show',
		targetType: 'field',
		targetId: field.id,
		collectionId: field.collection_id,
		detail: { label: next.label, items: await uses(db, field.id) }
	});
	return { ok: true, asked: true };
}

export async function agreeToShow(db: D1Database, viewer: Viewer, field: FieldRow, seen: number | null): Promise<FieldResult> {
	if (!field.asked_at) return { ok: false, reason: 'Nobody is waiting for an answer about this field.' };
	if (field.asked_by === viewer.memberId && (await secondReviewOn(db, field.collection_id))) {
		return { ok: false, reason: 'A second steward needs to agree to this.' };
	}
	const agreed = await setShown(db, viewer, field, 1, { askedBy: field.asked_by, seen });
	return agreed ? { ok: true } : { ok: false, reason: CHANGED_SINCE };
}

export async function moveField(db: D1Database, viewer: Viewer, field: FieldRow, by: -1 | 1) {
	const fields = await fieldsOf(db, field.collection_id);
	const from = fields.findIndex((other) => other.id === field.id);
	const to = from + by;
	if (to < 0 || to >= fields.length) return;
	fields.splice(to, 0, ...fields.splice(from, 1));
	await db.batch(fields.map((other, index) => stmt(db, 'UPDATE field SET sort = ? WHERE id = ?', [index + 1, other.id])));
	await record(db, { actor: viewer, action: 'field.moved', targetType: 'field', targetId: field.id, collectionId: field.collection_id, detail: { label: field.label } });
}

/** Deletes a field and everything written in it. The history keeps its name and how many items used it. */
export async function removeField(db: D1Database, viewer: Viewer, field: FieldRow) {
	const items = await uses(db, field.id);
	await db.batch([
		...(field.shown ? [markChanged(db, field.id, 1)] : []),
		stmt(db, 'DELETE FROM item_field WHERE field_id = ?', [field.id]),
		stmt(db, 'DELETE FROM field WHERE id = ?', [field.id]),
		...(items ? reindexRecords(db, field.collection_id) : [])
	]);
	await record(db, {
		actor: viewer,
		action: 'field.removed',
		targetType: 'field',
		targetId: field.id,
		collectionId: field.collection_id,
		detail: { label: field.label, items }
	});
}

/** For Settings: how much each field is used, and the words a second steward should read before agreeing. */
export async function fieldsForSettings(db: D1Database, viewer: Viewer, collectionId: string) {
	const rows = await all<FieldRow & { uses: number; asker: string | null }>(
		db,
		`SELECT field.*, member.name AS asker, (SELECT COUNT(*) FROM item_field WHERE item_field.field_id = field.id) AS uses
		 FROM field LEFT JOIN member ON member.id = field.asked_by WHERE field.collection_id = ? ORDER BY field.sort, field.label`,
		[collectionId]
	);
	return Promise.all(
		rows.map(async ({ collection_id: _collection, asked_by, ...field }) => ({
			...field,
			askedByMe: asked_by === viewer.memberId,
			waiting: field.asked_at
				? await all<{ id: string; accession: string; title: string; value: string }>(
						db,
						`SELECT item.id, item.accession, item.title, item_field.value FROM item_field JOIN item ON item.id = item_field.item_id
						 WHERE item_field.field_id = ? ORDER BY item.accession LIMIT 300`,
						[field.id]
					)
				: []
		}))
	);
}
