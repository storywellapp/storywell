import { error } from '@sveltejs/kit';
import { loadTour } from '#lib/server/tours.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const data = await loadTour(locals.db, locals.viewer, params.slug, params.tour);
	const n = Number(params.n);
	const stop = data.stops.find((s) => s.n === n);
	if (!stop) error(404, 'We could not find that.');
	return inTheirLanguage({ locals, url }, { ...data, stop });
};
