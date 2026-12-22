import { redirect } from '@sveltejs/kit';
import { listInterviews } from '#lib/server/interview-list.ts';
import { standing, totals, type Waiting } from '#lib/shared/standing.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	// The list names narrators, some of whom are still deciding. It is for stewards.
	if (!active || !isSteward) redirect(303, '/desk');
	const rows = await listInterviews(locals.db, active.id);
	const wanted = url.searchParams.get('waiting');
	const list = rows.map((row) => ({ ...row, ...standing(row) }));
	const count = (waiting: Waiting) => list.filter((row) => row.waiting === waiting).length;
	return {
		interviews: ['stewards', 'narrator', 'second'].includes(wanted ?? '') ? list.filter((row) => row.waiting === wanted) : list,
		waiting: wanted ?? '',
		counts: { all: list.length, stewards: count('stewards'), narrator: count('narrator'), second: count('second') },
		totals: totals(rows)
	};
};
