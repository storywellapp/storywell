import { listExhibits } from '#lib/server/exhibits.ts';
import { countItems, listItems } from '#lib/server/items.ts';
import { redirect } from '@sveltejs/kit';
import { collectionList } from '#lib/server/home.ts';
import { frontAddress } from '#lib/server/look.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { collections } = await parent();
	const { front } = locals.site;
	// If the chosen exhibit is no longer public, the home page goes back to the wall.
	const exhibit = await frontAddress(locals.db, front);
	if (exhibit) redirect(307, exhibit);
	if (front === 'collections') {
		return { sections: [], list: await collectionList(locals.db, locals.viewer, collections) };
	}
	const sections = await Promise.all(
		collections.map(async (collection) => ({
			...collection,
			count: await countItems(locals.db, locals.viewer, collection.id),
			exhibits: await listExhibits(locals.db, locals.viewer, collection, { published: true, limit: 3 }),
			items: await listItems(locals.db, locals.viewer, {
				collectionId: collection.id,
				order: 'added',
				limit: collections.length === 1 ? 24 : 6
			})
		}))
	);
	// Visitors see only collections with something to show.
	const steward = locals.viewer.steward;
	return { list: null, sections: sections.filter((section) => section.count > 0 || steward.includes(section.id)) };
};
