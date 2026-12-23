import { frontStories } from '#lib/server/front.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { collections } = await parent();
	return { stories: await frontStories(locals.db, locals.viewer, collections, 200) };
};
