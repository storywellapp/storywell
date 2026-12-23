import { recordClause, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, stmt } from './db.ts';
import { reopenItem } from './review.ts';
import { isMutual, linkChoice, LINK_CHOICES, type LinkKind } from '../shared/links.ts';

/**
 * Links between two items of one collection. Both pages show a link, and each
 * reader sees it only when they may see the item at the other end: a link never
 * says that a closed item exists.
 */
export interface LinkedItem {
	link: string;
	label: string;
	dc: string;
	id: string;
	accession: string;
	title: string;
	status: string;
}

interface LinkRow {
	link: string;
	kind: LinkKind;
	back: number;
	id: string;
	accession: string;
	title: string;
	status: string;
}

const OTHER_END = `SELECT item_link.id AS link, item_link.kind, item_link.other_id = ? AS back, item.id, item.accession, item.title, item.status
	FROM item_link JOIN item ON item.id = CASE WHEN item_link.item_id = ? THEN item_link.other_id ELSE item_link.item_id END
	WHERE (item_link.item_id = ? OR item_link.other_id = ?)`;
const INORDER = 'ORDER BY item_link.kind, item.accession';

const named = ({ kind, back, ...row }: LinkRow): LinkedItem => {
	const { label, dc } = linkChoice(kind, back === 1);
	return { ...row, label, dc };
};

/** For a public page. The caller has already decided that this reader may see the item itself. */
export async function linksFor(db: D1Database, viewer: Viewer, itemId: string): Promise<LinkedItem[]> {
	const clause = recordClause(viewer, 'item');
	const rows = await all<LinkRow>(db, `${OTHER_END} AND ${clause.sql} AND item.status = 'published' ${INORDER}`, [itemId, itemId, itemId, itemId, ...clause.params]);
	return rows.map(named);
}

/** For a steward of the collection, on the item's own page at the Desk. */
export const linksForSteward = async (db: D1Database, item: { id: string; collection_id: string }): Promise<LinkedItem[]> =>
	(await all<LinkRow>(db, `${OTHER_END} AND item.collection_id = ? ${INORDER}`, [item.id, item.id, item.id, item.id, item.collection_id])).map(named);

/** Links between two fully public records, by item, for feeds and downloads. */
export async function publicLinksFor(db: D1Database, itemIds: string[]) {
	const rows = await all<LinkRow & { from_id: string }>(
		db,
		`SELECT here.id AS from_id, item_link.id AS link, item_link.kind, item_link.other_id = here.id AS back, item.id, item.accession, item.title, item.status
		 FROM item_link JOIN item AS here ON here.id IN (item_link.item_id, item_link.other_id)
		 JOIN item ON item.id = CASE WHEN item_link.item_id = here.id THEN item_link.other_id ELSE item_link.item_id END
		 WHERE here.id IN (SELECT value FROM json_each(?)) AND here.status = 'published' AND here.record_access = 'public'
			AND item.status = 'published' AND item.record_access = 'public' ${INORDER}`,
		[JSON.stringify(itemIds)]
	);
	const byItem = new Map<string, LinkedItem[]>();
	for (const { from_id, ...row } of rows) byItem.set(from_id, [...(byItem.get(from_id) ?? []), named(row)]);
	return byItem;
}

export interface LinkTarget {
	id: string;
	accession: string;
	title: string;
	local_id: string;
}

/** The item a steward means: by either number, or a few to choose from by words in the title. */
export async function findToLink(db: D1Database, item: { id: string; collection_id: string }, words: string): Promise<{ exact: LinkTarget | null; some: LinkTarget[] }> {
	const scope = "SELECT id, accession, title, local_id FROM item WHERE collection_id = ? AND id != ? AND status != 'withdrawn'";
	const exact = await all<LinkTarget>(db, `${scope} AND (accession = ? COLLATE NOCASE OR (local_id != '' AND local_id = ? COLLATE NOCASE)) LIMIT 2`, [item.collection_id, item.id, words, words]);
	if (exact.length === 1) return { exact: exact[0], some: [] };
	if (exact.length > 1) return { exact: null, some: exact };
	const like = `%${words.replace(/[\\%_]/g, '\\$&')}%`;
	return { exact: null, some: await all<LinkTarget>(db, `${scope} AND title LIKE ? ESCAPE '\\' ORDER BY title LIMIT 12`, [item.collection_id, item.id, like]) };
}

/** Adds a link. A visitor would see it, so a published item goes back for review first, as with any new words. */
export async function addLink(db: D1Database, viewer: Viewer, item: { id: string; collection_id: string; accession: string }, choice: string, otherId: string) {
	const chosen = LINK_CHOICES.find((one) => one.value === choice);
	const other = await one<{ id: string; accession: string }>(db, "SELECT id, accession FROM item WHERE id = ? AND collection_id = ? AND id != ? AND status != 'withdrawn'", [
		otherId,
		item.collection_id,
		item.id
	]);
	if (!chosen || !other) return { ok: false as const, reason: 'We could not find that item in this collection.' };
	const turned = isMutual(chosen.kind) ? item.id > other.id : chosen.back;
	const pair = turned ? [other.id, item.id] : [item.id, other.id];
	if (await one(db, 'SELECT 1 FROM item_link WHERE item_id = ? AND other_id = ? AND kind = ?', [...pair, chosen.kind])) {
		return { ok: false as const, reason: `${other.accession} is already linked that way.` };
	}
	const movedToReview = await reopenItem(db, item, viewer.memberId);
	await db.batch([
		stmt(db, 'INSERT OR IGNORE INTO item_link (id, item_id, other_id, kind, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)', [newId(), ...pair, chosen.kind, viewer.memberId, Date.now()]),
		stmt(db, 'UPDATE item SET updated_at = ? WHERE id = ?', [Date.now(), item.id])
	]);
	await record(db, {
		actor: viewer,
		action: 'item.linked',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, how: chosen.label, other: other.accession }
	});
	return { ok: true as const, movedToReview };
}

export async function removeLink(db: D1Database, viewer: Viewer, item: { id: string; collection_id: string; accession: string }, linkId: string) {
	const link = await one<{ id: string }>(db, 'SELECT id FROM item_link WHERE id = ? AND ? IN (item_id, other_id)', [linkId, item.id]);
	if (!link) return { ok: false as const, reason: 'That link is already gone.' };
	const movedToReview = await reopenItem(db, item, viewer.memberId);
	await db.batch([stmt(db, 'DELETE FROM item_link WHERE id = ?', [link.id]), stmt(db, 'UPDATE item SET updated_at = ? WHERE id = ?', [Date.now(), item.id])]);
	await record(db, { actor: viewer, action: 'item.unlinked', targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail: { accession: item.accession } });
	return { ok: true as const, movedToReview };
}
