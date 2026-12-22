import { error } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { one } from '#lib/server/db.ts';
import { hasRecentConfirmation, requireSteward } from '#lib/server/guards.ts';
import { collectionSpreadsheet } from '#lib/server/spreadsheet.ts';
import type { RequestHandler } from './$types';

/** The whole collection for its stewards, private fields and drafts included. */
export const GET: RequestHandler = async (event) => {
	const id = event.url.searchParams.get('c') ?? '';
	const viewer = requireSteward(event, id);
	if (!hasRecentConfirmation(event)) error(403, 'Please confirm with your passkey.');
	const collection = await one<{ slug: string }>(event.locals.db, 'SELECT slug FROM collection WHERE id = ?', [id]);
	if (!collection) error(404, 'We could not find that.');
	await record(event.locals.db, { actor: viewer, action: 'collection.spreadsheet_downloaded', targetType: 'collection', targetId: id, collectionId: id });
	return new Response(collectionSpreadsheet(event.locals.db, id), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${collection.slug}-for-stewards-${new Date().toISOString().slice(0, 10)}.csv"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
