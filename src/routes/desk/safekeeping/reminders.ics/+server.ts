import { error } from '@sveltejs/kit';
import { readAccounts } from '#lib/server/accounts.ts';
import { requireMember } from '#lib/server/guards.ts';
import { loadSite } from '#lib/server/site.ts';
import { calendar, reminders } from '#lib/shared/accounts.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const viewer = requireMember(event);
	if (!viewer.isOwner && viewer.steward.length === 0) error(404, 'We could not find that.');
	const [site, accounts] = await Promise.all([loadSite(event.locals.db), readAccounts(event.locals.db)]);
	return new Response(calendar(reminders(accounts, site.name, event.url.origin), event.url.host), {
		headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="archive-reminders.ics"', 'Cache-Control': 'no-store' }
	});
};
