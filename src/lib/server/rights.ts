import { error } from '@sveltejs/kit';
import { isSteward, type Viewer } from './access.ts';
import { record, recordMany } from './audit.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { hasProof, isSha256 } from './files.ts';
import type { ItemRow } from './items.ts';
import { reopenItem } from './review.ts';
import { permissionOpen, type Basis, type PermissionState } from '../shared/basis.ts';

/**
 * Two kinds of permission. One is what an owner told this archive: `permission`.
 * The other is what this archive told somebody who asked to use something:
 * `permit`. Neither is ever shown to visitors, apart from the person who asked.
 */

const DAY = 86400000;
/** How long before a permission ends the stewards start hearing about it. */
export const ENDS_SOON = 60 * DAY;
/** How long an owner may take to answer before the stewards are reminded. */
const NO_ANSWER = 30 * DAY;

export interface PermissionRow {
	id: string;
	collection_id: string;
	owner: string;
	contact: string;
	covers: string;
	state: PermissionState;
	asked_on: string;
	answered_on: string;
	ends_at: number | null;
	credit_line: string;
	notes: string;
	letter_sha256: string | null;
	letter_name: string;
	created_at: number;
	updated_at: number;
}
export type ListedPermission = PermissionRow & { items: number };

export const listPermissions = (db: D1Database, collectionId: string) =>
	all<ListedPermission>(
		db,
		`SELECT permission.*, (SELECT COUNT(*) FROM item WHERE item.permission_id = permission.id AND item.status != 'withdrawn') AS items
		 FROM permission WHERE collection_id = ? ORDER BY owner COLLATE NOCASE LIMIT 2000`,
		[collectionId]
	);

export async function loadPermission(db: D1Database, viewer: Viewer, id: string): Promise<PermissionRow> {
	const row = await one<PermissionRow>(db, 'SELECT * FROM permission WHERE id = ?', [id]);
	if (!row || !isSteward(viewer, row.collection_id)) error(404, 'We could not find that.');
	return row;
}

export const itemsUnder = (db: D1Database, permissionId: string) =>
	all<Pick<ItemRow, 'id' | 'accession' | 'title' | 'status' | 'basis' | 'open_until' | 'file_access'> & { thumb: string | null }>(
		db,
		`SELECT id, accession, title, status, basis, open_until, file_access, thumb_file_id AS thumb FROM item WHERE permission_id = ? ORDER BY accession LIMIT 2000`,
		[permissionId]
	);

export type PermissionInput = Pick<PermissionRow, 'owner' | 'contact' | 'covers' | 'state' | 'asked_on' | 'answered_on' | 'ends_at' | 'credit_line' | 'notes'>;

export async function createPermission(db: D1Database, viewer: Viewer, collectionId: string, input: Pick<PermissionInput, 'owner'> & Partial<PermissionInput>): Promise<string> {
	const id = newId();
	const now = Date.now();
	const { owner, contact = '', covers = '', state = 'asked', asked_on = '', answered_on = '', ends_at = null, credit_line = '', notes = '' } = input;
	await run(
		db,
		`INSERT INTO permission (id, collection_id, owner, contact, covers, state, asked_on, answered_on, ends_at, credit_line, notes, created_by, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		[id, collectionId, owner, contact, covers, state, asked_on, answered_on, ends_at, credit_line, notes, viewer.memberId, now, now]
	);
	await record(db, { actor: viewer, action: 'permission.added', targetType: 'permission', targetId: id, collectionId, detail: { state } });
	return id;
}

/**
 * Saves what an owner said. The database opens or closes the files of every item
 * it covers in the same moment, and each of those items gets a line in its history.
 */
export async function savePermission(db: D1Database, viewer: Viewer, before: PermissionRow, input: PermissionInput) {
	const now = Date.now();
	const [was, is] = [permissionOpen(before, now), permissionOpen(input, now)];
	const write = stmt(
		db,
		`UPDATE permission SET owner = ?, contact = ?, covers = ?, state = ?, asked_on = ?, answered_on = ?, ends_at = ?, credit_line = ?, notes = ?, updated_at = ? WHERE id = ?`,
		[input.owner, input.contact, input.covers, input.state, input.asked_on, input.answered_on, input.ends_at, input.credit_line, input.notes, now, before.id]
	);
	const covered = was === is ? [] : (await itemsUnder(db, before.id)).filter((item) => item.basis === 'permission');
	await recordMany(
		db,
		[
			{ actor: viewer, action: 'permission.saved', targetType: 'permission', targetId: before.id, collectionId: before.collection_id, detail: { state: input.state, ends_at: input.ends_at } },
			...covered.map((item) => ({
				actor: viewer,
				action: is ? 'item.permission_given' : 'item.permission_ended',
				targetType: 'item',
				targetId: item.id,
				collectionId: before.collection_id,
				detail: { accession: item.accession, permission: before.id }
			}))
		],
		[
			write,
			// Search by meaning reads files that have just opened.
			...(is && !was
				? [stmt(db, `INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["file", "cue", "picture"]') WHERE item.status = 'published' AND item.basis = 'permission' AND item.permission_id = ?`, [before.id])]
				: [])
		]
	);
	return { opened: is && !was ? covered.length : 0, closed: was && !is ? covered.length : 0 };
}

export async function attachLetter(db: D1Database, viewer: Viewer, permission: PermissionRow, sha256: string, name: string) {
	if (!isSha256(sha256) || !(await hasProof(db, sha256, `member:${viewer.memberId}`))) error(400, 'That file has not arrived yet.');
	await run(db, 'UPDATE permission SET letter_sha256 = ?, letter_name = ?, updated_at = ? WHERE id = ?', [sha256, name, Date.now(), permission.id]);
	await record(db, { actor: viewer, action: 'permission.letter_added', targetType: 'permission', targetId: permission.id, collectionId: permission.collection_id, detail: { sha256 } });
}

/** Puts items under a permission, by the numbers somebody typed. Items of other collections are not found. */
export async function coverItems(db: D1Database, viewer: Viewer, permission: PermissionRow, numbers: string[]) {
	const wanted = [...new Set(numbers.map((number) => number.trim().toUpperCase()).filter(Boolean))].slice(0, 500);
	const found = await all<Pick<ItemRow, 'id' | 'accession' | 'status' | 'open_until' | 'basis'>>(
		db,
		`SELECT id, accession, status, open_until, basis FROM item WHERE collection_id = ?1 AND status != 'withdrawn'
			AND (upper(accession) IN (SELECT value FROM json_each(?2)) OR (local_id != '' AND upper(local_id) IN (SELECT value FROM json_each(?2))))`,
		[permission.collection_id, JSON.stringify(wanted)]
	);
	// An item that waited for another owner's answer would open with this one's, so a second person looks first.
	let reviewed = 0;
	for (const item of found) if (opensFiles(item, { basis: 'permission', permission }) && (await reopenItem(db, item, viewer.memberId))) reviewed++;
	if (found.length)
		await recordMany(
			db,
			found.map((item) => ({ actor: viewer, action: 'item.permission_linked', targetType: 'item', targetId: item.id, collectionId: permission.collection_id, detail: { accession: item.accession, permission: permission.id } })),
			[
				stmt(
					db,
					`UPDATE item SET permission_id = ?1, basis = 'permission', credit_line = CASE WHEN credit_line = '' THEN ?2 ELSE credit_line END, updated_at = ?3
					 WHERE id IN (SELECT value FROM json_each(?4))`,
					[permission.id, permission.credit_line, Date.now(), JSON.stringify(found.map((item) => item.id))]
				)
			]
		);
	return { covered: found.length, missing: wanted.length - found.length, reviewed };
}

/**
 * Whether a new reason would open files that are closed to visitors now. Showing
 * more to more people takes a second person, whatever the way there.
 */
export const opensFiles = (item: Pick<ItemRow, 'open_until'>, next: { basis: Basis; permission: Pick<PermissionRow, 'state' | 'ends_at'> | null }, now = Date.now()) =>
	item.open_until !== null && item.open_until <= now && (next.basis !== 'permission' || (next.permission !== null && permissionOpen(next.permission, now)));

// ---------------------------------------------------------------------------
// What needs somebody

export interface Gap {
	id: string;
	accession: string;
	title: string;
	thumb: string | null;
	rights: string;
	source_url: string;
}

/** Published things nobody has given a reason for, those with a source elsewhere first. */
export const withoutReason = (db: D1Database, collectionId: string, limit = 200) =>
	all<Gap>(
		db,
		`SELECT id, accession, title, thumb_file_id AS thumb, rights, source_url FROM item
		 WHERE collection_id = ? AND status = 'published' AND basis = '' ORDER BY source_url = '', rights NOT LIKE 'InC%', accession LIMIT ?`,
		[collectionId, limit]
	);

export async function rightsWaiting(db: D1Database, collectionId: string) {
	const now = Date.now();
	const [reasons, permissions, looked] = await Promise.all([
		one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM item WHERE collection_id = ? AND status = 'published' AND basis = ''", [collectionId]),
		listPermissions(db, collectionId),
		one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM item WHERE collection_id = ? AND status = 'published' AND basis = 'permission' AND permission_id IS NULL", [collectionId])
	]);
	return {
		withoutReason: reasons?.n ?? 0,
		withoutLetter: looked?.n ?? 0,
		ending: permissions.filter((row) => row.items > 0 && row.state === 'given' && row.ends_at !== null && row.ends_at < now + ENDS_SOON),
		unanswered: permissions.filter((row) => row.state === 'asked' && row.asked_on !== '' && Date.parse(row.asked_on) < now - NO_ANSWER)
	};
}

/** One press for many items. None of these reasons shows visitors anything new or opens a file. */
export async function giveReason(db: D1Database, viewer: Viewer, collectionId: string, basis: 'ours' | 'free' | 'elsewhere', ids: string[]) {
	const items = await all<{ id: string; accession: string }>(
		db,
		"SELECT id, accession FROM item WHERE collection_id = ? AND basis = '' AND status != 'withdrawn' AND id IN (SELECT value FROM json_each(?))",
		[collectionId, JSON.stringify(ids.slice(0, 500))]
	);
	if (!items.length) return 0;
	await recordMany(
		db,
		items.map((item) => ({ actor: viewer, action: 'item.reason_given', targetType: 'item', targetId: item.id, collectionId, detail: { accession: item.accession, basis } })),
		[stmt(db, 'UPDATE item SET basis = ? WHERE id IN (SELECT value FROM json_each(?))', [basis, JSON.stringify(items.map((item) => item.id))])]
	);
	return items.length;
}

// ---------------------------------------------------------------------------
// What this archive has answered

export interface PermitRow {
	id: string;
	collection_id: string;
	item_id: string | null;
	request_id: string | null;
	answer: 'yes' | 'no';
	who: string;
	purpose: string;
	words: string;
	credit_line: string;
	original: number;
	ends_at: number | null;
	taken_back_at: number | null;
	given_at: number;
}

export const listPermits = (db: D1Database, collectionId: string) =>
	all<PermitRow & { accession: string | null; title: string | null; giver: string | null }>(
		db,
		`SELECT permit.*, item.accession, item.title, member.name AS giver FROM permit LEFT JOIN item ON item.id = permit.item_id
		 LEFT JOIN member ON member.id = permit.given_by WHERE permit.collection_id = ? ORDER BY permit.given_at DESC LIMIT 2000`,
		[collectionId]
	);

/** A yes that still stands. */
export const permitStands = (permit: Pick<PermitRow, 'answer' | 'ends_at' | 'taken_back_at'>, now = Date.now()) =>
	permit.answer === 'yes' && permit.taken_back_at === null && (permit.ends_at === null || permit.ends_at > now);

export async function takeBack(db: D1Database, viewer: Viewer, id: string) {
	const permit = await one<PermitRow>(db, 'SELECT * FROM permit WHERE id = ?', [id]);
	if (!permit || !isSteward(viewer, permit.collection_id)) error(404, 'We could not find that.');
	await run(db, 'UPDATE permit SET taken_back_at = ? WHERE id = ? AND taken_back_at IS NULL', [Date.now(), id]);
	await record(db, { actor: viewer, action: 'permit.taken_back', targetType: 'permit', targetId: id, collectionId: permit.collection_id });
}

// ---------------------------------------------------------------------------
// Where things from here have been used

export interface UsedIn {
	id: string;
	item_id: string;
	title: string;
	by_whom: string;
	year: string;
	url: string;
	status: 'review' | 'published';
	created_by: string | null;
}

export const usesOf = (db: D1Database, itemId: string, everything: boolean) =>
	all<UsedIn>(db, `SELECT id, item_id, title, by_whom, year, url, status, created_by FROM used_in WHERE item_id = ? ${everything ? '' : "AND status = 'published'"} ORDER BY year DESC, title`, [itemId]);

export const listUses = (db: D1Database, collectionId: string) =>
	all<UsedIn & { accession: string; item_title: string }>(
		db,
		`SELECT used_in.*, item.accession, item.title AS item_title FROM used_in JOIN item ON item.id = used_in.item_id
		 WHERE used_in.collection_id = ? ORDER BY used_in.created_at DESC LIMIT 2000`,
		[collectionId]
	);

export async function addUse(db: D1Database, viewer: Viewer, item: Pick<ItemRow, 'id' | 'collection_id' | 'accession'>, input: Pick<UsedIn, 'title' | 'by_whom' | 'year' | 'url'>) {
	const second = await one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id]);
	const status = second?.second_review === 1 ? 'review' : 'published';
	await run(db, 'INSERT INTO used_in (id, collection_id, item_id, title, by_whom, year, url, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
		newId(),
		item.collection_id,
		item.id,
		input.title,
		input.by_whom,
		input.year,
		input.url,
		status,
		viewer.memberId,
		Date.now()
	]);
	await record(db, { actor: viewer, action: 'item.use_added', targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail: { accession: item.accession, status } });
	return status;
}
