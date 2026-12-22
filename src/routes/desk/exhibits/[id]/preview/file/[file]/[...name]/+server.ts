import { deskExhibit } from '#lib/server/exhibit-desk.ts';
import { audienceOf } from '#lib/server/exhibits.ts';
import { serveFile } from '#lib/server/files.ts';
import type { RequestHandler } from './$types';

/** Files for the preview, given out as they would be to the people the exhibit is for. */
export const GET: RequestHandler = async (event) => {
	const { exhibit } = await deskExhibit(event);
	return serveFile(event.locals.env, audienceOf(exhibit), event.params.file, event.request, false);
};
