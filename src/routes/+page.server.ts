import { redirect } from '@sveltejs/kit';
import { loadFront } from '#lib/server/front.ts';
import { frontAddress } from '#lib/server/look.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { collections } = await parent();
	const { front, frontPage } = locals.site;
	// If the chosen exhibit is no longer public, the home page goes back to its own parts.
	const exhibit = await frontAddress(locals.db, front);
	if (exhibit) redirect(307, exhibit);
	return inTheirLanguage({ locals, url }, { front: await loadFront(locals.db, locals.viewer, frontPage, collections) });
};
