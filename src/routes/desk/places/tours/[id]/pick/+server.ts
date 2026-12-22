import { json } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { searchToPick } from '#lib/server/exhibits.ts';
import { deskTour, lookInsideItems } from '#lib/server/tour-desk.ts';
import type { RequestHandler } from './$types';

/** The item picker asks here as the steward types. With `item`, what is inside the one that was chosen. */
export const GET: RequestHandler = async (event) => {
	const { viewer, tour, db } = await deskTour(event);
	const query = event.url.searchParams;
	const chosen = query.get('item');
	if (chosen) {
		const item = await one<{ id: string }>(db, 'SELECT id FROM item WHERE collection_id = ? AND accession = ?', [tour.collection_id, chosen.slice(0, 40)]);
		return json((item && (await lookInsideItems(db, viewer, [item.id])).get(item.id)) ?? null);
	}
	return json(
		await searchToPick(db, tour, {
			q: (query.get('q') ?? '').slice(0, 200),
			only: (['pictures', 'recordings'] as const).find((only) => only === query.get('only')) ?? '',
			page: Math.min(1000, Math.max(0, Math.floor(Number(query.get('page'))) || 0))
		})
	);
};
