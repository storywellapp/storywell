import { collectionFromToken, exportFile } from '#lib/server/export.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ request, locals, params }) => {
	const collectionId = await collectionFromToken(request, locals.db);
	return exportFile(locals.env, collectionId, params.sha256);
};
