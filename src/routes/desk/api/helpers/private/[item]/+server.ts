import { error, json } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { lookForPrivate } from '#lib/server/decisions.ts';
import { requireSteward } from '#lib/server/guards.ts';
import type { ItemRow } from '#lib/server/items.ts';
import type { RequestHandler } from './$types';

/** Marks sentences that may give away something private. What it marks goes to the steward who asked, and is kept nowhere. */
export const POST: RequestHandler = async (event) => {
	const item = await one<ItemRow>(event.locals.db, 'SELECT * FROM item WHERE id = ?', [event.params.item]);
	if (!item) error(404, 'We could not find that.');
	const viewer = requireSteward(event, item.collection_id);
	const input = (await event.request.json()) as { sure?: unknown; from?: unknown; version?: unknown };
	const from = Number(input.from ?? 0);
	if (!Number.isInteger(from) || from < 0) error(400, 'That is not a place to start.');
	return json(await lookForPrivate({ env: event.locals.env, viewer, item, steward: true }, String(input.sure ?? ''), from, String(input.version ?? '')));
};
