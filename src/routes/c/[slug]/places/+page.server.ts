import { error } from '@sveltejs/kit';
import { entityClause } from '#lib/server/access.ts';
import { mapFor } from '#lib/server/basemap.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { all } from '#lib/server/db.ts';
import { oldMapsFor } from '#lib/server/old-maps.ts';
import { visiblePlaces } from '#lib/server/places.ts';
import { streetsFor } from '#lib/server/streets.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).places) error(404, 'We could not find that.');
	const access = entityClause(locals.viewer, 'tour');
	const [places, streets, source, overlays, tours] = await Promise.all([
		visiblePlaces(locals.db, locals.viewer, collection.id),
		streetsFor(locals.db, collection.id),
		mapFor(locals.db, locals.viewer, collection.id),
		oldMapsFor(locals.db, locals.viewer, { collectionId: collection.id, tourId: null }),
		all<{ slug: string; title: string; summary: string; length_note: string; status: string; stops: number }>(
			locals.db,
			`SELECT tour.slug, tour.title, tour.summary, tour.length_note, tour.status, (SELECT COUNT(*) FROM tour_stop WHERE tour_stop.tour_id = tour.id) AS stops
			 FROM tour WHERE collection_id = ? AND ${access.sql} ORDER BY title`,
			[collection.id, ...access.params]
		)
	]);
	return { collection: { slug: collection.slug, title: collection.title }, places, streets, map: { source, overlays }, tours };
};
