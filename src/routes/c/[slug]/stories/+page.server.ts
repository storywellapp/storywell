import { error } from '@sveltejs/kit';
import { entityClause } from '#lib/server/access.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { all } from '#lib/server/db.ts';
import { itemFor } from '#lib/server/stories.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).stories) error(404, 'We could not find that.');
	const access = entityClause(locals.viewer, 'story');
	const rows = await all<{ id: string; slug: string; title: string; summary: string; cover_item_id: string | null; status: string; published_at: number | null }>(
		locals.db,
		`SELECT id, slug, title, summary, cover_item_id, status, published_at FROM story
		 WHERE collection_id = ? AND ${access.sql} ORDER BY published_at IS NULL, published_at DESC, title`,
		[collection.id, ...access.params]
	);
	const cache = new Map();
	const stories = await Promise.all(
		rows.map(async (row) => ({ ...row, cover: await itemFor(locals.db, locals.viewer, row.cover_item_id, cache) }))
	);
	return { collection: { slug: collection.slug, title: collection.title }, stories };
};
