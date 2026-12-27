import { error, redirect } from '@sveltejs/kit';
import { guestCookieName, sharedWith } from '#lib/server/guests.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	// Without a circle there is nothing to show, and nothing to say about what others have.
	if (!locals.viewer.circles.length) error(404, 'We could not find that.');
	return { ...(await sharedWith(locals.db, locals.viewer)), guest: locals.viewer.guest ?? null };
};

export const actions: Actions = {
	leave: async ({ cookies, url }) => {
		cookies.delete(guestCookieName(url), { path: '/' });
		redirect(303, '/');
	}
};
