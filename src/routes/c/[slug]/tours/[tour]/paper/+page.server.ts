import { qrPath } from '#lib/server/qr.ts';
import { loadTour } from '#lib/server/tours.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** The walk on paper, for a visitor without a phone. */
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const data = await loadTour(locals.db, locals.viewer, params.slug, params.tour);
	const address = `${url.origin}/c/${params.slug}/tours/${params.tour}`;
	return inTheirLanguage({ locals, url }, { ...data, address, qr: qrPath(address) });
};
