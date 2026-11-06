import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { one } from '#lib/server/db.ts';
import { placeForPage } from '#lib/server/places.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const found = await placeForPage(locals.db, locals.viewer, params.id);
	if (!found) error(404, 'We could not find that.');
	const collection = await one<{ slug: string; title: string }>(locals.db, 'SELECT slug, title FROM collection WHERE id = ?', [found.place.collection_id]);
	return {
		place: { id: found.place.id, name: found.place.name, summary: found.place.summary, status: found.place.status, access: found.place.access },
		point: found.point,
		items: found.items,
		tours: found.tours,
		collection,
		steward: isSteward(locals.viewer, found.place.collection_id)
	};
};
