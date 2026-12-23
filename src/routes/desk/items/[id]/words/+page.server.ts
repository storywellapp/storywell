import { error } from '@sveltejs/kit';
import { canContribute, isSteward } from '#lib/server/access.ts';
import { all, one } from '#lib/server/db.ts';
import { requireMember } from '#lib/server/guards.ts';
import { draftsOf, helpFor, offer } from '#lib/server/helpers.ts';
import type { ItemRow } from '#lib/server/items.ts';
import { loadScans } from '#lib/server/scans.ts';
import { numberPages } from '#lib/shared/pages.ts';
import type { PageServerLoad } from './$types';

/** A scan on one side and its words on the other, a page at a time. */
export const load: PageServerLoad = async (event) => {
	const viewer = requireMember(event);
	const db = event.locals.db;
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [event.params.id]);
	if (!item) error(404, 'We could not find that.');
	const steward = isSteward(viewer, item.collection_id);
	const own = item.status === 'draft' && item.created_by === viewer.memberId && canContribute(viewer, item.collection_id);
	if (!steward && !own) error(404, 'We could not find that.');

	const files = await loadScans(db, item.id);
	const scans = files.filter((file) => /^image\/(?!svg)|^application\/pdf$/.test(file.mime));
	const [words, collection, drafts, help] = await Promise.all([
		all<{ file_id: string; page: number; body: string; source: string }>(db, 'SELECT file_id, page, body, source FROM passage WHERE item_id = ?', [item.id]),
		one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id]),
		draftsOf(db, item.id, 'read'),
		helpFor(db, event.locals.env, item.collection_id)
	]);
	const pages = numberPages(files).filter((page) => scans.some((scan) => scan.id === page.fileId));
	if (pages.length === 0) error(404, 'We could not find that.');
	const wanted = Number(event.url.searchParams.get('page')) || 1;
	const current = pages.find((page) => page.number === wanted) ?? pages[0];
	const file = scans.find((scan) => scan.id === current.fileId)!;
	const has = (page: (typeof pages)[number]) => words.find((row) => row.file_id === page.fileId && row.page === page.page);
	const found = has(current);
	const drafted = (page: (typeof pages)[number]) => drafts.find((row) => row.file_id === page.fileId && row.page === page.page);
	const draft = drafted(current);
	const at = pages.indexOf(current);
	return {
		item: { id: item.id, accession: item.accession, title: item.title },
		guarded: item.status === 'published' && collection?.second_review === 1,
		file: { id: file.id, name: file.name, mime: file.mime, pages: file.pages, web: file.web_width !== null, checked: file.text_checked_at !== null },
		current,
		position: at + 1,
		count: pages.length,
		previous: pages[at - 1]?.number ?? null,
		next: pages[at + 1]?.number ?? null,
		list: pages.map((page) => ({ number: page.number, source: drafted(page)?.body ? 'draft' : (has(page)?.source ?? null) })),
		steward,
		help: await offer(db, help, item, 'read', steward),
		/** What software made of this page. An empty draft means it found nothing it could read. */
		draft: draft ? { body: draft.body, marks: draft.marks, here: draft.engine === 'browser' } : null,
		body: draft?.body || (found?.body ?? ''),
		source: draft?.body ? 'draft' : found ? found.source || file.text_source || 'document' : null
	};
};
