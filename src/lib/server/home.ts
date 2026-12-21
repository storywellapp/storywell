import type { Viewer } from './access.ts';
import { countItems } from './items.ts';

interface Listed {
	id: string;
	slug: string;
	title: string;
	summary: string;
}

/** Visitors see only collections with something to show them. */
export async function collectionList(db: D1Database, viewer: Viewer, collections: Listed[]) {
	const counted = await Promise.all(
		collections.map(async ({ id, slug, title, summary }) => ({ id, slug, title, summary, count: await countItems(db, viewer, id) }))
	);
	return counted.filter((collection) => collection.count > 0 || viewer.steward.includes(collection.id));
}
