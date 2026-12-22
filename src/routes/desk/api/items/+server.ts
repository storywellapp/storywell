import { error, json } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { one } from '#lib/server/db.ts';
import { hasProof, isSha256 } from '#lib/server/files.ts';
import { requireContributor } from '#lib/server/guards.ts';
import { attachFiles, createItem, type IncomingFile } from '#lib/server/items.ts';
import { dateSort } from '#lib/shared/dates.ts';
import { isKind } from '#lib/shared/vocab.ts';
import type { RequestHandler } from './$types';

interface Incoming {
	collectionId: string;
	title: string;
	kind: string;
	date_text?: string;
	creator?: string;
	series?: string;
	rights_holder?: string;
	file: IncomingFile;
}

/** Saves one uploaded file as a new draft. Drafts start visible to stewards only. */
export const POST: RequestHandler = async (event) => {
	const body = (await event.request.json()) as Incoming;
	const viewer = requireContributor(event, body.collectionId);
	const db = event.locals.db;

	for (const sha of [body.file?.sha256, body.file?.thumbSha256]) {
		if (!sha) continue;
		if (!isSha256(sha) || !(await hasProof(db, sha, `member:${viewer.memberId}`))) {
			error(400, 'That file has not arrived yet.');
		}
	}

	// Only stewards may learn that a file is already here.
	const duplicate = isSteward(viewer, body.collectionId)
		? await one<{ accession: string }>(
				db,
				`SELECT item.accession FROM file JOIN item ON item.id = file.item_id
				 WHERE file.sha256 = ? AND item.collection_id = ? AND file.role = 'original' LIMIT 1`,
				[body.file.sha256, body.collectionId]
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
			rights_holder: String(body.rights_holder ?? '').trim().slice(0, 300),
			date_text: dateText,
			date_sort: dateSort(dateText)
		}
	});
	await attachFiles(db, id, [body.file]);
	await record(db, {
		actor: viewer,
		action: 'item.created',
		targetType: 'item',
		targetId: id,
		collectionId: body.collectionId,
		detail: { accession, sha256: body.file.sha256 }
	});
	return json({ id, accession, duplicateOf: duplicate?.accession ?? null });
};
