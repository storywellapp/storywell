import { json } from '@sveltejs/kit';
import { requireFile, saveWebCopy, type IncomingWebCopy } from '#lib/server/scans.ts';
import type { RequestHandler } from './$types';

/** Records the web-size copy of a picture that is already in the archive. */
export const POST: RequestHandler = async (event) => {
	const { viewer, item, file } = await requireFile(event, event.params.id);
	const body = (await event.request.json()) as IncomingWebCopy;
	return json(await saveWebCopy(event.locals.env, viewer, item, file, body));
};
