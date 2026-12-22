import { json } from '@sveltejs/kit';
import { publicCopy } from '#lib/server/copy.ts';
import { collectionFromToken } from '#lib/server/export.ts';
import type { RequestHandler } from './$types';

/** What any visitor can see. It takes a key all the same, because putting it together is a lot of work. */
export const GET: RequestHandler = async ({ request, locals, url }) => {
	const collectionId = await collectionFromToken(request, locals.db);
	return json(await publicCopy(locals.db, collectionId, locals.env.PUBLIC_ORIGIN || url.origin), { headers: { 'Cache-Control': 'no-store' } });
};
