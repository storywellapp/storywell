import { stopAlerts, stopLinkWorks } from '#lib/server/alerts.ts';
import type { Actions, PageServerLoad } from './$types';

/** Opening the link changes nothing, because mail programs open links by themselves to check them. */
export const load: PageServerLoad = async ({ url, locals }) => ({ works: await stopLinkWorks(locals.db, url.searchParams.get('t') ?? '') });

export const actions: Actions = {
	default: async ({ url, locals }) => ({ stopped: await stopAlerts(locals.db, url.searchParams.get('t') ?? '') })
};
