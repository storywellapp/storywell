import { json } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { copyHeader } from '#lib/server/copy.ts';
import { collectionFromToken } from '#lib/server/export.ts';
import { COPY_TABLES } from '#lib/shared/copy/tables.ts';
import type { RequestHandler } from './$types';

/** The first page of a copy, and the names of the lists to ask for next. */
export const GET: RequestHandler = async ({ request, locals, url }) => {
	const collectionId = await collectionFromToken(request, locals.db);
	await record(locals.db, { action: 'export.manifest_read', collectionId });
	return json(
		{ ...(await copyHeader(locals.db, collectionId, locals.env.PUBLIC_ORIGIN || url.origin)), lists: COPY_TABLES.map((table) => table.key).filter((key) => key !== 'collection') },
		{ headers: { 'Cache-Control': 'no-store' } }
	);
};
