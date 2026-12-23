import { browse } from '#lib/server/browse.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { guideIsPublic } from '#lib/server/finding-aids.ts';
import { waysIn } from '#lib/server/front.ts';
import { startingPoint } from '#lib/shared/starting-points.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const collection = await collectionBySlug(db, params.slug);
	const features = readFeatures(collection.features);
	const [found, guide, ways] = await Promise.all([
		browse(db, viewer, [collection.id], url.searchParams),
		guideIsPublic(db, collection.id),
		// Somebody who has chosen a kind, a subject or a year is already looking for something else.
		url.search ? [] : waysIn(db, viewer, { ...collection, features }, locals.t)
	]);
	return inTheirLanguage({ locals, url }, {
		collection: {
			slug: collection.slug,
			title: collection.title,
			summary: collection.summary,
			seriesWord: startingPoint(collection.kind).seriesWord
		},
		features,
		found,
		guide,
		ways
	});
};
