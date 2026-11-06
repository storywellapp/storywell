import { error } from '@sveltejs/kit';
import { canSeeEntity, isSteward, type Viewer } from './access.ts';
import { collectionBySlug, readFeatures } from './collections.ts';
import { one } from './db.ts';
import { stopsFor, type TourRow } from './places.ts';

export async function loadTour(db: D1Database, viewer: Viewer, slug: string, tourSlug: string) {
	const collection = await collectionBySlug(db, slug);
	if (!readFeatures(collection.features).places) error(404, 'We could not find that.');
	const tour = await one<TourRow>(db, 'SELECT * FROM tour WHERE collection_id = ? AND slug = ?', [collection.id, tourSlug]);
	if (!tour || !canSeeEntity(viewer, tour)) error(404, 'We could not find that.');
	const stops = await stopsFor(db, viewer, tour.id);
	return {
		collection: { slug: collection.slug, title: collection.title },
		tour: {
			id: tour.id,
			slug: tour.slug,
			title: tour.title,
			summary: tour.summary,
			length_note: tour.length_note,
			care_note: tour.care_note,
			status: tour.status,
			access: tour.access
		},
		stops,
		steward: isSteward(viewer, collection.id)
	};
}
