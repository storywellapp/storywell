import { error } from '@sveltejs/kit';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { listExhibits } from '#lib/server/exhibits.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).exhibits) error(404, 'We could not find that.');
	return inTheirLanguage({ locals, url }, {
		collection: { slug: collection.slug, title: collection.title },
		exhibits: await listExhibits(locals.db, locals.viewer, collection)
	});
};
