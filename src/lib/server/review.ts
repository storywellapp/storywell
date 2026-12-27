import { one, run, stmt } from './db.ts';
import { record } from './audit.ts';
import type { Viewer } from './access.ts';

/**
 * Exhibits, stories, gatherings, places, tours, people, findings, translations and the guide to a collection go live the way items do: one
 * steward sends, a second approves, and changing something published sends it back.
 */
const TABLES = ['exhibit', 'story', 'gathering', 'place', 'tour', 'person', 'finding', 'finding_aid', 'translation'] as const;
export type Reviewed = (typeof TABLES)[number];
/** These also keep the day they were published. */
const dated = (table: Reviewed) => table === 'story' || table === 'exhibit' || table === 'gathering';
/** And these keep who approved them. */
const signed = (table: Reviewed) => table === 'finding';

export interface ReviewedRow {
	id: string;
	collection_id: string;
	status: string;
	submitted_by: string | null;
	/** Goes up with every change while it waits. See migrations/0004 and 0005. */
	revision: number;
}

export const CHANGED_SINCE = 'This changed after you opened it. Read it again before you approve it.';

/** Which version the approver had on their page, or null when the form does not say, which never matches. */
export function seenRevision(form: FormData): number | null {
	const seen = form.get('seen');
	return typeof seen === 'string' && /^\d{1,15}$/.test(seen) ? Number(seen) : null;
}

/**
 * Stops a whole batch if any item in it changed between reading it and saving it.
 * json('') is an error in SQLite, and an error in a batch undoes the batch.
 */
export const unchanged = (db: D1Database, items: { id: string; status: string; updated_at: number; submitted_by: string | null; revision: number }[]) =>
	stmt(
		db,
		`SELECT CASE WHEN COUNT(*) = ? THEN 1 ELSE json('') END FROM json_each(?) AS seen
		 JOIN item ON item.id = seen.value ->> 'id' AND item.status = seen.value ->> 'status' AND item.updated_at = seen.value ->> 'updated_at'
			AND item.submitted_by IS seen.value ->> 'submitted_by' AND item.revision = seen.value ->> 'revision'`,
		[items.length, JSON.stringify(items.map(({ id, status, updated_at, submitted_by, revision }) => ({ id, status, updated_at, submitted_by, revision })))]
	);

export async function secondReviewOn(db: D1Database, collectionId: string): Promise<boolean> {
	const row = await one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [collectionId]);
	return row?.second_review === 1;
}

function check(table: Reviewed) {
	if (!TABLES.includes(table)) throw new Error('Unknown table');
}

export async function submitFor(db: D1Database, viewer: Viewer, table: Reviewed, row: ReviewedRow) {
	check(table);
	const status = (await secondReviewOn(db, row.collection_id)) ? 'review' : 'published';
	const now = Date.now();
	await run(
		db,
		`UPDATE ${table} SET status = ?, submitted_by = ?, updated_at = ?${dated(table) ? ', published_at = CASE WHEN ? = \'published\' THEN ? ELSE published_at END' : ''} WHERE id = ?`,
		dated(table) ? [status, viewer.memberId, now, status, now, row.id] : [status, viewer.memberId, now, row.id]
	);
	await record(db, {
		actor: viewer,
		action: `${table}.${status === 'review' ? 'submitted' : 'published'}`,
		targetType: table,
		targetId: row.id,
		collectionId: row.collection_id
	});
	return status;
}

export async function approveFor(
	db: D1Database,
	viewer: Viewer,
	table: Reviewed,
	row: ReviewedRow,
	seen: number | null
): Promise<{ ok: true } | { ok: false; reason: string }> {
	check(table);
	if (row.status !== 'review') return { ok: false, reason: 'This is not waiting for review.' };
	if (row.submitted_by === viewer.memberId) return { ok: false, reason: 'A second steward needs to approve this.' };
	const now = Date.now();
	const approved = await one(
		db,
		`UPDATE ${table} SET status = 'published', updated_at = ?${dated(table) ? ', published_at = ?' : ''}${signed(table) ? ', reviewed_by = ?' : ''}
		 WHERE id = ? AND status = 'review' AND revision = ? RETURNING id`,
		[now, ...(dated(table) ? [now] : []), ...(signed(table) ? [viewer.memberId] : []), row.id, seen]
	);
	if (!approved) return { ok: false, reason: CHANGED_SINCE };
	await record(db, { actor: viewer, action: `${table}.published`, targetType: table, targetId: row.id, collectionId: row.collection_id });
	return { ok: true };
}

/**
 * Called before anything new is written, so changed words are never public before
 * someone has read them. A published thing goes back for review. Whoever changes
 * something already waiting for review becomes the person who sent it, so they
 * cannot then approve their own change. The database looks at the status itself,
 * because a second steward may have approved it since this request read it.
 */
async function reopen(db: D1Database, table: Reviewed | 'item', id: string, memberId: string | null): Promise<boolean> {
	const [, moved] = await db.batch<{ id: string }>([
		stmt(db, `UPDATE ${table} SET submitted_by = ? WHERE id = ? AND status = 'review'`, [memberId, id]),
		stmt(
			db,
			`UPDATE ${table} SET status = 'review', submitted_by = ?, updated_at = ?
			 WHERE id = ? AND status = 'published' AND (SELECT second_review FROM collection WHERE id = ${table}.collection_id) = 1 RETURNING id`,
			[memberId, Date.now(), id]
		)
	]);
	return moved.results.length > 0;
}

export async function reopenFor(db: D1Database, viewer: Viewer, table: Reviewed, row: Pick<ReviewedRow, 'id'>): Promise<boolean> {
	check(table);
	return reopen(db, table, row.id, viewer.memberId);
}

export const reopenItem = (db: D1Database, item: { id: string }, memberId: string | null) => reopen(db, 'item', item.id, memberId);

export async function unpublishFor(db: D1Database, viewer: Viewer, table: Reviewed, row: ReviewedRow) {
	check(table);
	await run(db, `UPDATE ${table} SET status = 'draft', updated_at = ? WHERE id = ?`, [Date.now(), row.id]);
	await record(db, { actor: viewer, action: `${table}.unpublished`, targetType: table, targetId: row.id, collectionId: row.collection_id });
}
