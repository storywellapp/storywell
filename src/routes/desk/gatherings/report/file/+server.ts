import { requireFeature } from '#lib/server/features.ts';
import { askedFor, gatheringReport, reportCsv } from '#lib/server/gathering-report.ts';
import { requireSteward } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const collectionId = event.url.searchParams.get('collection') ?? '';
	const viewer = requireSteward(event, collectionId);
	await requireFeature(event.locals.db, collectionId, 'gatherings');
	const { gatherings } = await gatheringReport(event.locals.db, viewer, collectionId, askedFor(event.url));
	return new Response(reportCsv(gatherings), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="gatherings.csv"' } });
};
