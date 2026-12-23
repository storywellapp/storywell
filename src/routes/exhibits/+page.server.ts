import { frontExhibitList } from '#lib/server/front.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { collections } = await parent();
	return inTheirLanguage({ locals, url }, { exhibits: await frontExhibitList(locals.db, locals.viewer, collections, 200) });
};
