import { json } from '@sveltejs/kit';
import { suggestPlaces } from '#lib/server/decisions.ts';
import { requireSteward } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

/** Asks where some columns of a spreadsheet might go. Nothing is saved. */
export const POST: RequestHandler = async (event) => {
	const input = (await event.request.json()) as { collectionId?: unknown; columns?: unknown };
	const collectionId = String(input.collectionId ?? '');
	const viewer = requireSteward(event, collectionId);
	const columns = (Array.isArray(input.columns) ? input.columns : []).map((one: { heading?: unknown; samples?: unknown }) => ({
		heading: String(one?.heading ?? ''),
		samples: (Array.isArray(one?.samples) ? one.samples : []).slice(0, 3).map(String)
	}));
	return json({ places: await suggestPlaces(event.locals.env, viewer, collectionId, columns) });
};
