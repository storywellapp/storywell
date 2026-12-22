import { one, run } from './db.ts';
import { record } from './audit.ts';
import type { Viewer } from './access.ts';

/**
 * Exhibits, stories, places and tours go live the way items do: one steward sends, a
 * second approves, and changing something published sends it back.
 */
const TABLES = ['exhibit', 'story', 'place', 'tour'] as const;
export type Reviewed = (typeof TABLES)[number];
/** These also keep the day they were published. */
const dated = (table: Reviewed) => table === 'story' || table === 'exhibit';

export interface ReviewedRow {
	id: string;
	collection_id: string;
	status: string;
	submitted_by: string | null;
}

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
	row: ReviewedRow
): Promise<{ ok: true } | { ok: false; reason: string }> {
	check(table);
	if (row.status !== 'review') return { ok: false, reason: 'This is not waiting for review.' };
	if (row.submitted_by === viewer.memberId) return { ok: false, reason: 'A second steward needs to approve this.' };
	const now = Date.now();
	await run(
		db,
		`UPDATE ${table} SET status = 'published', updated_at = ?${dated(table) ? ', published_at = ?' : ''} WHERE id = ?`,
		dated(table) ? [now, now, row.id] : [now, row.id]
	);
	await record(db, { actor: viewer, action: `${table}.published`, targetType: table, targetId: row.id, collectionId: row.collection_id });
	return { ok: true };
}

/**
 * Called after any change. A published thing with new words goes back for
 * review. Whoever changes something already waiting for review becomes the
 * person who sent it, so they cannot then approve their own change.
 */
export async function reopenFor(db: D1Database, viewer: Viewer, table: Reviewed, row: ReviewedRow): Promise<boolean> {
	check(table);
	if (row.status === 'review') {
		await run(db, `UPDATE ${table} SET submitted_by = ? WHERE id = ?`, [viewer.memberId, row.id]);
		return false;
	}
	if (row.status !== 'published' || !(await secondReviewOn(db, row.collection_id))) return false;
	await run(db, `UPDATE ${table} SET status = 'review', submitted_by = ?, updated_at = ? WHERE id = ?`, [
		viewer.memberId,
		Date.now(),
		row.id
	]);
	return true;
}

export async function unpublishFor(db: D1Database, viewer: Viewer, table: Reviewed, row: ReviewedRow) {
	check(table);
	await run(db, `UPDATE ${table} SET status = 'draft', updated_at = ? WHERE id = ?`, [Date.now(), row.id]);
	await record(db, { actor: viewer, action: `${table}.unpublished`, targetType: table, targetId: row.id, collectionId: row.collection_id });
}
