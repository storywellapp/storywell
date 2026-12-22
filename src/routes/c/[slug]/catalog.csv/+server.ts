import { publicRecords, toCsv } from '#lib/server/catalog.ts';
import { publicFieldsOf } from '#lib/server/fields.ts';
import { collectionBySlug } from '#lib/server/collections.ts';
import type { RequestHandler } from './$types';

/** The public catalog as a spreadsheet, for anyone to reuse. */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const [rows, own] = await Promise.all([publicRecords(locals.db, collection.id), publicFieldsOf(locals.db, collection.id)]);
	return new Response(toCsv(rows, url.origin, own), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${collection.slug}-catalog.csv"`
		}
	});
};
