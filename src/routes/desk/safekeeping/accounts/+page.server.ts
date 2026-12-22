import { error } from '@sveltejs/kit';
import { readAccounts, saveAccounts } from '#lib/server/accounts.ts';
import { record } from '#lib/server/audit.ts';
import { requireMember } from '#lib/server/guards.ts';
import type { RequestEvent } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

/** Any steward, and the owner. The accounts belong to the whole installation. */
function requireKeeper(event: RequestEvent) {
	const viewer = requireMember(event);
	if (!viewer.isOwner && viewer.steward.length === 0) error(404, 'We could not find that.');
	return viewer;
}

export const load: PageServerLoad = async (event) => {
	requireKeeper(event);
	return { accounts: await readAccounts(event.locals.db), address: event.url.host };
};

export const actions: Actions = {
	save: async (event) => {
		const viewer = requireKeeper(event);
		await saveAccounts(event.locals.db, await event.request.formData());
		await record(event.locals.db, { actor: viewer, action: 'accounts.written_down' });
		return { saved: true };
	}
};
