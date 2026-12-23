import { error, json } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { requireFeature } from '#lib/server/features.ts';
import { limitStrict, requireSteward } from '#lib/server/guards.ts';
import type { TourRow } from '#lib/server/places.ts';
import { saveRoute, waysFor } from '#lib/server/routes.ts';
import type { RequestHandler } from './$types';

/** With `legs`, keeps the way. Without, gives the streets around the stops, so that the way can be found in the steward's own browser. */
export const POST: RequestHandler = async (event) => {
	const { db, env } = event.locals;
	const tour = await one<TourRow>(db, 'SELECT * FROM tour WHERE id = ?', [event.params.tour]);
	if (!tour) error(404, 'We could not find that.');
	const viewer = requireSteward(event, tour.collection_id);
	await requireFeature(db, tour.collection_id, 'places');
	const sent = (await event.request.json().catch(() => ({}))) as { legs?: unknown; again?: unknown };
	if (sent.legs !== undefined) {
		const result = await saveRoute(db, viewer, tour, sent.legs);
		return json(result, { status: result.ok ? 200 : 400 });
	}
	await limitStrict(event, 'streets');
	const found = await waysFor(env, db, viewer, tour, sent.again === true);
	return json(found, { status: 'reason' in found ? 400 : 200 });
};
