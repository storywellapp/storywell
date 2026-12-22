import { error, json } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import { isSha256 } from '#lib/server/files.ts';
import { hasRecentConfirmation, requireSteward } from '#lib/server/guards.ts';
import {
	addImportFiles,
	addRows,
	fillRows,
	findExisting,
	finishImport,
	importItems,
	ImportProblem,
	isImportId,
	loadImport,
	startImport,
	undoSome,
	type NewField
} from '#lib/server/imports.ts';
import { incomingHashes, type IncomingFile } from '#lib/server/items.ts';
import { requireCleanWebCopy } from '#lib/server/scans.ts';
import { MOST_ROWS, type SentRow } from '#lib/shared/import.ts';
import type { RequestHandler } from './$types';

type Incoming = { importId: string } & (
	| { step: 'check'; collectionId: string; numbers: string[]; accessions: string[] }
	| { step: 'start'; collectionId: string; name: string; total: number; sheet: string; mapping: unknown; newFields: NewField[] }
	| { step: 'rows'; rows: SentRow[] }
	| { step: 'fill'; rows: SentRow[]; published: boolean }
	| { step: 'finish'; filled: number }
	| { step: 'files'; itemId: string; files: IncomingFile[] }
	| { step: 'undo' }
);

/** Every step may be sent again after a dropped connection, and does nothing twice. Stewards only. */
export const POST: RequestHandler = async (event) => {
	const body = (await event.request.json()) as Incoming;
	const { db, env } = event.locals;
	if (!isImportId(body.importId)) error(400, 'That import is not valid.');
	try {
		if (body.step === 'check') {
			requireSteward(event, body.collectionId);
			return json({ existing: await findExisting(db, body.collectionId, body.numbers.map(String), body.accessions.map(String), body.importId) });
		}
		if (body.step === 'start') {
			const viewer = requireSteward(event, body.collectionId);
			if (!(body.total > 0 && body.total <= MOST_ROWS)) error(400, `One sheet can hold ${MOST_ROWS.toLocaleString('en-US')} rows at most.`);
			if (JSON.stringify(body.mapping).length > 200_000) error(400, 'This sheet has too many columns.');
			const fields = await startImport(db, viewer, {
				id: body.importId,
				collectionId: body.collectionId,
				name: String(body.name),
				total: body.total,
				sheet: isSha256(String(body.sheet)) ? body.sheet : '',
				mapping: body.mapping,
				newFields: body.newFields
			});
			return json({ fields });
		}

		const batch = await loadImport(db, event.locals.viewer, body.importId);
		if (!batch) error(404, 'We could not find that import.');
		const viewer = requireSteward(event, batch.collection_id);
		if (body.step === 'rows') return json(await addRows(db, viewer, batch, body.rows));
		if (body.step === 'fill') return json(await fillRows(db, viewer, batch, body.rows, body.published === true));
		if (body.step === 'finish') {
			await finishImport(db, viewer, batch, Math.max(0, Number(body.filled) || 0));
			return json({ ok: true });
		}
		if (body.step === 'undo') {
			if (!hasRecentConfirmation(event)) error(403, 'Please confirm with your passkey.');
			return json(await undoSome(env, viewer, batch));
		}
		if (body.step === 'files') {
			const files = body.files.slice(0, 10);
			const shas = files.flatMap(incomingHashes);
			const proven = await all<{ sha256: string }>(db, 'SELECT sha256 FROM upload_proof WHERE owner = ? AND sha256 IN (SELECT value FROM json_each(?))', [
				`member:${viewer.memberId}`,
				JSON.stringify(shas)
			]);
			const arrived = new Set(proven.map((row) => row.sha256));
			if (!shas.every((sha) => isSha256(sha) && arrived.has(sha))) error(400, 'That file has not arrived yet.');
			for (const file of files) if (file.web) await requireCleanWebCopy(env, file.web.sha256);
			return json(await addImportFiles(db, viewer, batch, String(body.itemId), files));
		}
	} catch (problem) {
		if (problem instanceof ImportProblem) error(409, problem.message);
		// The page waits a moment and sends the same rows again, which are then read afresh.
		if (String(problem).includes('malformed JSON')) error(503, 'An item changed while it was being saved, so nothing in this group was. Please try again.');
		throw problem;
	}
	error(400, 'Unknown step.');
};

/** The items of one import, for matching a folder of scans to them. */
export const GET: RequestHandler = async (event) => {
	const id = event.url.searchParams.get('id');
	const batch = isImportId(id) ? await loadImport(event.locals.db, event.locals.viewer, id) : null;
	if (!batch) error(404, 'We could not find that import.');
	return json({ items: await importItems(event.locals.db, batch) });
};
