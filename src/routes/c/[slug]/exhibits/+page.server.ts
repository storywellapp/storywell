import { error } from '@sveltejs/kit';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { listExhibits } from '#lib/server/exhibits.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).exhibits) error(404, 'We could not find that.');
	return {
		collection: { slug: collection.slug, title: collection.title },
		exhibits: await listExhibits(locals.db, locals.viewer, collection)
	};
};
