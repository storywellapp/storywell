import { error, json } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { requireSteward } from '#lib/server/guards.ts';
import { decide, suggest, type Decision } from '#lib/server/helpers.ts';
import type { ItemRow } from '#lib/server/items.ts';
import type { RequestHandler } from './$types';

/** Asks for suggestions, or carries out a steward's decision about one. */
export const POST: RequestHandler = async (event) => {
	const item = await one<ItemRow>(event.locals.db, 'SELECT * FROM item WHERE id = ?', [event.params.item]);
	if (!item) error(404, 'We could not find that.');
	const viewer = requireSteward(event, item.collection_id);
	const working = { env: event.locals.env, viewer, item, steward: true };
	const input = (await event.request.json()) as { sure?: unknown; id?: unknown; as?: unknown; words?: unknown };
	if (input.id === undefined) return json(await suggest(working, String(input.sure ?? '')));
	if (!['ignore', 'person', 'subject', 'place', 'date'].includes(String(input.as))) error(400, 'Choose what to do with it.');
	return json(await decide(working, String(input.id), input.as as Decision, String(input.words ?? '')));
};
