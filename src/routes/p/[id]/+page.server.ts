import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { mapFor } from '#lib/server/basemap.ts';
import { one } from '#lib/server/db.ts';
import { placeForPage } from '#lib/server/places.ts';
import { streetsFor } from '#lib/server/streets.ts';
import { readEmbedSites } from '#lib/shared/embed.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const found = await placeForPage(locals.db, locals.viewer, params.id);
	if (!found) error(404, 'We could not find that.');
	const collection = await one<{ slug: string; title: string; embed_sites: string }>(locals.db, 'SELECT slug, title, embed_sites FROM collection WHERE id = ?', [found.place.collection_id]);
	return {
		place: { id: found.place.id, name: found.place.name, summary: found.place.summary, status: found.place.status, access: found.place.access },
		point: found.point,
		streets: found.point ? await streetsFor(locals.db, found.place.collection_id) : null,
		map: { source: found.point ? await mapFor(locals.db, locals.viewer, found.place.collection_id) : null },
		items: found.items,
		tours: found.tours,
		collection: collection && { slug: collection.slug, title: collection.title },
		shareable: found.place.status === 'published' && found.place.access === 'public' && readEmbedSites(collection?.embed_sites).length > 0,
		steward: isSteward(locals.viewer, found.place.collection_id)
	};
};
