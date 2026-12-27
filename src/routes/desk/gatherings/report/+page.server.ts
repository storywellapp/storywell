import { redirect } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import { requireFeature } from '#lib/server/features.ts';
import { askedFor, gatheringReport } from '#lib/server/gathering-report.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) redirect(303, '/desk');
	await requireFeature(locals.db, active.id, 'gatherings');
	const asked = askedFor(url);
	const [report, series] = await Promise.all([
		gatheringReport(locals.db, locals.viewer, active.id, asked),
		all<{ series: string }>(locals.db, "SELECT DISTINCT series FROM gathering WHERE collection_id = ? AND series != '' ORDER BY series LIMIT 300", [active.id])
	]);
	return { ...report, asked: { reader: report.reader, from: url.searchParams.get('from') ?? '', to: url.searchParams.get('to') ?? '', series: asked.series ?? '' }, series: series.map((row) => row.series) };
};
