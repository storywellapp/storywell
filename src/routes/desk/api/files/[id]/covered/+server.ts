import { error, json } from '@sveltejs/kit';
import { hasRecentConfirmation, requireSteward } from '#lib/server/guards.ts';
import { keepOnlyCovered, removeCovered, requireFile, saveCovered } from '#lib/server/scans.ts';
import type { RequestHandler } from './$types';

/** Visitors get the copy with covers. The original stays with the stewards. */
export const POST: RequestHandler = async (event) => {
	const { viewer, item, file } = await requireFile(event, event.params.id);
	if (!file.mime.startsWith('image/')) error(400, 'That file is not a picture.');
	return json(await saveCovered(event.locals.env, viewer, item, file, (await event.request.json()) as { sha256?: string; thumbSha256?: string }));
};

/** Visitors get the picture itself again, once a second steward has looked. */
export const DELETE: RequestHandler = async (event) => {
	const { viewer, item, file } = await requireFile(event, event.params.id);
	if (!file.mime.startsWith('image/')) error(400, 'That file is not a picture.');
	return json(await removeCovered(event.locals.env, viewer, item, file));
};

/** The original is deleted for good, and the covered picture takes its place. */
export const PUT: RequestHandler = async (event) => {
	const { item, file } = await requireFile(event, event.params.id);
	const viewer = requireSteward(event, item.collection_id);
	if (!file.mime.startsWith('image/')) error(400, 'That file is not a picture.');
	if (!hasRecentConfirmation(event)) error(403, 'Please confirm with your passkey.');
	const problem = await keepOnlyCovered(event.locals.env, viewer, item, file);
	if (problem) error(409, problem);
	return json({ kept: true });
};
