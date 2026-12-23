import { entityClause, type Viewer } from './access.ts';
import { mapFor } from './basemap.ts';
import { all } from './db.ts';
import { frontTours, type Listed } from './front.ts';
import { oldMapsFor } from './old-maps.ts';
import { visiblePlaces, type PlaceRow } from './places.ts';
import { itemsFor } from './stories.ts';
import { streetsFor } from './streets.ts';
import type { shownPoint } from '../shared/geo.ts';

export interface PlaceCard {
	id: string;
	name: string;
	summary: string;
	status: PlaceRow['status'];
	point: ReturnType<typeof shownPoint>;
	/** How many records from here this reader may see. */
	items: number;
	picture: { id: string; alt: string } | null;
}

/** Everything the map of one collection shows: its places with a picture from each, its walks, and the streets. */
export async function mapPage(db: D1Database, viewer: Viewer, collection: Listed) {
	const places = await visiblePlaces(db, viewer, collection.id);
	const tour = entityClause(viewer, 'tour');
	const [links, streets, source, overlays, tours, drafts] = await Promise.all([
		all<{ item_id: string; place_id: string }>(db, 'SELECT item_id, place_id FROM item_place WHERE place_id IN (SELECT value FROM json_each(?))', [JSON.stringify(places.map(({ id }) => id))]),
		streetsFor(db, collection.id),
		mapFor(db, viewer, collection.id),
		oldMapsFor(db, viewer, { collectionId: collection.id, tourId: null }),
		frontTours(db, viewer, [collection], 12),
		all<{ slug: string; title: string }>(db, `SELECT slug, title FROM tour WHERE collection_id = ? AND status != 'published' AND ${tour.sql} ORDER BY title`, [collection.id, ...tour.params])
	]);
	const items = await itemsFor(db, viewer, links.map((link) => link.item_id));
	const cards: PlaceCard[] = places.map((place) => {
		const mine = links.filter((link) => link.place_id === place.id).flatMap((link) => items.get(link.item_id) ?? []);
		const shown = mine.find((item) => item.thumb);
		return { ...place, items: mine.length, picture: shown?.thumb ? { id: shown.thumb, alt: shown.alt } : null };
	});
	return { collection: { slug: collection.slug, title: collection.title }, places: cards, streets, map: { source, overlays }, tours, drafts };
}
export type MapPage = Awaited<ReturnType<typeof mapPage>>;
