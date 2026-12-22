import { collectionList } from '#lib/server/home.ts';
import type { PageServerLoad } from './$types';

/** Every collection, whatever the home page opens with. */
export const load: PageServerLoad = async ({ parent, locals }) => {
	const { collections } = await parent();
	return { list: await collectionList(locals.db, locals.viewer, collections) };
};
