import { publicRecords, toCsv } from '#lib/server/catalog.ts';
import { collectionBySlug } from '#lib/server/collections.ts';
import type { RequestHandler } from './$types';

/** The public catalogue as a spreadsheet, for anyone to reuse. */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const rows = await publicRecords(locals.db, collection.id);
	return new Response(toCsv(rows, url.origin), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${collection.slug}-catalog.csv"`
		}
	});
};
