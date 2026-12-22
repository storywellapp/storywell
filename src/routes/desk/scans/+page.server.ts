import { error } from '@sveltejs/kit';
import { checkLocations, listUnchecked, listUnread, listWithoutWebCopy } from '#lib/server/scans.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const db = locals.db;
	const [pictures, unread, unchecked] = await Promise.all([
		listWithoutWebCopy(db, active.id),
		listUnread(db, active.id),
		listUnchecked(db, active.id)
	]);
	// A few at a time, so that a large collection does not hold the page up.
	await checkLocations(locals.env, pictures.filter((file) => file.location === null).slice(0, 25));
	return {
		pictures: pictures.map(({ id, item_id, name, mime, size, accession, title, location }) => ({ id, item_id, name, mime, size, accession, title, location })),
		unread: unread.map(({ id, item_id, name, mime, pages, accession, title, status, kind, read }) => ({ id, item_id, name, mime, pages, accession, title, status, kind, read })),
		unchecked
	};
};
