import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { mapFor } from '#lib/server/basemap.ts';
import { all, one } from '#lib/server/db.ts';
import { listItems } from '#lib/server/items.ts';
import { placeForPage, visiblePlaces } from '#lib/server/places.ts';
import { distance } from '#lib/shared/geo.ts';
import { streetsFor } from '#lib/server/streets.ts';
import { readEmbedSites } from '#lib/shared/embed.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const found = await placeForPage(locals.db, locals.viewer, params.id);
	if (!found) error(404, 'We could not find that.');
	const collection = await one<{ slug: string; title: string; embed_sites: string }>(locals.db, 'SELECT slug, title, embed_sites FROM collection WHERE id = ?', [found.place.collection_id]);
	const [records, others] = await Promise.all([
		all<{ item_id: string; note: string }>(locals.db, 'SELECT item_id, note FROM item_place WHERE place_id = ?', [found.place.id]),
		found.point ? visiblePlaces(locals.db, locals.viewer, found.place.collection_id) : []
	]);
	const items = await listItems(locals.db, locals.viewer, { ids: records.map((row) => row.item_id), limit: 200 });
	// What is noted about a record here is shown only for records this reader may see.
	const notes = items.flatMap((item) => {
		const note = records.find((row) => row.item_id === item.id)?.note;
		return note ? [{ accession: item.accession, title: item.title, note }] : [];
	});
	const near = others
		.flatMap((place) => (place.id !== found.place.id && place.point ? [{ id: place.id, name: place.name, point: place.point, meters: distance(place.point, found.point!) }] : []))
		.toSorted((a, b) => a.meters - b.meters)
		.slice(0, 6);
	return inTheirLanguage({ locals, url }, {
		place: { id: found.place.id, name: found.place.name, summary: found.place.summary, status: found.place.status, access: found.place.access },
		point: found.point,
		streets: found.point ? await streetsFor(locals.db, found.place.collection_id) : null,
		map: { source: found.point ? await mapFor(locals.db, locals.viewer, found.place.collection_id) : null },
		items,
		notes,
		near,
		tours: found.tours,
		collection: collection && { slug: collection.slug, title: collection.title },
		shareable: found.place.status === 'published' && found.place.access === 'public' && readEmbedSites(collection?.embed_sites).length > 0,
		steward: isSteward(locals.viewer, found.place.collection_id)
	});
};
