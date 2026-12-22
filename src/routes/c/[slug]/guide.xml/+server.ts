import { error } from '@sveltejs/kit';
import { collectionBySlug } from '#lib/server/collections.ts';
import { publicEad } from '#lib/server/finding-aids.ts';
import type { RequestHandler } from './$types';

/** The guide for the programs archives use, such as ArchivesSpace. The same file for everyone, stewards too. */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const xml = await publicEad(locals.db, collection, locals.site.name, url.origin);
	if (!xml) error(404, 'We could not find that.');
	return new Response(xml, {
		headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': `attachment; filename="${collection.slug}-guide.xml"` }
	});
};
