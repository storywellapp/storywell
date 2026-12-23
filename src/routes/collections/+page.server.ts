import { collectionCards } from '#lib/server/front.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** Every collection, whatever the home page opens with. */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { collections } = await parent();
	return inTheirLanguage({ locals, url }, { cards: await collectionCards(locals.db, locals.viewer, collections) });
};
