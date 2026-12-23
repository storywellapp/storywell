import { error } from '@sveltejs/kit';
import { all, one } from '#lib/server/db.ts';
import { loadImport, undoOutlook } from '#lib/server/imports.ts';
import { requireMember } from '#lib/server/guards.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const viewer = requireMember(event);
	const { db } = event.locals;
	const batch = await loadImport(db, viewer, event.params.id);
	if (!batch) error(404, 'We could not find that.');
	const [outlook, statuses, who, files, named] = await Promise.all([
		undoOutlook(db, batch, viewer),
		all<{ status: string; n: number }>(db, 'SELECT status, COUNT(*) AS n FROM item WHERE collection_id = ? AND import_id = ? GROUP BY status', [batch.collection_id, batch.id]),
		one<{ name: string }>(db, 'SELECT name FROM member WHERE id = ?', [batch.created_by]),
		one<{ files: number; items: number }>(
			db,
			`SELECT COUNT(*) AS files, COUNT(DISTINCT file.item_id) AS items FROM file JOIN item ON item.id = file.item_id
			 WHERE item.collection_id = ? AND item.import_id = ? AND file.role = 'original'`,
			[batch.collection_id, batch.id]
		),
		one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM import_names WHERE import_id = ?', [batch.id])
	]);
	const mapping = JSON.parse(batch.mapping) as { total?: number; finished?: number; filled?: number; plan?: { program?: string; columns?: { heading: string; target: string }[] } };
	return {
		batch: { id: batch.id, name: batch.name, items: batch.items, created_at: batch.created_at, undone_at: batch.undone_at, collectionId: batch.collection_id },
		who: who?.name ?? 'someone',
		total: mapping.total ?? 0,
		finished: Boolean(mapping.finished),
		filled: mapping.filled ?? 0,
		named: named?.n ?? 0,
		pictures: mapping.plan?.program === 'pictures',
		leftOut: (mapping.plan?.program === 'pictures' ? [] : (mapping.plan?.columns ?? [])).filter((column) => column.target === 'skip').map((column) => column.heading),
		statuses: Object.fromEntries(statuses.map((row) => [row.status, row.n])) as Record<string, number>,
		outlook,
		files: files ?? { files: 0, items: 0 }
	};
};
