import { error } from '@sveltejs/kit';
import { serveMap } from '#lib/server/basemap.ts';
import { parseRange } from '#lib/server/files.ts';
import type { RequestHandler } from './$types';

/** Today's streets under a map, from this archive's own storage. */
export const GET: RequestHandler = async ({ locals, params, request }) =>
	(await serveMap(locals.env, locals.viewer, params.id, (size) => parseRange(request.headers.get('range'), size))) ?? error(404, 'We could not find that.');
