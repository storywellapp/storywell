import { collectionCards } from '#lib/server/front.ts';
import type { PageServerLoad } from './$types';

/** Every collection, whatever the home page opens with. */
export const load: PageServerLoad = async ({ parent, locals }) => {
	const { collections } = await parent();
	return { cards: await collectionCards(locals.db, locals.viewer, collections) };
};
