import { error } from '@sveltejs/kit';
import { collectionList, iiifJson } from '#lib/server/iiif.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (params.page && !/^[1-9]\d{0,5}$/.test(params.page)) error(404, 'We could not find that.');
	return iiifJson(await collectionList(locals.db, params.slug, params.page ? Number(params.page) : null, { origin: url.origin, archive: locals.site.name }));
};
