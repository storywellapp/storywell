import { error } from '@sveltejs/kit';
import { canSeeEntity, isSteward } from '#lib/server/access.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { one } from '#lib/server/db.ts';
import { blocksFor, itemFor, type StoryRow } from '#lib/server/stories.ts';
import { readEmbedSites } from '#lib/shared/embed.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).stories) error(404, 'We could not find that.');
	const story = await one<StoryRow>(locals.db, 'SELECT * FROM story WHERE collection_id = ? AND slug = ?', [collection.id, params.story]);
	if (!story || !canSeeEntity(locals.viewer, story)) error(404, 'We could not find that.');
	const [blocks, cover] = await Promise.all([
		blocksFor(locals.db, locals.viewer, story.id),
		itemFor(locals.db, locals.viewer, story.cover_item_id)
	]);
	return {
		collection: { slug: collection.slug, title: collection.title },
		story: { id: story.id, title: story.title, summary: story.summary, status: story.status, access: story.access, published_at: story.published_at },
		cover,
		blocks,
		shareable: story.status === 'published' && story.access === 'public' && readEmbedSites(collection.embed_sites).length > 0,
		steward: isSteward(locals.viewer, collection.id)
	};
};
