import { error, json } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { requireFeature } from '#lib/server/features.ts';
import { requireSteward } from '#lib/server/guards.ts';
import type { TourRow } from '#lib/server/places.ts';
import { saveRoute } from '#lib/server/routes.ts';
import type { RequestHandler } from './$types';

/** Keeps the way from stop to stop. It was found in the steward's own browser, on the map the archive keeps. */
export const POST: RequestHandler = async (event) => {
	const { db } = event.locals;
	const tour = await one<TourRow>(db, 'SELECT * FROM tour WHERE id = ?', [event.params.tour]);
	if (!tour) error(404, 'We could not find that.');
	const viewer = requireSteward(event, tour.collection_id);
	await requireFeature(db, tour.collection_id, 'places');
	const { legs } = (await event.request.json().catch(() => ({}))) as { legs?: unknown };
	const result = await saveRoute(db, viewer, tour, legs);
	return json(result, { status: result.ok ? 200 : 400 });
};
