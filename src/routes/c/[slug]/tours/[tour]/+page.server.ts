import { loadTour } from '#lib/server/tours.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => loadTour(locals.db, locals.viewer, params.slug, params.tour);
