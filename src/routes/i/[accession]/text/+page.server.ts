import { error } from '@sveltejs/kit';
import { canOpenFiles, loadItemCircles } from '#lib/server/access.ts';
import { all, one } from '#lib/server/db.ts';
import type { ItemRow } from '#lib/server/items.ts';
import { loadScans } from '#lib/server/scans.ts';
import { numberPages, pagesBefore, wordsNote } from '#lib/shared/pages.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE accession = ?', [params.accession]);
	if (!item) error(404, 'We could not find that.');
	const circles = await loadItemCircles(db, item.id);
	if (!canOpenFiles(viewer, item, circles)) error(404, 'We could not find that.');
	const [files, passages] = await Promise.all([
		loadScans(db, item.id),
		all<{ file_id: string; page: number; body: string; source: string }>(
			db,
			'SELECT file_id, page, body, source FROM passage WHERE item_id = ? ORDER BY page',
			[item.id]
		)
	]);
	const before = pagesBefore(files);
	const checked = new Set(files.filter((file) => file.text_checked_at !== null).map((file) => file.id));
	const pages = passages
		.map((passage) => ({
			page: (before.get(passage.file_id) ?? 0) + passage.page,
			body: passage.body,
			note: wordsNote(passage.source || files.find((file) => file.id === passage.file_id)?.text_source || '', checked.has(passage.file_id))
		}))
		.sort((a, b) => a.page - b.page);
	// Where each page is its own picture, a page with no words yet still counts.
	const scans = files.length > 1 && files.every((file) => file.mime.startsWith('image/'));
	if (scans && pages.length) {
		for (const { number } of numberPages(files)) if (!pages.some((page) => page.page === number)) pages.push({ page: number, body: '', note: '' });
		pages.sort((a, b) => a.page - b.page);
	}
	const notes = [...new Set(pages.map((page) => page.note).filter(Boolean))];
	return inTheirLanguage({ locals, url }, {
		title: item.title,
		accession: item.accession,
		language: item.language,
		content_note: item.content_note,
		alt: item.alt_text,
		scans,
		/** One sentence for the whole text, or null when it differs by page. */
		note: notes.length === 1 ? notes[0] : null,
		pages: pages.map((page) => ({ ...page, note: notes.length > 1 ? page.note : '' }))
	});
};
