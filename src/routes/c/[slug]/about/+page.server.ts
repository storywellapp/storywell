import { collectionBySlug } from '#lib/server/collections.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	return {
		collection: {
			slug: collection.slug,
			title: collection.title,
			summary: collection.summary,
			statement: collection.statement,
			language_note: collection.language_note,
			second_review: collection.second_review === 1
		}
	};
};
