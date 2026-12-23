import { redirect } from '@sveltejs/kit';
import { loadTour } from '#lib/server/tours.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** The whole walk on one page, so that it goes on working where the signal does not. */
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const data = await loadTour(locals.db, locals.viewer, params.slug, params.tour);
	if (!data.stops.length || data.tour.travel === 'anywhere') redirect(302, `/c/${params.slug}/tours/${params.tour}`);
	return inTheirLanguage({ locals, url }, data);
};
