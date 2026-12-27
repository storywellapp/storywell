/**
 * Every decision about who can see what is made in this file.
 *
 * The rules, in order:
 * 1. Stewards of a collection see everything in it.
 * 2. Contributors see what they added, until they hand it to the stewards.
 * 3. Anyone else sees only published material their access allows. Files
 *    sealed until a date stay closed until that date, and files shown with an
 *    owner's permission close when it ends.
 * 4. Everything else is denied. There is no override.
 *
 * Owning the installation grants nothing here. An owner who needs to see
 * restricted material must be made a steward, and that leaves a record.
 *
 * Each rule exists twice: as a function for one item, and as SQL for lists and
 * search. tests/unit.test.ts checks that the two always agree.
 */

import { one, placeholders } from './db.ts';

export interface Viewer {
	memberId: string | null;
	name: string | null;
	isOwner: boolean;
	steward: string[];
	contributor: string[];
	circles: string[];
	/** Asking for a page on another website, or for a copy that leaves this one. */
	elsewhere?: boolean;
	/** Came in by a link made for another organization, and has no account. */
	guest?: string;
}

export const ANONYMOUS: Viewer = {
	memberId: null,
	name: null,
	isOwner: false,
	steward: [],
	contributor: [],
	circles: []
};

/**
 * A stranger on another website. Some owners allow their material on the
 * archive's own pages and nowhere else, so this is the one to use for whatever
 * is embedded, harvested or taken away.
 */
export const ELSEWHERE: Viewer = { ...ANONYMOUS, elsewhere: true };

export type Access = 'public' | 'circle' | 'stewards';
export type FileAccess = Access | 'none';

export interface ItemAccess {
	collection_id: string;
	status: string;
	record_access: Access;
	file_access: FileAccess;
	created_by: string | null;
	sealed_until?: number | null;
	open_until?: number | null;
	here_only?: number;
}

export interface ItemCircles {
	record: string[];
	file: string[];
}

/**
 * SQL that is true while the person who set something up is still a steward of
 * its collection. Storage and services at other companies may be in that person's
 * own account, so nothing more goes there once they have left.
 */
export const makerIsSteward = (table: string) =>
	`EXISTS (SELECT 1 FROM collection_role JOIN member ON member.id = collection_role.member_id
		WHERE collection_role.collection_id = ${table}.collection_id AND collection_role.member_id = ${table}.created_by AND collection_role.role = 'steward' AND member.disabled_at IS NULL)`;

/** Whether whoever connected the archive's mailbox still owns the archive. A mailbox may be a person's own. */
export const makerIsOwner = (table: string) => `EXISTS (SELECT 1 FROM member WHERE member.id = ${table}.created_by AND member.is_owner = 1 AND member.disabled_at IS NULL)`;

export function isSteward(viewer: Viewer, collectionId: string): boolean {
	return viewer.steward.includes(collectionId);
}

export function canContribute(viewer: Viewer, collectionId: string): boolean {
	return isSteward(viewer, collectionId) || viewer.contributor.includes(collectionId);
}

function isOwnWork(viewer: Viewer, item: ItemAccess): boolean {
	return (
		viewer.memberId !== null &&
		item.status === 'draft' &&
		item.created_by === viewer.memberId &&
		viewer.contributor.includes(item.collection_id)
	);
}

function inAny(viewer: Viewer, circles: string[]): boolean {
	return circles.some((id) => viewer.circles.includes(id));
}

export function canSeeRecord(viewer: Viewer, item: ItemAccess, circles: ItemCircles): boolean {
	if (isSteward(viewer, item.collection_id) || isOwnWork(viewer, item)) return true;
	if (item.status !== 'published') return false;
	if (item.record_access === 'public') return true;
	return item.record_access === 'circle' && inAny(viewer, circles.record);
}

export function canOpenFiles(viewer: Viewer, item: ItemAccess, circles: ItemCircles): boolean {
	if (isSteward(viewer, item.collection_id) || isOwnWork(viewer, item)) return true;
	if (!canSeeRecord(viewer, item, circles)) return false;
	if (item.sealed_until && item.sealed_until > Date.now()) return false;
	if (typeof item.open_until === 'number' && item.open_until <= Date.now()) return false;
	if (viewer.elsewhere && item.here_only) return false;
	if (item.file_access === 'public') return true;
	return item.file_access === 'circle' && inAny(viewer, circles.file);
}

export interface Clause {
	sql: string;
	params: (string | number | null)[];
}

function managedClause(viewer: Viewer, alias: string): Clause {
	return {
		sql: `(${alias}.collection_id IN (${placeholders(viewer.steward)})
			OR (${alias}.status = 'draft' AND ${alias}.created_by = ?
				AND ${alias}.collection_id IN (${placeholders(viewer.contributor)})))`,
		params: [...viewer.steward, viewer.memberId, ...viewer.contributor]
	};
}

function circleClause(viewer: Viewer, alias: string, scope: 'record' | 'file'): Clause {
	return {
		sql: `EXISTS (SELECT 1 FROM item_circle ic WHERE ic.item_id = ${alias}.id AND ic.scope = '${scope}'
			AND ic.circle_id IN (${placeholders(viewer.circles)}))`,
		params: [...viewer.circles]
	};
}

/** SQL form of canSeeRecord. `alias` must be a trusted table alias. */
export function recordClause(viewer: Viewer, alias = 'item'): Clause {
	const managed = managedClause(viewer, alias);
	const circle = circleClause(viewer, alias, 'record');
	return {
		sql: `(${managed.sql} OR (${alias}.status = 'published' AND (${alias}.record_access = 'public'
			OR (${alias}.record_access = 'circle' AND ${circle.sql}))))`,
		params: [...managed.params, ...circle.params]
	};
}

/** SQL form of canOpenFiles. */
export function fileClause(viewer: Viewer, alias = 'item'): Clause {
	const managed = managedClause(viewer, alias);
	const record = recordClause(viewer, alias);
	const circle = circleClause(viewer, alias, 'file');
	return {
		sql: `(${managed.sql} OR (${record.sql}
			AND (${alias}.sealed_until IS NULL OR ${alias}.sealed_until <= ?)
			AND (${alias}.open_until IS NULL OR ${alias}.open_until > ?) ${viewer.elsewhere ? `AND ${alias}.here_only = 0` : ''}
			AND (${alias}.file_access = 'public' OR (${alias}.file_access = 'circle' AND ${circle.sql}))))`,
		params: [...managed.params, ...record.params, Date.now(), Date.now(), ...circle.params]
	};
}

/**
 * Stories, places, tours, gatherings and people follow one simpler rule: stewards see all of
 * their collection's, and others see what is published and open to them. People
 * marked as living are never shown to anyone but stewards.
 */
export interface EntityAccess {
	collection_id: string;
	status: string;
	access: Access;
	circle_id: string | null;
	living?: number;
}

export function canSeeEntity(viewer: Viewer, row: EntityAccess): boolean {
	if (isSteward(viewer, row.collection_id)) return true;
	if (row.status !== 'published' || row.living) return false;
	if (row.access === 'public') return true;
	return row.access === 'circle' && row.circle_id !== null && viewer.circles.includes(row.circle_id);
}

export function entityClause(viewer: Viewer, alias: string, options: { living?: boolean } = {}): Clause {
	const living = options.living ? `AND ${alias}.living = 0` : '';
	return {
		sql: `(${alias}.collection_id IN (${placeholders(viewer.steward)})
			OR (${alias}.status = 'published' ${living} AND (${alias}.access = 'public'
				OR (${alias}.access = 'circle' AND ${alias}.circle_id IN (${placeholders(viewer.circles)})))))`,
		params: [...viewer.steward, ...viewer.circles]
	};
}

/** The people a gathering belongs to: its stewards and its circle. Only they see who does what and by when. */
export const inGroup = (viewer: Viewer, gathering: Pick<EntityAccess, 'collection_id' | 'circle_id'>): boolean =>
	isSteward(viewer, gathering.collection_id) || (gathering.circle_id !== null && viewer.circles.includes(gathering.circle_id));

/**
 * What somebody learned, hoped or asked at a gathering has its own audience,
 * which can be smaller than the gathering's and never larger.
 */
export interface NoteAccess {
	access: 'open' | 'group' | 'stewards';
	status: string;
}

export function canSeeNote(viewer: Viewer, gathering: EntityAccess, note: NoteAccess): boolean {
	if (isSteward(viewer, gathering.collection_id)) return true;
	if (note.status !== 'kept' || !canSeeEntity(viewer, gathering)) return false;
	return note.access === 'open' || (note.access === 'group' && inGroup(viewer, gathering));
}

/** SQL form of canSeeNote. Needs both tables in the query. */
export function noteClause(viewer: Viewer, note = 'gathering_note', gathering = 'gathering'): Clause {
	const seen = entityClause(viewer, gathering);
	return {
		sql: `(${gathering}.collection_id IN (${placeholders(viewer.steward)})
			OR (${note}.status = 'kept' AND ${seen.sql} AND (${note}.access = 'open'
				OR (${note}.access = 'group' AND ${gathering}.circle_id IN (${placeholders(viewer.circles)})))))`,
		params: [...viewer.steward, ...seen.params, ...viewer.circles]
	};
}

/**
 * The original files, for somebody the stewards said yes to. Nothing else about
 * the item opens with it, and it holds only while the item itself may be shown:
 * its owner's permission stands, it is not sealed, and it is not for stewards only.
 */
export const permitOpens = (
	permit: { answer: string; original: number; ends_at: number | null; taken_back_at: number | null },
	item: Pick<ItemAccess, 'status' | 'record_access' | 'sealed_until' | 'open_until'>,
	now = Date.now()
): boolean => permit.answer === 'yes' && permit.original === 1 && permit.taken_back_at === null && (permit.ends_at === null || permit.ends_at > now) && mayLeave(item, now);

/** Whether an original may be given to somebody outside at all. */
export const mayLeave = (item: Pick<ItemAccess, 'status' | 'record_access' | 'sealed_until' | 'open_until'>, now = Date.now()): boolean =>
	item.status === 'published' && item.record_access !== 'stewards' && !(item.sealed_until && item.sealed_until > now) && !(typeof item.open_until === 'number' && item.open_until <= now);

export interface LoadedRecord extends ItemAccess {
	id: string;
}

export async function loadItemCircles(db: D1Database, itemId: string): Promise<ItemCircles> {
	const { results } = await db
		.prepare('SELECT circle_id, scope FROM item_circle WHERE item_id = ?')
		.bind(itemId)
		.all<{ circle_id: string; scope: 'record' | 'file' }>();
	return {
		record: results.filter((r) => r.scope === 'record').map((r) => r.circle_id),
		file: results.filter((r) => r.scope === 'file').map((r) => r.circle_id)
	};
}

/** The same for many items at once. Every id asked for has an answer. */
export async function loadCirclesFor(db: D1Database, itemIds: string[]): Promise<Map<string, ItemCircles>> {
	const out = new Map<string, ItemCircles>(itemIds.map((id) => [id, { record: [], file: [] }]));
	if (!out.size) return out;
	const { results } = await db
		.prepare('SELECT item_id, circle_id, scope FROM item_circle WHERE item_id IN (SELECT value FROM json_each(?))')
		.bind(JSON.stringify([...out.keys()]))
		.all<{ item_id: string; circle_id: string; scope: 'record' | 'file' }>();
	for (const row of results) out.get(row.item_id)?.[row.scope].push(row.circle_id);
	return out;
}

/** Files may not reach further than the record that describes them. */
export function clampFileAccess(record: Access, file: FileAccess): FileAccess {
	const order: FileAccess[] = ['public', 'circle', 'stewards', 'none'];
	return order.indexOf(file) < order.indexOf(record) ? record : file;
}

export async function loadViewer(db: D1Database, memberId: string): Promise<Viewer | null> {
	const member = await one<{ id: string; name: string; is_owner: number; disabled_at: number | null }>(
		db,
		'SELECT id, name, is_owner, disabled_at FROM member WHERE id = ?',
		[memberId]
	);
	if (!member || member.disabled_at) return null;
	const [roles, circles] = await db.batch<{ collection_id?: string; role?: string; circle_id?: string }>([
		db.prepare('SELECT collection_id, role FROM collection_role WHERE member_id = ?').bind(memberId),
		db.prepare('SELECT circle_id FROM circle_member WHERE member_id = ?').bind(memberId)
	]);
	return {
		memberId: member.id,
		name: member.name,
		isOwner: member.is_owner === 1,
		steward: roles.results.filter((r) => r.role === 'steward').map((r) => r.collection_id!),
		contributor: roles.results.filter((r) => r.role === 'contributor').map((r) => r.collection_id!),
		circles: circles.results.map((r) => r.circle_id!)
	};
}
