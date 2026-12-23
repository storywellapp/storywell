import { browse } from '#lib/server/browse.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { guideIsPublic } from '#lib/server/finding-aids.ts';
import { startingPoint } from '#lib/shared/starting-points.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const collection = await collectionBySlug(db, params.slug);
	const [found, guide] = await Promise.all([browse(db, viewer, [collection.id], url.searchParams), guideIsPublic(db, collection.id)]);
	return {
		collection: {
			slug: collection.slug,
			title: collection.title,
			summary: collection.summary,
			seriesWord: startingPoint(collection.kind).seriesWord
		},
		features: readFeatures(collection.features),
		found,
		guide
	};
};
