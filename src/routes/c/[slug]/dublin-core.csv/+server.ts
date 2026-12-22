import { dublinCoreRows } from '#lib/server/catalog-dc.ts';
import { collectionBySlug } from '#lib/server/collections.ts';
import { dublinCoreCsv } from '#lib/shared/dublin-core.js';
import type { RequestHandler } from './$types';

/** The public catalog with the headings libraries share. Omeka S reads it as it is. */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	return new Response(dublinCoreCsv(await dublinCoreRows(locals.db, collection, url.origin)), {
		headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${collection.slug}-dublin-core.csv"` }
	});
};
