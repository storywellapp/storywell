import { error } from '@sveltejs/kit';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { frontStories } from '#lib/server/front.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const features = readFeatures(collection.features);
	if (!features.stories) error(404, 'We could not find that.');
	return { collection: { slug: collection.slug, title: collection.title }, stories: await frontStories(locals.db, locals.viewer, [{ ...collection, features }], 200, true) };
};
