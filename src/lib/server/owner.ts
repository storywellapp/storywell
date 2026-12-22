import type { Viewer } from './access.ts';
import { all, one, stmt } from './db.ts';

/**
 * There is always exactly one owner. Ownership moves in one statement, so
 * nobody ever sees two owners or none, and it changes no role or circle.
 */

/**
 * Who the owner may choose: a steward of any collection, or anyone on the team
 * of a collection the owner looks after. Other people are left out, so the
 * owner does not learn who is in circles they cannot see. Takes the owner's id.
 */
const ELIGIBLE = `member.disabled_at IS NULL AND member.is_owner = 0
	AND EXISTS (SELECT 1 FROM passkey WHERE passkey.member_id = member.id)
	AND EXISTS (SELECT 1 FROM collection_role AS theirs WHERE theirs.member_id = member.id
		AND (theirs.role = 'steward' OR theirs.collection_id IN
			(SELECT collection_id FROM collection_role WHERE member_id = ? AND role = 'steward')))`;

/** Unused invitations somebody made as the owner, for collections they are not a steward of. Takes their id twice. */
const MADE_AS_OWNER = `invite.used_at IS NULL AND invite.kind = 'join' AND invite.created_by = ?
	AND (invite.collection_id IS NULL OR invite.collection_id NOT IN
		(SELECT collection_id FROM collection_role WHERE member_id = ? AND role = 'steward'))`;

export interface Candidate {
	id: string;
	name: string;
	joined: number;
	role: string;
	/** The collection's title. Empty when it is not listed and the owner has no part in it. */
	place: string | null;
}

/** What the owner needs to see before handing over. */
export async function handover(db: D1Database, ownerId: string) {
	const [rows, stewardOf, invites] = await Promise.all([
		all<Candidate>(
			db,
			`SELECT member.id, member.name, member.created_at AS joined, role.role,
				CASE WHEN collection.listed = 1 OR mine.role IS NOT NULL THEN collection.title END AS place
			 FROM member JOIN collection_role AS role ON role.member_id = member.id
			 JOIN collection ON collection.id = role.collection_id
			 LEFT JOIN collection_role AS mine ON mine.collection_id = collection.id AND mine.member_id = ?
			 WHERE ${ELIGIBLE} AND (role.role = 'steward' OR mine.role = 'steward')
			 ORDER BY member.name COLLATE NOCASE, member.id, role.role DESC, place IS NULL, place`,
			[ownerId, ownerId]
		),
		stewardships(db, ownerId),
		one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM invite WHERE ${MADE_AS_OWNER} AND invite.expires_at > ?`, [ownerId, ownerId, Date.now()])
	]);
	// One line for each person, even if they have several roles.
	const candidates = rows.filter((row, index) => row.id !== rows[index - 1]?.id);
	return { candidates, stewardOf, invites: invites?.n ?? 0 };
}

export async function stewardships(db: D1Database, memberId: string): Promise<string[]> {
	const rows = await all<{ title: string }>(
		db,
		`SELECT collection.title FROM collection_role JOIN collection ON collection.id = collection_role.collection_id
		 WHERE collection_role.member_id = ? AND collection_role.role = 'steward' ORDER BY collection.title COLLATE NOCASE`,
		[memberId]
	);
	return rows.map((row) => row.title);
}

/**
 * Hands the archive to someone else. Returns null, and changes nothing, unless
 * `from` still owns it and may choose `to` at the moment it runs.
 */
export async function transferOwnership(db: D1Database, from: Pick<Viewer, 'memberId'>, to: string) {
	const old = from.memberId;
	if (!old || old === to) return null;
	const moved = 'EXISTS (SELECT 1 FROM member WHERE member.id = ? AND member.is_owner = 1)';
	const [change, invites] = await db.batch([
		stmt(
			db,
			`UPDATE member SET is_owner = (id = ?) WHERE (is_owner = 1 OR id = ?) AND ${moved}
			 AND EXISTS (SELECT 1 FROM member WHERE member.id = ? AND ${ELIGIBLE})`,
			[to, to, old, to, old]
		),
		// A link made as the owner would be a way back in to a collection.
		stmt(db, `DELETE FROM invite WHERE ${MADE_AS_OWNER} AND ${moved}`, [old, old, to]),
		// Nobody may hold a sign-in link for the owner, so one that a fellow steward made earlier ends too.
		stmt(
			db,
			`DELETE FROM invite WHERE used_at IS NULL AND kind = 'recover' AND member_id = ? AND created_by IS NOT ? AND ${moved}`,
			[to, to, to]
		)
	]);
	if (change.meta.changes === 0) return null;
	const person = await one<{ name: string }>(db, 'SELECT name FROM member WHERE id = ?', [to]);
	return { name: person?.name ?? '', invitesEnded: invites.meta.changes };
}
