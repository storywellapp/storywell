import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { mapFor } from '#lib/server/basemap.ts';
import { collectionBySlug } from '#lib/server/collections.ts';
import { exhibitFor, findExhibit } from '#lib/server/exhibits.ts';
import { readEmbedSites } from '#lib/shared/embed.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const row = await findExhibit(locals.db, locals.viewer, params.exhibit, collection);
	if (!row) error(404, 'We could not find that.');
	return inTheirLanguage({ locals, url }, {
		exhibit: await exhibitFor(locals.db, locals.viewer, row, collection),
		source: await mapFor(locals.db, locals.viewer, collection.id),
		status: row.status,
		open: row.status === 'published' && row.access === 'public',
		shareable: row.status === 'published' && row.access === 'public' && readEmbedSites(collection.embed_sites).length > 0,
		/** Stewards see material that visitors do not, so the page tells them so. */
		editId: isSteward(locals.viewer, collection.id) ? row.id : null
	});
};
