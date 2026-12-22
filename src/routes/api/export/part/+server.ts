import { error, json } from '@sveltejs/kit';
import { copyPage } from '#lib/server/copy.ts';
import { collectionFromToken } from '#lib/server/export.ts';
import type { RequestHandler } from './$types';

/** A few hundred rows of one list. A large archive would not fit in one answer. */
export const GET: RequestHandler = async ({ request, locals, url }) => {
	const collectionId = await collectionFromToken(request, locals.db);
	const after = Number(url.searchParams.get('after') ?? -1);
	const page = Number.isSafeInteger(after) ? await copyPage(locals.db, collectionId, url.searchParams.get('list') ?? '', after) : null;
	if (!page) error(404, 'We could not find that.');
	return json(page, { headers: { 'Cache-Control': 'no-store' } });
};
