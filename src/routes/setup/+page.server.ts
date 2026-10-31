import { redirect } from '@sveltejs/kit';
import { memberCount } from '#lib/server/site.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if ((await memberCount(locals.db)) > 0) redirect(303, '/');
	return { suggestedKey: url.searchParams.get('key') ?? '', hasKey: Boolean(locals.env.SETUP_KEY) };
};
