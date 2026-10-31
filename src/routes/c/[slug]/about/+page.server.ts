import { collectionBySlug } from '#lib/server/collections.ts';
import { all } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const stewards = await all<{ name: string }>(
		locals.db,
		`SELECT member.name FROM collection_role JOIN member ON member.id = collection_role.member_id
		 WHERE collection_role.collection_id = ? AND collection_role.role = 'steward' ORDER BY member.name`,
		[collection.id]
	);
	return {
		collection: {
			slug: collection.slug,
			title: collection.title,
			summary: collection.summary,
			statement: collection.statement,
			language_note: collection.language_note,
			second_review: collection.second_review === 1
		},
		stewards: stewards.map((s) => s.name)
	};
};
