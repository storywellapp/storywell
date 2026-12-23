import { error, json } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import { requireOwner } from '#lib/server/guards.ts';
import { cancelRestore, finishRestore, openRestore, proofOwner, releaseRows, restoreRows, restoreSearch, sameCopy } from '#lib/server/restore.ts';
import type { Row } from '#lib/shared/copy/tables.ts';
import type { RequestHandler } from './$types';

const find = async (event: Parameters<RequestHandler>[0]) => {
	const viewer = requireOwner(event);
	const restore = await openRestore(event.locals.db, viewer, event.params.id);
	if (!restore) error(404, 'We could not find that.');
	return { viewer, restore, db: event.locals.db };
};

/** Which files have arrived, so that a copy that was cut short goes on where it stopped. */
export const GET: RequestHandler = async (event) => {
	const { db, restore } = await find(event);
	const files = await all<{ sha256: string }>(db, 'SELECT sha256 FROM upload_proof WHERE owner = ?', [proofOwner(restore.id)]);
	return json({ files: files.map((file) => file.sha256) }, { headers: { 'Cache-Control': 'no-store' } });
};

/** One step. Each can be sent twice without doing harm. */
export const POST: RequestHandler = async (event) => {
	const { db, viewer, restore } = await find(event);
	const body = (await event.request.json()) as { step?: string; list?: string; rows?: Row[]; after?: string; left?: number; made?: string };
	if (!sameCopy(restore, body.made)) error(409, 'This is a different copy of the same collection. Choose the one you began with, or take out what has arrived and start again.');
	const rows = Array.isArray(body.rows) ? body.rows.slice(0, 1000) : [];
	if (body.step === 'rows') {
		const arrived = await restoreRows(db, restore, String(body.list ?? ''), rows);
		if (!arrived) error(400, 'This list is not part of a copy.');
		return json(arrived);
	}
	if (body.step === 'search') return json({ next: await restoreSearch(db, restore, String(body.after ?? '')) });
	if (body.step === 'release') {
		if (!(await releaseRows(db, restore, String(body.list ?? ''), rows))) error(400, 'This list is not part of a copy.');
		return json({ ok: true });
	}
	if (body.step === 'finish') {
		await finishRestore(db, viewer, restore, Number(body.left) || 0);
		return json({ collection: restore.collection_id });
	}
	error(400, 'Unknown step.');
};

export const DELETE: RequestHandler = async (event) => {
	const { db, viewer, restore } = await find(event);
	await cancelRestore(db, viewer, restore);
	return json({ ok: true });
};
