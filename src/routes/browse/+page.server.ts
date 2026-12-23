import { browse } from '#lib/server/browse.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** Everything this reader may see, from every collection that is listed. */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { collections } = await parent();
	return inTheirLanguage({ locals, url }, { found: await browse(locals.db, locals.viewer, collections.map((collection) => collection.id), url.searchParams) });
};
