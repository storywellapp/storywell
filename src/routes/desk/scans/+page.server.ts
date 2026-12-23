import { error } from '@sveltejs/kit';
import { lookInside } from '#lib/server/files.ts';
import { aboutScans, engineName, helpFor, listDrafts } from '#lib/server/helpers.ts';
import { listKeptBack, listUnchecked, listUnread, listWithoutWebCopy } from '#lib/server/scans.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const db = locals.db;
	// A few at a time, so that a large collection does not hold the page up. The rest are looked at overnight.
	await lookInside(locals.env, 25, active.id);
	const [pictures, keptBack, unread, unchecked] = await Promise.all([
		listWithoutWebCopy(db, active.id),
		listKeptBack(db, active.id),
		listUnread(db, active.id),
		listUnchecked(db, active.id)
	]);
	const help = await helpFor(db, locals.env, active.id);
	const about = await aboutScans(db, active.id, unread.map((scan) => scan.id), help.read);
	return {
		help: { engine: help.read, name: engineName(help, help.read), left: Math.max(0, help.limit - help.used), used: help.used, limit: help.limit },
		drafts: await listDrafts(db, active.id),
		pictures: pictures.map(({ id, item_id, name, mime, size, accession, title, status, location }) => ({ id, item_id, name, mime, size, accession, title, status, location })),
		keptBack: keptBack.map(({ id, item_id, name, mime, accession, title, location }) => ({ id, item_id, name, mime, accession, title, location })),
		unread: unread.map(({ id, item_id, name, mime, pages, accession, title, status, kind, read }) => ({ id, item_id, name, mime, pages, accession, title, status, kind, read, drafted: 0, asks: false, refused: false, ...about.get(id) })),
		unchecked
	};
};
