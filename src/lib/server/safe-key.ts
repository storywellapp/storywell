import type { Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, run, sha256Hex, stmt } from './db.ts';

/**
 * The safe key: a code on paper that belongs to the organization and to no
 * person, for the day when everyone who could sign in has gone. Whoever uses it
 * makes an account, and becomes a steward three days later. Until then every
 * steward sees a notice on the Desk and can stop it, so a stolen sheet of paper
 * opens nothing while somebody is still looking after the archive.
 */
export const WAIT_DAYS = 3;
const DAY = 24 * 60 * 60 * 1000;
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';

/**
 * A key speaks for whoever made it. When that person stops being a steward, the
 * key stops too, so that nobody keeps a way back in, and Safekeeping asks for a
 * new one. The same goes for the part that hands over the installation.
 */
const WORKS = `safe_key.ended_at IS NULL AND EXISTS (SELECT 1 FROM collection_role
	WHERE collection_role.collection_id = safe_key.collection_id AND collection_role.member_id = safe_key.created_by AND collection_role.role = 'steward')`;
const WHOLE = 'safe_key.whole = 1 AND EXISTS (SELECT 1 FROM member WHERE member.id = safe_key.created_by AND member.is_owner = 1)';

export interface SafeKey {
	id: string;
	whole: number;
	kept_where: string;
	created_at: number;
	made_by: string | null;
}

export const safeKeyOf = (db: D1Database, collectionId: string) =>
	one<SafeKey>(
		db,
		`SELECT safe_key.id, (${WHOLE}) AS whole, safe_key.kept_where, safe_key.created_at, (SELECT name FROM member WHERE member.id = safe_key.created_by) AS made_by
		 FROM safe_key WHERE safe_key.collection_id = ? AND ${WORKS} ORDER BY safe_key.created_at DESC LIMIT 1`,
		[collectionId]
	);

const tidy = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Makes a key and ends the one before it. The code is shown once and is not kept. */
export async function makeSafeKey(db: D1Database, viewer: Viewer, collectionId: string, options: { whole: boolean; keptWhere: string }): Promise<string> {
	const letters = [...crypto.getRandomValues(new Uint8Array(20))].map((byte) => LETTERS[byte % LETTERS.length]).join('');
	const code = `SAFE-${letters.match(/.{5}/g)!.join('-')}`;
	const now = Date.now();
	await db.batch([
		stmt(db, 'UPDATE safe_key SET ended_at = ? WHERE collection_id = ? AND ended_at IS NULL', [now, collectionId]),
		stmt(db, 'INSERT INTO safe_key (id, code_hash, collection_id, whole, kept_where, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
			newId(),
			await sha256Hex(tidy(code)),
			collectionId,
			options.whole && viewer.isOwner ? 1 : 0,
			options.keptWhere,
			viewer.memberId,
			now
		])
	]);
	await record(db, { actor: viewer, action: 'safe_key.made', collectionId, detail: { whole: options.whole && viewer.isOwner } });
	return code;
}

/** The key a code belongs to, or null. */
export async function findSafeKey(db: D1Database, code: string) {
	if (!/^SAFE/.test(tidy(code))) return null;
	return one<{ id: string; collection_id: string; title: string; whole: number }>(
		db,
		`SELECT safe_key.id, safe_key.collection_id, collection.title, (${WHOLE}) AS whole FROM safe_key JOIN collection ON collection.id = safe_key.collection_id
		 WHERE safe_key.code_hash = ? AND ${WORKS}`,
		[await sha256Hex(tidy(code))]
	);
}

/** Starts the wait. Run together with whatever makes the person's account. */
export const askWithKey = (db: D1Database, keyId: string, memberId: string) =>
	stmt(
		db,
		`INSERT INTO safe_key_use (id, key_id, member_id, asked_at, opens_at) SELECT ?, safe_key.id, ?, ?, ? FROM safe_key WHERE safe_key.id = ? AND ${WORKS}
			AND NOT EXISTS (SELECT 1 FROM safe_key_use WHERE key_id = safe_key.id AND member_id = ? AND done_at IS NULL AND stopped_at IS NULL)`,
		[newId(), memberId, Date.now(), Date.now() + WAIT_DAYS * DAY, keyId, memberId]
	);

export interface KeyUse {
	id: string;
	name: string;
	member_id: string;
	collection_id: string;
	title: string;
	asked_at: number;
	opens_at: number;
	whole: number;
}

const USES = `SELECT safe_key_use.id, member.name, safe_key_use.member_id, safe_key.collection_id, collection.title, safe_key_use.asked_at, safe_key_use.opens_at, (${WHOLE}) AS whole
	FROM safe_key_use JOIN safe_key ON safe_key.id = safe_key_use.key_id JOIN member ON member.id = safe_key_use.member_id
	JOIN collection ON collection.id = safe_key.collection_id
	WHERE safe_key_use.done_at IS NULL AND safe_key_use.stopped_at IS NULL AND ${WORKS}`;

/** Somebody is waiting to be let in. Stewards of the collection hear of it, and the owner if the installation goes with it. */
export const waitingFor = (db: D1Database, viewer: Viewer) =>
	all<KeyUse>(
		db,
		`${USES} AND (safe_key.collection_id IN (SELECT value FROM json_each(?)) OR (? = 1 AND ${WHOLE})) ORDER BY safe_key_use.opens_at`,
		[JSON.stringify(viewer.steward), viewer.isOwner ? 1 : 0]
	);

/** What one person is waiting for themselves. */
export const waitingAs = (db: D1Database, memberId: string) => all<KeyUse>(db, `${USES} AND safe_key_use.member_id = ?`, [memberId]);

/** Says no. The code is out, so the key ends with it. */
export async function stopKey(db: D1Database, viewer: Viewer, useId: string): Promise<boolean> {
	const use = (await waitingFor(db, viewer)).find((one) => one.id === useId);
	if (!use) return false;
	const now = Date.now();
	await db.batch([
		stmt(db, 'UPDATE safe_key SET ended_at = ? WHERE id = (SELECT key_id FROM safe_key_use WHERE id = ?)', [now, useId]),
		stmt(db, 'UPDATE safe_key_use SET stopped_at = ?, stopped_by = ? WHERE id = ? AND done_at IS NULL', [now, viewer.memberId, useId])
	]);
	await record(db, { actor: viewer, action: 'safe_key.stopped', targetType: 'member', targetId: use.member_id, collectionId: use.collection_id });
	return true;
}

/** A steward who knows the person need not make them wait. */
export async function letInNow(db: D1Database, viewer: Viewer, useId: string): Promise<boolean> {
	const use = (await waitingFor(db, viewer)).find((one) => one.id === useId && viewer.steward.includes(one.collection_id));
	if (!use || (use.whole && !viewer.isOwner)) return false;
	await run(db, 'UPDATE safe_key_use SET opens_at = ? WHERE id = ?', [Date.now(), useId]);
	await settleKeys(db);
	return true;
}

/** Lets in everyone whose wait is over. */
export async function settleKeys(db: D1Database): Promise<number> {
	const now = Date.now();
	const due = await all<KeyUse>(db, `${USES} AND safe_key_use.opens_at <= ?`, [now]);
	for (const use of due) {
		const open = 'EXISTS (SELECT 1 FROM safe_key_use WHERE id = ? AND done_at IS NULL AND stopped_at IS NULL)';
		await db.batch([
			stmt(
				db,
				`INSERT INTO collection_role (collection_id, member_id, role, added_at) SELECT ?, ?, 'steward', ? WHERE ${open}
				 ON CONFLICT(collection_id, member_id) DO UPDATE SET role = 'steward'`,
				[use.collection_id, use.member_id, now, use.id]
			),
			// There is always exactly one owner, so both changes are one statement.
			stmt(db, `UPDATE member SET is_owner = (id = ?) WHERE ? = 1 AND (is_owner = 1 OR id = ?) AND ${open}`, [use.member_id, use.whole ? 1 : 0, use.member_id, use.id]),
			stmt(db, 'UPDATE safe_key SET ended_at = ? WHERE id = (SELECT key_id FROM safe_key_use WHERE id = ?)', [now, use.id]),
			stmt(db, 'UPDATE safe_key_use SET done_at = ? WHERE id = ? AND done_at IS NULL', [now, use.id])
		]);
		await record(db, { actor: { memberId: use.member_id, name: use.name }, action: 'safe_key.opened', targetType: 'member', targetId: use.member_id, collectionId: use.collection_id, detail: { whole: Boolean(use.whole) } });
	}
	return due.length;
}
