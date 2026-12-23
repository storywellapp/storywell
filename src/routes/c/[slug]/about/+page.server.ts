import { collectionBySlug } from '#lib/server/collections.ts';
import { guideIsPublic } from '#lib/server/finding-aids.ts';
import { startingPoint } from '#lib/shared/starting-points.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	return inTheirLanguage({ locals, url }, {
		guide: await guideIsPublic(locals.db, collection.id),
		collection: {
			slug: collection.slug,
			title: collection.title,
			summary: collection.summary,
			statement: collection.statement,
			language_note: collection.language_note,
			answers_to: collection.answers_to,
			collects: collection.collects,
			declines: collection.declines,
			decides: collection.decides,
			keepers: startingPoint(collection.kind).keepers,
			second_review: collection.second_review === 1
		}
	});
};
