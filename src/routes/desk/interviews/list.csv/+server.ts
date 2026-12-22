import { error } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { requireSteward } from '#lib/server/guards.ts';
import { interviewsCsv, listInterviews } from '#lib/server/interview-list.ts';
import type { RequestHandler } from './$types';

/** The list of interviews as a spreadsheet, for stewards. `names=0` leaves people out. */
export const GET: RequestHandler = async (event) => {
	const id = event.url.searchParams.get('c') ?? '';
	requireSteward(event, id);
	const collection = await one<{ slug: string }>(event.locals.db, 'SELECT slug FROM collection WHERE id = ?', [id]);
	if (!collection) error(404, 'We could not find that.');
	const names = event.url.searchParams.get('names') !== '0';
	return new Response(`\ufeff${interviewsCsv(await listInterviews(event.locals.db, id), names)}\r\n`, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${collection.slug}-interviews-${new Date().toISOString().slice(0, 10)}${names ? '' : '-no-names'}.csv"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
