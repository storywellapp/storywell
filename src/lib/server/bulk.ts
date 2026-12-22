import { clampFileAccess, type Access, type FileAccess, type Viewer } from './access.ts';
import { recordMany, type EventInput } from './audit.ts';
import { all, one, stmt } from './db.ts';
import { reindexItems } from './imports.ts';
import type { ChecklistAnswers, ItemRow } from './items.ts';
import { CHANGED_SINCE } from './review.ts';

/**
 * One decision about many items. Each item still goes through the same rules as
 * on its own page, gets its own line in the history, and is left alone with a
 * reason if a rule stops it. Interviews are never published this way.
 */

export const MOST_TOGETHER = 100;

export interface Skipped {
	id: string;
	accession: string;
	title: string;
	why: string;
}
export interface BulkResult {
	done: number;
	movedToReview: number;
	skipped: Skipped[];
}

type Loaded = ItemRow & { review_status: string | null; narrator_terms: string | null; deposit_terms: string | null };

export const isInterview = (item: { kind: string; review_status?: string | null }) => item.kind === 'oral-history' || Boolean(item.review_status);

/** What a depositor agreed to is a limit, not a suggestion. */
export function depositLimit(terms: Record<string, boolean>, record: Access, file: FileAccess): string | null {
	if (!terms.show_public && (record === 'public' || file === 'public')) return 'The person who gave this did not agree to show it publicly.';
	if (!terms.allow_download && file === 'public') return 'The person who gave this did not agree to let people download it.';
	return null;
}

const load = (db: D1Database, collectionId: string, ids: string[]) =>
	all<Loaded>(
		db,
		`SELECT item.*, interview.review_status, interview.terms AS narrator_terms, deposit.terms AS deposit_terms
		 FROM item LEFT JOIN interview ON interview.item_id = item.id LEFT JOIN deposit ON deposit.id = item.deposit_id
		 WHERE item.collection_id = ? AND item.id IN (SELECT value FROM json_each(?)) ORDER BY item.accession`,
		[collectionId, JSON.stringify(ids.slice(0, MOST_TOGETHER))]
	);

const needsSecond = async (db: D1Database, collectionId: string) =>
	(await one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [collectionId]))?.second_review === 1;

/**
 * Stops the whole group if any item changed between reading it and saving it.
 * json('') is an error in SQLite, and an error in a batch undoes the batch.
 */
const unchanged = (db: D1Database, items: Loaded[]) =>
	stmt(
		db,
		`SELECT CASE WHEN COUNT(*) = ? THEN 1 ELSE json('') END FROM json_each(?) AS seen
		 JOIN item ON item.id = seen.value ->> 'id' AND item.status = seen.value ->> 'status' AND item.updated_at = seen.value ->> 'updated_at'
			AND item.submitted_by IS seen.value ->> 'submitted_by' AND item.revision = seen.value ->> 'revision'`,
		[items.length, JSON.stringify(items.map(({ id, status, updated_at, submitted_by, revision }) => ({ id, status, updated_at, submitted_by, revision })))]
	);

function sort(items: Loaded[], reason: (item: Loaded) => string | null) {
	const go: Loaded[] = [];
	const skipped: Skipped[] = [];
	for (const item of items) {
		const why = reason(item);
		if (why) skipped.push({ id: item.id, accession: item.accession, title: item.title, why });
		else go.push(item);
	}
	return { go, skipped };
}

async function save(db: D1Database, viewer: Viewer, items: Loaded[], events: (item: Loaded) => Pick<EventInput, 'action' | 'detail'>, changes: D1PreparedStatement[]) {
	if (items.length === 0) return;
	await recordMany(
		db,
		items.map((item) => ({ actor: viewer, targetType: 'item', targetId: item.id, collectionId: item.collection_id, ...events(item) })),
		[unchanged(db, items), ...changes]
	);
}

const idsOf = (items: Loaded[]) => JSON.stringify(items.map((item) => item.id));
const IN = 'id IN (SELECT value FROM json_each(?))';
const INTERVIEW = 'Interviews are sent and approved one at a time, because the narrator has a say.';

/** Sends drafts for review, or publishes them if this collection needs no second person. */
export async function submitMany(db: D1Database, viewer: Viewer, collectionId: string, ids: string[], answers: ChecklistAnswers): Promise<BulkResult> {
	const second = await needsSecond(db, collectionId);
	const { go, skipped } = sort(await load(db, collectionId, ids), (item) =>
		item.status !== 'draft' ? 'This is not a draft.' : isInterview(item) ? INTERVIEW : null
	);
	const now = Date.now();
	const status = second ? 'review' : 'published';
	await save(
		db,
		viewer,
		go,
		(item) => ({ action: second ? 'item.submitted' : 'item.published', detail: { accession: item.accession, checklist: answers, together: go.length } }),
		[
			stmt(
				db,
				`UPDATE item SET status = ?, checklist = ?, submitted_by = ?, updated_at = ?, published_at = CASE WHEN ? = 'published' THEN ? ELSE published_at END WHERE ${IN}`,
				[status, JSON.stringify(answers), viewer.memberId, now, status, now, idsOf(go)]
			)
		]
	);
	return { done: go.length, movedToReview: 0, skipped };
}

/**
 * Publishing takes two people, for a group as for one item. `seen` holds the
 * revision of each item as the page listed it, and an item that moved on is left.
 */
export async function approveMany(db: D1Database, viewer: Viewer, collectionId: string, ids: string[], seen: Record<string, unknown>): Promise<BulkResult> {
	const second = await needsSecond(db, collectionId);
	const { go, skipped } = sort(await load(db, collectionId, ids), (item) => {
		if (item.status !== 'review') return 'This is not waiting for review.';
		if (isInterview(item)) return INTERVIEW;
		if (second && item.submitted_by === viewer.memberId) return 'You sent or changed this one, so another steward needs to approve it.';
		return seen[item.id] === item.revision ? null : CHANGED_SINCE;
	});
	const now = Date.now();
	await save(
		db,
		viewer,
		go,
		(item) => ({ action: 'item.published', detail: { accession: item.accession, submitted_by: item.submitted_by, together: go.length } }),
		[stmt(db, `UPDATE item SET status = 'published', reviewed_by = ?, published_at = ?, updated_at = ? WHERE ${IN}`, [viewer.memberId, now, now, idsOf(go)])]
	);
	return { done: go.length, movedToReview: 0, skipped };
}

export async function returnMany(db: D1Database, viewer: Viewer, collectionId: string, ids: string[], note: string): Promise<BulkResult> {
	const { go, skipped } = sort(await load(db, collectionId, ids), (item) => (item.status === 'review' ? null : 'This is not waiting for review.'));
	await save(db, viewer, go, (item) => ({ action: 'item.returned', detail: { accession: item.accession, note, together: go.length } }), [
		stmt(db, `UPDATE item SET status = 'draft', updated_at = ? WHERE ${IN}`, [Date.now(), idsOf(go)])
	]);
	return { done: go.length, movedToReview: 0, skipped };
}

/** The series is something visitors read, so a published item goes back for review, as it does for any new words. */
export async function setSeries(db: D1Database, viewer: Viewer, collectionId: string, ids: string[], series: string): Promise<BulkResult> {
	const second = await needsSecond(db, collectionId);
	const { go, skipped } = sort(await load(db, collectionId, ids), (item) =>
		item.status === 'withdrawn' ? 'This was withdrawn.' : item.series === series ? 'It is already in this series.' : null
	);
	const back = second ? go.filter((item) => item.status === 'published') : [];
	await save(db, viewer, go, (item) => ({ action: 'item.edited', detail: { accession: item.accession, changed: ['series'], together: go.length } }), [
		stmt(
			db,
			`UPDATE item SET series = ?1, updated_at = ?2,
				submitted_by = CASE WHEN status = 'review' OR (status = 'published' AND ?3 = 1) THEN ?4 ELSE submitted_by END,
				status = CASE WHEN status = 'published' AND ?3 = 1 THEN 'review' ELSE status END
			 WHERE id IN (SELECT value FROM json_each(?5))`,
			[series, Date.now(), second ? 1 : 0, viewer.memberId, idsOf(go)]
		),
		...reindexItems(db, go.map((item) => item.id))
	]);
	return { done: go.length, movedToReview: back.length, skipped };
}

const ORDER: Record<string, number> = { public: 0, circle: 1, stewards: 2, none: 3 };

/** Showing more to more people goes back through review. Showing less never waits. A seal on an item stays as it is. */
export async function setAccess(
	db: D1Database,
	viewer: Viewer,
	collectionId: string,
	ids: string[],
	wanted: { record: Access; file: FileAccess; recordCircles: string[]; fileCircles: string[] }
): Promise<BulkResult | { problem: string }> {
	const file = clampFileAccess(wanted.record, wanted.file);
	const [second, circles, before, items] = await Promise.all([
		needsSecond(db, collectionId),
		all<{ id: string }>(db, 'SELECT id FROM circle WHERE collection_id = ?', [collectionId]),
		all<{ item_id: string; circle_id: string; scope: string }>(db, 'SELECT item_id, circle_id, scope FROM item_circle WHERE item_id IN (SELECT value FROM json_each(?))', [
			JSON.stringify(ids.slice(0, MOST_TOGETHER))
		]),
		load(db, collectionId, ids)
	]);
	const known = new Set(circles.map((circle) => circle.id));
	const recordCircles = wanted.record === 'circle' ? wanted.recordCircles.filter((id) => known.has(id)) : [];
	const fileCircles = file === 'circle' ? wanted.fileCircles.filter((id) => known.has(id)) : [];
	if (wanted.record === 'circle' && recordCircles.length === 0) return { problem: 'Choose at least one circle.' };
	if (file === 'circle' && fileCircles.length === 0) return { problem: 'Choose at least one circle for the files.' };

	const { go, skipped } = sort(items, (item) => {
		if (item.status === 'withdrawn') return 'This was withdrawn.';
		if (item.deposit_id) {
			const limit = depositLimit(JSON.parse(item.deposit_terms ?? '{}'), wanted.record, file);
			if (limit) return limit;
		}
		const narrator = JSON.parse(item.narrator_terms || '{}') as { listen?: string };
		if (narrator.listen === 'stewards' && (file === 'public' || file === 'circle')) return 'The narrator asked that only stewards can listen to this interview.';
		return null;
	});
	const had = new Set(before.map((row) => `${row.item_id} ${row.scope} ${row.circle_id}`));
	const isWider = (item: Loaded) =>
		ORDER[wanted.record] < ORDER[item.record_access] ||
		ORDER[file] < ORDER[item.file_access] ||
		recordCircles.some((id) => !had.has(`${item.id} record ${id}`)) ||
		fileCircles.some((id) => !had.has(`${item.id} file ${id}`));
	const back = new Set(second ? go.filter((item) => item.status === 'published' && isWider(item)).map((item) => item.id) : []);
	const list = idsOf(go);
	await save(
		db,
		viewer,
		go,
		(item) => ({
			action: 'item.access_changed',
			detail: { accession: item.accession, record_access: wanted.record, file_access: file, sealed_until: item.sealed_until, widened: isWider(item), together: go.length }
		}),
		[
			stmt(db, 'DELETE FROM item_circle WHERE item_id IN (SELECT value FROM json_each(?))', [list]),
			stmt(
				db,
				`UPDATE item SET record_access = ?1, file_access = ?2, updated_at = ?3,
					submitted_by = CASE WHEN status = 'review' OR id IN (SELECT value FROM json_each(?5)) THEN ?4 ELSE submitted_by END,
					status = CASE WHEN id IN (SELECT value FROM json_each(?5)) THEN 'review' ELSE status END
				 WHERE id IN (SELECT value FROM json_each(?6))`,
				[wanted.record, file, Date.now(), viewer.memberId, JSON.stringify([...back]), list]
			),
			...([['record', recordCircles], ['file', fileCircles]] as const).map(([scope, chosen]) =>
				stmt(
					db,
					'INSERT INTO item_circle (item_id, circle_id, scope) SELECT item.value, circle.value, ? FROM json_each(?) AS item, json_each(?) AS circle',
					[scope, list, JSON.stringify(chosen)]
				)
			)
		]
	);
	return { done: go.length, movedToReview: back.size, skipped };
}
