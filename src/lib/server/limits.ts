import type { Access } from './access.ts';
import { all } from './db.ts';
import { formatChosenDay } from '../shared/dates.ts';
import { WIDTH, type Widest } from '../shared/gatherings.ts';

/**
 * Limits that a steward cannot set aside. Whoever sent something for a gathering
 * said how far it may go, and a group can decide that nothing from a gathering is
 * public before a certain day. Every way of opening an item asks here first.
 */

interface Limited {
	id: string;
	record_access: Access;
	widest: Widest | null;
	taken_back_at: number | null;
	wait_until: number | null;
	title: string;
	/** Open to a circle other than the group's own. */
	strangers: number;
}

const REACH: Record<Access, Widest> = { public: 'open', circle: 'group', stewards: 'stewards' };

export const waitReason = (gathering: { title: string; wait_until: number | null }, now = Date.now()): string | null =>
	gathering.wait_until !== null && gathering.wait_until > now
		? `“${gathering.title}” is to stay off the public site until ${formatChosenDay(gathering.wait_until)}. Share it with a circle, or change that day on the gathering’s page.`
		: null;

function reason(row: Limited): string | null {
	if (row.taken_back_at !== null) return 'The person who sent this has taken it back.';
	if (row.widest && WIDTH[REACH[row.record_access]] > WIDTH[row.widest]) {
		return row.widest === 'stewards'
			? 'The person who sent this said that only the stewards may see it.'
			: 'The person who sent this said that it may be seen by the group, and by nobody else.';
	}
	if (row.widest === 'group' && row.record_access === 'circle' && row.strangers) return 'The person who sent this said that it may be seen by the group, and by nobody else. Another circle is chosen for it.';
	return row.record_access === 'public' ? waitReason(row) : null;
}

/**
 * Why these items may not be opened as they are, or as they are about to be. An
 * item that is not in the answer may.
 */
export async function sharingLimits(db: D1Database, ids: string[], next?: { access: Access; circles: string[] }): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	if (!ids.length) return out;
	const rows = await all<Limited>(
		db,
		`SELECT item.id, ${next ? '?2' : 'item.record_access'} AS record_access, contribution.widest, contribution.taken_back_at, gathering.wait_until, gathering.title,
			${
				next
					? `EXISTS (SELECT 1 FROM json_each(?3) WHERE value IS NOT gathering.circle_id)`
					: `EXISTS (SELECT 1 FROM item_circle WHERE item_circle.item_id = item.id AND item_circle.circle_id IS NOT gathering.circle_id)`
			} AS strangers
		 FROM item JOIN gathering_item ON gathering_item.item_id = item.id JOIN gathering ON gathering.id = gathering_item.gathering_id
		 LEFT JOIN contribution ON contribution.id = gathering_item.contribution_id
		 WHERE item.id IN (SELECT value FROM json_each(?1))`,
		[JSON.stringify(ids), ...(next ? [next.access, JSON.stringify(next.circles)] : [])]
	);
	for (const row of rows) {
		const why = reason(row);
		if (why && !out.has(row.id)) out.set(row.id, why);
	}
	return out;
}
export const sharingLimit = async (db: D1Database, id: string, next?: { access: Access; circles: string[] }): Promise<string | null> => (await sharingLimits(db, [id], next)).get(id) ?? null;
