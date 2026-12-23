import { recordings } from '#lib/server/front.ts';
import type { PageServerLoad } from './$types';

/** Interviews, music and other sound and film, each with a sentence to start from when there is one. */
export const load: PageServerLoad = async ({ parent, locals }) => {
	const { collections } = await parent();
	return { recordings: await recordings(locals.db, locals.viewer, collections) };
};
