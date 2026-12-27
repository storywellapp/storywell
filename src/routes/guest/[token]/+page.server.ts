import { fail, redirect } from '@sveltejs/kit';
import { findGuestLink, openGuestLink } from '#lib/server/guests.ts';
import { limitStrict } from '#lib/server/guards.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const link = await findGuestLink(locals.db, params.token);
	return { link: link && { label: link.label, circle: link.circle, description: link.description, collection: link.collection, ends_at: link.ends_at } };
};

/** Opened with a press, because mail programs and chat apps open every link they see. */
export const actions: Actions = {
	default: async (event) => {
		await limitStrict(event, 'guest');
		if (!(await openGuestLink(event, event.params.token))) return fail(410, { ended: true });
		redirect(303, '/shared');
	}
};
