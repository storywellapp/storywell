import type { Viewer } from './access.ts';
import { all, one } from './db.ts';
import { recordClause } from './access.ts';
import { listItems, type ItemRow, type ListedItem } from './items.ts';

/**
 * Items that share subjects, a series or a maker with this one, the closest first.
 * Names are left out: which names are in a record is part of its file, and may not be open to everyone.
 */
export async function related(db: D1Database, viewer: Viewer, item: Pick<ItemRow, 'id' | 'collection_id' | 'series' | 'creator'>, limit = 10): Promise<ListedItem[]> {
	const rows = await all<{ id: string }>(
		db,
		`SELECT id FROM (
			SELECT other.item_id AS id, 3 AS weight FROM item_subject other WHERE other.subject IN (SELECT subject FROM item_subject WHERE item_id = ?1)
			UNION ALL SELECT id, 2 FROM item WHERE ?2 != '' AND series = ?2 AND collection_id = ?3
			UNION ALL SELECT id, 2 FROM item WHERE ?4 != '' AND creator = ?4
		) WHERE id != ?1 GROUP BY id ORDER BY SUM(weight) DESC, id LIMIT 60`,
		[item.id, item.series ?? '', item.collection_id, item.creator ?? '']
	);
	const order = rows.map((row) => row.id);
	const found = await listItems(db, viewer, { ids: order, limit: 60 });
	return found.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).slice(0, limit);
}

/** The items before and after this one, in the order the collection is shown in. */
export async function beside(db: D1Database, viewer: Viewer, item: Pick<ItemRow, 'accession' | 'collection_id' | 'published_at' | 'status'>) {
	if (item.status !== 'published' || item.published_at === null) return { before: null, after: null };
	const record = recordClause(viewer, 'item');
	const look = (sign: '<' | '>', way: 'DESC' | 'ASC') =>
		one<{ accession: string; title: string }>(
			db,
			`SELECT item.accession, item.title FROM item WHERE item.collection_id = ? AND item.status = 'published' AND ${record.sql}
			 AND (item.published_at ${sign} ? OR (item.published_at = ? AND item.accession ${sign} ?))
			 ORDER BY item.published_at ${way}, item.accession ${way} LIMIT 1`,
			[item.collection_id, ...record.params, item.published_at!, item.published_at!, item.accession]
		);
	const [after, before] = await Promise.all([look('<', 'DESC'), look('>', 'ASC')]);
	return { before, after };
}
