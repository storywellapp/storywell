import { error, json } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { one, run } from '#lib/server/db.ts';
import { hasProof, isSha256 } from '#lib/server/files.ts';
import { addItems, type GatheringRow } from '#lib/server/gatherings.ts';
import { requireCleanWebCopy } from '#lib/server/scans.ts';
import { noteModelsOf } from '#lib/server/rooms.ts';
import { requireContributor } from '#lib/server/guards.ts';
import { attachFiles, createItem, incomingHashes, type IncomingFile } from '#lib/server/items.ts';
import { dateSort } from '#lib/shared/dates.ts';
import { isKind, isRights } from '#lib/shared/vocab.ts';
import type { RequestHandler } from './$types';

interface Incoming {
	collectionId: string;
	title: string;
	kind: string;
	date_text?: string;
	creator?: string;
	series?: string;
	rights?: string;
	rights_holder?: string;
	file?: IncomingFile;
	/** Several scans of one thing, in page order. */
	files?: IncomingFile[];
	/** For something that somebody else keeps: who that is, and where to see it. There is no file then. */
	source?: string;
	source_url?: string;
	/** The page of a gathering that it belongs on. */
	gathering?: string | null;
}

/**
 * Saves one uploaded file, or the pages of one thing, as a new draft. Something
 * another library or person keeps gets a record without a file. Drafts start
 * visible to stewards only.
 */
export const POST: RequestHandler = async (event) => {
	const body = (await event.request.json()) as Incoming;
	const viewer = requireContributor(event, body.collectionId);
	const db = event.locals.db;

	const files = body.files ?? (body.file ? [body.file] : []);
	const source = String(body.source ?? '').trim().slice(0, 500);
	const link = String(body.source_url ?? '').trim().slice(0, 800);
	const elsewhere = files.length === 0 && source !== '';
	if (elsewhere && !String(body.title ?? '').trim()) error(400, 'Say what it is.');
	if (link && !/^https?:\/\/\S+$/i.test(link)) error(400, 'The link must start with http:// or https://.');
	if ((files.length === 0 && !elsewhere) || files.length > 300 || files.some((file) => !file?.sha256)) error(400, 'Send between 1 and 300 files.');
	for (const sha of new Set(files.flatMap(incomingHashes))) {
		if (!isSha256(sha) || !(await hasProof(db, sha, `member:${viewer.memberId}`))) {
			error(400, 'That file has not arrived yet.');
		}
	}
	for (const file of files) if (file.web) await requireCleanWebCopy(event.locals.env, file.web.sha256);

	// Only stewards may learn that a file is already here.
	const duplicate = files.length && isSteward(viewer, body.collectionId)
		? await one<{ accession: string }>(
				db,
				`SELECT item.accession FROM file JOIN item ON item.id = file.item_id
				 WHERE file.sha256 = ? AND item.collection_id = ? AND file.role = 'original' LIMIT 1`,
				[files[0].sha256, body.collectionId]
			)
		: null;

	const dateText = String(body.date_text ?? '').slice(0, 120);
	const { id, accession } = await createItem(db, {
		collectionId: body.collectionId,
		createdBy: viewer.memberId,
		fields: {
			title: String(body.title ?? 'Untitled').slice(0, 300) || 'Untitled',
			kind: isKind(body.kind) ? body.kind : 'document',
			creator: String(body.creator ?? '').trim().slice(0, 300),
			series: String(body.series ?? '').trim().slice(0, 300),
			...(isRights(String(body.rights ?? '')) ? { rights: body.rights } : {}),
			rights_holder: String(body.rights_holder ?? '').trim().slice(0, 300),
			...(elsewhere ? { source, source_url: link } : {}),
			date_text: dateText,
			date_sort: dateSort(dateText)
		}
	});
	if (elsewhere) {
		await run(db, "UPDATE item SET file_access = 'none' WHERE id = ?", [id]);
	} else {
		await attachFiles(db, id, files);
		await noteModelsOf(event.locals.env, [id]);
	}
	await record(db, {
		actor: viewer,
		action: 'item.created',
		targetType: 'item',
		targetId: id,
		collectionId: body.collectionId,
		detail: { accession, ...(elsewhere ? {} : { sha256: files[0].sha256 }), ...(files.length > 1 ? { files: files.length } : {}) }
	});
	if (body.gathering && isSteward(viewer, body.collectionId)) {
		const gathering = await one<GatheringRow>(db, 'SELECT * FROM gathering WHERE id = ? AND collection_id = ?', [String(body.gathering), body.collectionId]);
		if (gathering) await addItems(db, viewer, gathering, [accession]);
	}
	return json({ id, accession, duplicateOf: duplicate?.accession ?? null });
};
