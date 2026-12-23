import { loadTour } from '#lib/server/tours.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => inTheirLanguage({ locals, url }, await loadTour(locals.db, locals.viewer, params.slug, params.tour));
