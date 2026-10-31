import { error } from '@sveltejs/kit';
import { canOpenFiles, loadItemCircles } from '#lib/server/access.ts';
import { all, one } from '#lib/server/db.ts';
import type { ItemRow } from '#lib/server/items.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { db, viewer } = locals;
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE accession = ?', [params.accession]);
	if (!item) error(404, 'We could not find that.');
	const circles = await loadItemCircles(db, item.id);
	if (!canOpenFiles(viewer, item, circles)) error(404, 'We could not find that.');
	const pages = await all<{ page: number; body: string }>(
		db,
		'SELECT page, body FROM passage WHERE item_id = ? ORDER BY page',
		[item.id]
	);
	return { title: item.title, accession: item.accession, content_note: item.content_note, pages };
};
