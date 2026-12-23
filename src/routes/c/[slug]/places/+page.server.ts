import { error } from '@sveltejs/kit';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { mapPage } from '#lib/server/map-page.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const features = readFeatures(collection.features);
	if (!features.places) error(404, 'We could not find that.');
	return mapPage(locals.db, locals.viewer, { id: collection.id, slug: collection.slug, title: collection.title, summary: collection.summary, features });
};
