import type { Viewer } from './access.ts';
import { hashEvent, record } from './audit.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { reindexItem } from './items.ts';
import { SCHEMA_VERSION } from './schema-version.ts';
import { isTermUri } from './terms.ts';
import { COPY_TABLES, HELD_LISTS, type CopyTable, type Row } from '../shared/copy/tables.ts';

/**
 * Takes a copy back in: into a new installation after the old one was lost, or
 * into another one when a collection moves. Everything keeps the id it had, so
 * that links between things, and links from other websites, go on working.
 *
 * What arrives is only a claim. Rows are written column by column from the list
 * in tables.ts, may only point at rows of the same collection, and may only name
 * files that were sent along. Nothing can be seen by visitors before all of it
 * has arrived.
 */
const TABLES = new Map(COPY_TABLES.map((table) => [table.key, table]));
/** Kept as drafts until the end. A recording must not open before its private lines are known. */
const HELD = new Set(HELD_LISTS);
/** The version of the oldest copy that can be read. */
const OLDEST = 2;

export interface RestoreRow {
	id: string;
	collection_id: string;
	member_id: string | null;
	origin: string;
	made_at: string;
	started_at: number;
	finished_at: number | null;
}

export const proofOwner = (restoreId: string) => `restore:${restoreId}`;

export const openRestore = (db: D1Database, viewer: Viewer, id: string) =>
	one<RestoreRow>(db, 'SELECT * FROM restore WHERE id = ? AND member_id = ? AND finished_at IS NULL', [id, viewer.memberId]);

/** An item may have been closed between one copy and the next, so a restore goes on with the copy it began with. */
export const sameCopy = (restore: RestoreRow, made: unknown) => text(made, 40) === restore.made_at;

export const unfinishedRestores = (db: D1Database, viewer: Viewer) =>
	all<RestoreRow & { title: string }>(
		db,
		`SELECT restore.*, collection.title FROM restore JOIN collection ON collection.id = restore.collection_id
		 WHERE restore.member_id = ? AND restore.finished_at IS NULL ORDER BY restore.started_at DESC`,
		[viewer.memberId]
	);

const text = (value: unknown, longest: number) => (typeof value === 'string' ? value.trim().slice(0, longest) : '');

async function columnsOf(db: D1Database, table: string): Promise<{ name: string; needed: boolean }[]> {
	const found = await all<{ name: string; notnull: number; dflt_value: string | null; pk: number }>(db, `PRAGMA table_info(${table})`);
	return found.map((column) => ({ name: column.name, needed: Boolean(column.notnull) }));
}

export interface Start {
	version?: unknown;
	schema?: unknown;
	scope?: unknown;
	exported_at?: unknown;
	address?: unknown;
	collection?: Row;
	/** The numbers of its items, to find out early that one is taken. */
	numbers?: unknown;
}

/** Makes the collection, empty. Returns what is in the way, if anything is. */
export async function startRestore(db: D1Database, viewer: Viewer, input: Start): Promise<{ id: string } | { problem: string }> {
	const version = Number(input.version);
	const collection = input.collection;
	if (input.scope === 'public') return { problem: 'This is a copy for visitors. It has only what was public, so an archive cannot be made from it again. Look for the complete copy, the one with START-HERE.html in it.' };
	if (!collection || typeof collection.id !== 'string' || !/^[0-9a-z_-]{8,40}$/i.test(collection.id) || !Number.isInteger(version) || version < OLDEST) {
		return { problem: 'This is not a copy that Storywell can bring in.' };
	}
	if (Number(input.schema ?? 0) > SCHEMA_VERSION) return { problem: 'This copy was made by a newer Storywell than this one. Update this archive first, then try again.' };

	const here = await one<{ title: string; restoring: string | null }>(
		db,
		'SELECT title, (SELECT id FROM restore WHERE collection_id = collection.id AND finished_at IS NULL) AS restoring FROM collection WHERE id = ?',
		[collection.id]
	);
	if (here?.restoring) return { problem: `“${here.title}” is already being brought in. Carry on with that one, or cancel it first.` };
	if (here) return { problem: `“${here.title}” is already in this archive. A copy can only be brought into an archive that does not have it.` };
	const numbers = JSON.stringify(Array.isArray(input.numbers) ? input.numbers.slice(0, 200000).map(String) : []);
	const taken = await one<{ accession: string; title: string }>(
		db,
		'SELECT item.accession, collection.title FROM item JOIN collection ON collection.id = item.collection_id WHERE item.accession IN (SELECT value FROM json_each(?)) LIMIT 1',
		[numbers]
	);
	if (taken) return { problem: `The number ${taken.accession} is already used here, in “${taken.title}”. Bring this copy into an archive of its own.` };

	// The address and the letters in front of its numbers may belong to another collection by now.
	const free = async (column: 'slug' | 'prefix', wanted: string) => {
		for (let n = 1; ; n++) {
			const value = n === 1 ? wanted : `${wanted}${column === 'slug' ? '-' : ''}${n}`;
			if (!(await one(db, `SELECT 1 FROM collection WHERE ${column} = ?`, [value]))) return value;
		}
	};
	const row: Row = {
		...collection,
		slug: await free('slug', text(collection.slug, 80).replace(/[^a-z0-9-]/gi, '') || collection.id),
		prefix: await free('prefix', text(collection.prefix, 12).replace(/[^A-Z0-9]/gi, '') || 'SW')
	};
	const id = newId();
	const { columns, values } = await shape(db, TABLES.get('collection')!, [row]);
	// If two people press the button at the same moment, the database lets one of them through.
	const begun = await db.batch([
		insertRows(db, 'collection', columns, values),
		stmt(db, 'INSERT INTO restore (id, collection_id, member_id, origin, made_at, started_at) VALUES (?, ?, ?, ?, ?, ?)', [
			id,
			collection.id,
			viewer.memberId,
			text(input.address, 300),
			text(input.exported_at, 40),
			Date.now()
		])
	]).then(() => true, () => false);
	if (!begun) return { problem: 'This could not be started. Reload the page to see whether it is already being brought in.' };
	await record(db, { actor: viewer, action: 'copy.arriving', collectionId: collection.id, detail: { title: text(collection.title, 200), from: text(input.address, 300), made: text(input.exported_at, 40) } });
	return { id };
}

const insertRows = (db: D1Database, table: string, columns: string[], values: Row[]) =>
	stmt(db, `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${columns.map((name) => `value ->> '$.${name}'`).join(', ')} FROM json_each(?) WHERE true ORDER BY key ON CONFLICT DO NOTHING`, [JSON.stringify(values)]);

/** Only columns this version has, only plain values, and nobody from the archive it came from. */
async function shape(db: D1Database, table: CopyTable, list: Row[]): Promise<{ columns: string[]; needed: Set<string>; values: Row[] }> {
	const known = await columnsOf(db, table.name);
	const skip = new Set([...(table.leaveOut ?? []), ...(table.people ?? [])]);
	const columns = known.map((column) => column.name).filter((name) => !skip.has(name) && list.some((row) => row[name] !== undefined && row[name] !== null));
	const values = list.map((row) =>
		Object.fromEntries(
			columns.map((name): [string, string | number | null] => {
				const value = row[name];
				if (typeof value === 'number') return [name, Number.isFinite(value) ? value : null];
				if (typeof value !== 'string') return [name, null];
				// An address from a file is only ever followed when it leads to a web page.
				if (/(^|_)url$/.test(name) && value && !/^https?:\/\//i.test(value)) return [name, ''];
				if (name === 'uri' && value && !isTermUri(value)) return [name, ''];
				return [name, value];
			})
		)
	);
	return { columns, needed: new Set(known.filter((column) => column.needed).map((column) => column.name)), values };
}

export interface Arrived {
	saved: number;
	/** Left out because what they belong to, or their file, is not in the copy. */
	left: number;
}

/** Puts some rows of one list in. Sending the same ones again changes nothing. */
export async function restoreRows(db: D1Database, restore: RestoreRow, key: string, list: Row[]): Promise<Arrived | null> {
	const table = TABLES.get(key);
	if (!table || key === 'collection') return null;
	if (list.length === 0) return { saved: 0, left: 0 };
	if (key === 'events' || key === 'earlier_events') return restoreHistory(db, restore, key, list);

	const collectionId = restore.collection_id;
	const { columns, needed, values } = await shape(db, table, list);
	let keep = values;
	if (columns.includes('collection_id')) keep = keep.map((row) => ({ ...row, collection_id: collectionId }));

	for (const [column, name] of Object.entries(table.refs ?? {})) {
		if (!columns.includes(column)) continue;
		const parent = COPY_TABLES.find((one) => one.name === name)!;
		const wanted = [...new Set(keep.map((row) => row[column]).filter((value) => value !== null))];
		const found = new Set(
			(await all<{ id: string }>(db, `SELECT ${parent.name}.id FROM ${parent.from} AND ${parent.name}.id IN (SELECT value FROM json_each(?2))`, [collectionId, JSON.stringify(wanted)])).map((row) => row.id)
		);
		keep = keep.flatMap((row) => {
			if (row[column] === null || found.has(String(row[column]))) return [row];
			return needed.has(column) ? [] : [{ ...row, [column]: null }];
		});
	}
	for (const column of columns.filter((name) => name.endsWith('sha256'))) {
		const wanted = [...new Set(keep.map((row) => row[column]).filter((value) => value !== null))];
		if (!wanted.length) continue;
		const sent = new Set(
			(await all<{ sha256: string }>(db, 'SELECT sha256 FROM upload_proof WHERE owner = ? AND sha256 IN (SELECT value FROM json_each(?))', [proofOwner(restore.id), JSON.stringify(wanted)])).map((row) => row.sha256)
		);
		keep = keep.flatMap((row) => {
			if (row[column] === null || sent.has(String(row[column]))) return [row];
			return needed.has(column) ? [] : [{ ...row, [column]: null }];
		});
	}
	if (HELD.has(key)) keep = keep.map((row) => (row.status === 'draft' ? row : { ...row, status: 'draft' }));
	if (keep.length) await insertRows(db, table.name, columns, keep).run();
	return { saved: keep.length, left: list.length - keep.length };
}

/** The history it had. Each entry is checked against its own seal, and says so if it does not match. */
async function restoreHistory(db: D1Database, restore: RestoreRow, key: string, list: Row[]): Promise<Arrived> {
	const rows = await Promise.all(
		list.map(async (row) => {
			const event = {
				seq: Number(row.seq),
				at: Number(row.at),
				actor_id: row.actor_id === null || row.actor_id === undefined ? null : String(row.actor_id),
				actor_name: String(row.actor_name ?? ''),
				action: String(row.action ?? ''),
				target_type: String(row.target_type ?? ''),
				target_id: String(row.target_id ?? ''),
				collection_id: restore.collection_id,
				detail: String(row.detail ?? '{}'),
				prev_hash: String(row.prev_hash ?? '')
			};
			const hash = String(row.hash ?? '');
			return { ...event, hash, origin: key === 'events' ? restore.origin : String(row.origin ?? ''), sound: (await hashEvent(event)) === hash && row.sound !== 0 ? 1 : 0 };
		})
	);
	const columns = ['collection_id', 'origin', 'seq', 'at', 'actor_id', 'actor_name', 'action', 'target_type', 'target_id', 'detail', 'prev_hash', 'hash', 'sound'];
	await run(
		db,
		`INSERT INTO earlier_event (${columns.join(', ')}) SELECT ${columns.map((name) => `value ->> '$.${name}'`).join(', ')} FROM json_each(?1)
		 WHERE NOT EXISTS (SELECT 1 FROM earlier_event AS had WHERE had.collection_id = ?2 AND had.hash = value ->> '$.hash') ORDER BY key`,
		[JSON.stringify(rows), restore.collection_id]
	);
	return { saved: rows.length, left: 0 };
}

/** Some of the search index. Returns where to go on, or null at the end. */
export async function restoreSearch(db: D1Database, restore: RestoreRow, after: string, count = 4): Promise<string | null> {
	const items = await all<{ id: string }>(db, 'SELECT id FROM item WHERE collection_id = ? AND id > ? ORDER BY id LIMIT ?', [restore.collection_id, after, count]);
	for (const item of items) await reindexItem(db, item.id);
	return items.length === count ? items.at(-1)!.id : null;
}

/**
 * Gives held rows the standing they had. A copy does not say who sent something
 * for review, so whoever brings it in counts as that person. Approving it still
 * takes somebody else.
 */
export async function releaseRows(db: D1Database, restore: RestoreRow, key: string, list: Row[]): Promise<boolean> {
	const table = TABLES.get(key);
	if (!table || !HELD.has(key)) return false;
	await run(
		db,
		`UPDATE ${table.name} SET status = (SELECT value ->> '$.status' FROM json_each(?1) WHERE value ->> '$.id' = ${table.name}.id),
			submitted_by = CASE WHEN id IN (SELECT value ->> '$.id' FROM json_each(?1) WHERE value ->> '$.status' = 'review') THEN ?3 ELSE submitted_by END
		 WHERE collection_id = ?2 AND id IN (SELECT value ->> '$.id' FROM json_each(?1) WHERE value ->> '$.status' IN ('review', 'published', 'withdrawn'))`,
		[JSON.stringify(list.map((row) => ({ id: row.id, status: row.status }))), restore.collection_id, restore.member_id]
	);
	return true;
}

/** The person who brought it in looks after it from here, and can invite the others. */
export async function finishRestore(db: D1Database, viewer: Viewer, restore: RestoreRow, left: number) {
	const now = Date.now();
	await db.batch([
		stmt(db, `INSERT INTO collection_role (collection_id, member_id, role, added_at) VALUES (?, ?, 'steward', ?) ON CONFLICT(collection_id, member_id) DO UPDATE SET role = 'steward'`, [
			restore.collection_id,
			viewer.memberId,
			now
		]),
		stmt(db, "UPDATE voice SET created_by = ? WHERE created_by IS NULL AND status = 'review' AND item_id IN (SELECT id FROM item WHERE collection_id = ?)", [viewer.memberId, restore.collection_id]),
		stmt(db, 'UPDATE restore SET finished_at = ? WHERE id = ?', [now, restore.id]),
		stmt(db, 'DELETE FROM upload_proof WHERE owner = ?', [proofOwner(restore.id)])
	]);
	const count = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM item WHERE collection_id = ?', [restore.collection_id]);
	await record(db, { actor: viewer, action: 'copy.brought_in', collectionId: restore.collection_id, detail: { items: count?.n ?? 0, left_out: left, from: restore.origin, made: restore.made_at } });
}

/** Takes an unfinished one out again. Its files go with the next clearing of files that belong to nothing. */
export async function cancelRestore(db: D1Database, viewer: Viewer, restore: RestoreRow) {
	const { collection_id } = restore;
	// Never a collection that is finished, whatever else happened to it.
	const unfinished = 'EXISTS (SELECT 1 FROM restore WHERE id = ? AND finished_at IS NULL) AND NOT EXISTS (SELECT 1 FROM restore AS done WHERE done.collection_id = ? AND done.finished_at IS NOT NULL)';
	const open = [restore.id, collection_id];
	await db.batch([
		stmt(db, `DELETE FROM search WHERE item_id IN (SELECT id FROM item WHERE collection_id = ?) AND ${unfinished}`, [collection_id, ...open]),
		stmt(db, `DELETE FROM item WHERE collection_id = ? AND ${unfinished}`, [collection_id, ...open]),
		stmt(db, `DELETE FROM collection WHERE id = ? AND ${unfinished}`, [collection_id, ...open]),
		stmt(db, 'DELETE FROM upload_proof WHERE owner = ?', [proofOwner(restore.id)])
	]);
	await record(db, { actor: viewer, action: 'copy.stopped', detail: { from: restore.origin } });
}
