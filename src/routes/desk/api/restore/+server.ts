import { error, json } from '@sveltejs/kit';
import { hasRecentConfirmation, requireOwner } from '#lib/server/guards.ts';
import { startRestore, type Start } from '#lib/server/restore.ts';
import type { RequestHandler } from './$types';

/** Begins to bring a copy in. Only the owner may add a whole collection. */
export const POST: RequestHandler = async (event) => {
	const viewer = requireOwner(event);
	if (!hasRecentConfirmation(event)) error(403, 'Please confirm with your passkey.');
	const started = await startRestore(event.locals.db, viewer, (await event.request.json()) as Start);
	if ('problem' in started) error(409, started.problem);
	return json(started);
};
