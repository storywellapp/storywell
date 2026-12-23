import { error } from '@sveltejs/kit';
import { canSeeEntity, isSteward } from '#lib/server/access.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { all, one } from '#lib/server/db.ts';
import { exhibitItems } from '#lib/server/exhibits.ts';
import { blocksFor, itemFor, type StoryRow } from '#lib/server/stories.ts';
import { readEmbedSites } from '#lib/shared/embed.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).stories) error(404, 'We could not find that.');
	const story = await one<StoryRow>(locals.db, 'SELECT * FROM story WHERE collection_id = ? AND slug = ?', [collection.id, params.story]);
	if (!story || !canSeeEntity(locals.viewer, story)) error(404, 'We could not find that.');
	const [blocks, cover] = await Promise.all([
		blocksFor(locals.db, locals.viewer, story.id),
		itemFor(locals.db, locals.viewer, story.cover_item_id)
	]);
	// A quote with a time in it can be heard here, when this reader may hear the recording and there is no note to read first.
	const heard = blocks.flatMap((block) => (block.kind === 'quote' && block.at !== null && block.item && !block.item.noted ? [block.item.accession] : []));
	const media: Record<string, string> = {};
	if (heard.length) {
		const rows = await all<{ id: string; accession: string }>(locals.db, 'SELECT id, accession FROM item WHERE accession IN (SELECT value FROM json_each(?))', [JSON.stringify(heard)]);
		const items = await exhibitItems(locals.db, locals.viewer, rows.map((row) => row.id));
		for (const row of rows) {
			const found = items.get(row.id)?.media;
			if (found?.type === 'audio') media[row.accession] = found.id;
		}
	}
	return inTheirLanguage({ locals, url }, {
		media,
		collection: { slug: collection.slug, title: collection.title },
		story: { id: story.id, title: story.title, summary: story.summary, status: story.status, access: story.access, published_at: story.published_at },
		cover,
		blocks,
		shareable: story.status === 'published' && story.access === 'public' && readEmbedSites(collection.embed_sites).length > 0,
		steward: isSteward(locals.viewer, collection.id)
	});
};
