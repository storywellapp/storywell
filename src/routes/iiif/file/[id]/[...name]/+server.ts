import { error } from '@sveltejs/kit';
import { streamBlob } from '#lib/server/files.ts';
import { fileForAnySite } from '#lib/server/public-files.ts';
import type { RequestHandler } from './$types';

/**
 * The bytes behind a manifest. Being signed in here changes nothing, because
 * the page asking may belong to anyone.
 */
export const GET: RequestHandler = async ({ locals, params, request, url }) => {
	const file = await fileForAnySite(locals.env, params.id, url.searchParams.get('size') === 'web');
	if (!file) error(404, 'We could not find that.');
	const response = await streamBlob(locals.env, file, request, false);
	response.headers.set('Access-Control-Allow-Origin', '*');
	response.headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
	return response;
};
