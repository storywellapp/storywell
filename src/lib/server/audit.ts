import { all, one, run, sha256Hex } from './db.ts';
import type { Viewer } from './access.ts';

export const GENESIS = '0'.repeat(64);

export interface EventInput {
	actor?: Pick<Viewer, 'memberId' | 'name'> | { memberId: null; name: string };
	action: string;
	targetType?: string;
	targetId?: string;
	collectionId?: string | null;
	detail?: Record<string, unknown>;
}

interface EventRow {
	seq: number;
	at: number;
	actor_id: string | null;
	actor_name: string;
	action: string;
	target_type: string;
	target_id: string;
	collection_id: string | null;
	detail: string;
	prev_hash: string;
	hash: string;
}

export function hashEvent(row: Omit<EventRow, 'hash'>): Promise<string> {
	return sha256Hex(
		JSON.stringify([
			row.seq,
			row.at,
			row.actor_id,
			row.actor_name,
			row.action,
			row.target_type,
			row.target_id,
			row.collection_id,
			row.detail,
			row.prev_hash
		])
	);
}

/** Adds to the history. Two writers cannot share a `seq`, so the loser retries. */
export async function record(db: D1Database, input: EventInput): Promise<void> {
	for (let attempt = 0; attempt < 5; attempt++) {
		const last = await one<{ seq: number; hash: string }>(
			db,
			'SELECT seq, hash FROM event ORDER BY seq DESC LIMIT 1'
		);
		const row = {
			seq: (last?.seq ?? 0) + 1,
			at: Date.now(),
			actor_id: input.actor?.memberId ?? null,
			actor_name: input.actor?.name ?? 'System',
			action: input.action,
			target_type: input.targetType ?? '',
			target_id: input.targetId ?? '',
			collection_id: input.collectionId ?? null,
			detail: JSON.stringify(input.detail ?? {}),
			prev_hash: last?.hash ?? GENESIS
		};
		const hash = await hashEvent(row);
		try {
			await run(
				db,
				`INSERT INTO event (seq, at, actor_id, actor_name, action, target_type, target_id,
					collection_id, detail, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
					row.seq,
					row.at,
					row.actor_id,
					row.actor_name,
					row.action,
					row.target_type,
					row.target_id,
					row.collection_id,
					row.detail,
					row.prev_hash,
					hash
				]
			);
			return;
		} catch (error) {
			if (attempt === 4 || !String(error).includes('UNIQUE')) throw error;
		}
	}
}

/**
 * Adds several entries at once, together with the changes they describe. All of
 * it is saved, or none of it. Used when one decision covers many items, because
 * writing entries one by one would take two database calls for each.
 */
export async function recordMany(db: D1Database, inputs: EventInput[], changes: D1PreparedStatement[] = []): Promise<void> {
	for (let attempt = 0; attempt < 5; attempt++) {
		const last = await one<{ seq: number; hash: string }>(db, 'SELECT seq, hash FROM event ORDER BY seq DESC LIMIT 1');
		let seq = last?.seq ?? 0;
		let prev = last?.hash ?? GENESIS;
		const at = Date.now();
		const rows: EventRow[] = [];
		for (const input of inputs) {
			const row = {
				seq: ++seq,
				at,
				actor_id: input.actor?.memberId ?? null,
				actor_name: input.actor?.name ?? 'System',
				action: input.action,
				target_type: input.targetType ?? '',
				target_id: input.targetId ?? '',
				collection_id: input.collectionId ?? null,
				detail: JSON.stringify(input.detail ?? {}),
				prev_hash: prev
			};
			prev = await hashEvent(row);
			rows.push({ ...row, hash: prev });
		}
		const columns = ['seq', 'at', 'actor_id', 'actor_name', 'action', 'target_type', 'target_id', 'collection_id', 'detail', 'prev_hash', 'hash'];
		try {
			await db.batch([
				...changes,
				db
					.prepare(`INSERT INTO event (${columns.join(', ')}) SELECT ${columns.map((c) => `value ->> '${c}'`).join(', ')} FROM json_each(?) ORDER BY key`)
					.bind(JSON.stringify(rows))
			]);
			return;
		} catch (error) {
			if (attempt === 4 || !String(error).includes('UNIQUE constraint failed: event.seq')) throw error;
		}
	}
}

export interface ChainCheck {
	ok: boolean;
	count: number;
	brokenAt: number | null;
}

/** Walks the whole history and recomputes every hash. */
export async function verifyChain(db: D1Database): Promise<ChainCheck> {
	let expectedPrev = GENESIS;
	let count = 0;
	let after = 0;
	for (;;) {
		const rows = await all<EventRow>(db, 'SELECT * FROM event WHERE seq > ? ORDER BY seq LIMIT 500', [
			after
		]);
		if (rows.length === 0) return { ok: true, count, brokenAt: null };
		for (const row of rows) {
			const { hash, ...rest } = row;
			if (row.prev_hash !== expectedPrev || (await hashEvent(rest)) !== hash) {
				return { ok: false, count, brokenAt: row.seq };
			}
			expectedPrev = hash;
			after = row.seq;
			count++;
		}
	}
}
