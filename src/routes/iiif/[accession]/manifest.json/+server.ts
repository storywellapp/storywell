import { iiifJson, itemManifest } from '#lib/server/iiif.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, url }) =>
	iiifJson(await itemManifest(locals.env, params.accession, { origin: url.origin, archive: locals.site.name }));
