import { exhibitList, iiifJson } from '#lib/server/iiif.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, url }) =>
	iiifJson(await exhibitList(locals.db, params.slug, params.exhibit, { origin: url.origin, archive: locals.site.name }));
