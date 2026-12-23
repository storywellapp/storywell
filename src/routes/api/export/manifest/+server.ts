import { json } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { wholeCopy } from '#lib/server/copy.ts';
import { collectionFromToken } from '#lib/server/export.ts';
import { allFiles } from '#lib/shared/copy/tables.ts';
import type { RequestHandler } from './$types';

/** Everything at once, for a storywell.mjs that somebody downloaded before copies came in parts. */
export const GET: RequestHandler = async ({ request, locals, url }) => {
	const collectionId = await collectionFromToken(request, locals.db);
	const copy = await wholeCopy(locals.db, collectionId, locals.env.PUBLIC_ORIGIN || url.origin);
	await record(locals.db, { action: 'export.manifest_read', collectionId });
	return json({ ...copy, files: allFiles(copy) }, { headers: { 'Cache-Control': 'no-store' } });
};
