import { recordings } from '#lib/server/front.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** Interviews, music and other sound and film, each with a sentence to start from when there is one. */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { collections } = await parent();
	return inTheirLanguage({ locals, url }, { recordings: await recordings(locals.db, locals.viewer, collections) });
};
