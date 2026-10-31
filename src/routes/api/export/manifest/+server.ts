import { json } from '@sveltejs/kit';
import { buildManifest, collectionFromToken } from '#lib/server/export.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, locals }) => {
	const collectionId = await collectionFromToken(request, locals.db);
	return json(await buildManifest(locals.db, collectionId), { headers: { 'Cache-Control': 'no-store' } });
};
