import { error, json } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { requireFeature } from '#lib/server/features.ts';
import { requireSteward } from '#lib/server/guards.ts';
import { keepStreets } from '#lib/server/streets.ts';
import type { RequestHandler } from './$types';

/** Keeps the plain drawing of a map, made in the browser of the steward who got the map. */
export const POST: RequestHandler = async (event) => {
	const { db } = event.locals;
	const map = await one<{ collection_id: string; tour_id: string | null; points: string; box: string }>(db, 'SELECT collection_id, tour_id, points, box FROM base_map WHERE id = ?', [event.params.id]);
	if (!map) error(404, 'We could not find that.');
	const viewer = requireSteward(event, map.collection_id);
	await requireFeature(db, map.collection_id, 'places');
	const ok = await keepStreets(db, viewer, map, await event.request.json().catch(() => null));
	return json({ ok }, { status: ok ? 200 : 400 });
};
