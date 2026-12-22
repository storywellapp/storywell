import { json } from '@sveltejs/kit';
import { requireFile, saveStill } from '#lib/server/scans.ts';
import type { RequestHandler } from './$types';

/** Records which side of a scanned object is its front, and the still picture made of it. */
export const POST: RequestHandler = async (event) => {
	const { viewer, item, file } = await requireFile(event, event.params.id);
	return json(await saveStill(event.locals.env, viewer, item, file, (await event.request.json()) as { facing?: unknown; sha256?: unknown }));
};
