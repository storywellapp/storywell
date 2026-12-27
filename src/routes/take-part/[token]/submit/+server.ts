import { error, json } from '@sveltejs/kit';
import { phrase } from '#lib/i18n/say.ts';
import { record } from '#lib/server/audit.ts';
import { newId, one, randomToken, run, sha256Hex, stmt } from '#lib/server/db.ts';
import { hasProof, isSha256 } from '#lib/server/files.ts';
import { limitCrowd, MOST_FILES, requireGatheringLink } from '#lib/server/gatherings.ts';
import { attachFiles, createItem, incomingHashes, type IncomingFile } from '#lib/server/items.ts';
import { locationOf, requireCleanWebCopy } from '#lib/server/scans.ts';
import { answered } from '#lib/shared/choices.ts';
import { isNoteKind, isWidest, WIDEST_WORDS } from '#lib/shared/gatherings.ts';
import { LOCATION } from '#lib/shared/photo.ts';
import { isKind } from '#lib/shared/vocab.ts';
import type { RequestHandler } from './$types';

interface Incoming {
	name?: string;
	widest?: string;
	notes?: { kind: string; body: string }[];
	items?: { title: string; kind: string; file: IncomingFile }[];
}

/** What somebody who was there sends. Only stewards see any of it until one of them has decided. */
export const POST: RequestHandler = async (event) => {
	await limitCrowd(event, 'take-part');
	const db = event.locals.db;
	const link = await requireGatheringLink(db, event.params.token);
	const gathering = (await one<{ id: string; title: string; circle_id: string | null; date_text: string; date_sort: number | null }>(db, 'SELECT id, title, circle_id, date_text, date_sort FROM gathering WHERE id = ?', [link.gathering_id]))!;
	const body = (await event.request.json()) as Incoming;

	const widest = body.widest;
	if (!isWidest(widest) || (widest === 'group' && !gathering.circle_id)) error(400, phrase('Please say who may see it.'));
	const name = String(body.name ?? '').trim().slice(0, 200);
	const notes = (Array.isArray(body.notes) ? body.notes : [])
		.slice(0, 10)
		.map((note) => ({ kind: note?.kind, body: String(note?.body ?? '').trim().slice(0, 4000) }))
		.filter((note) => isNoteKind(note.kind) && note.body);
	const items = Array.isArray(body.items) ? body.items : [];
	if (!notes.length && !items.length) error(400, phrase('Write something, or add a picture or a recording.'));
	if (items.length > MOST_FILES) error(400, phrase('That is too many files at once. Send the rest afterwards.'));
	if (items.length && !link.allow_files) error(403, phrase('This page takes words only.'));

	const owner = `link:${link.id}`;
	for (const item of items) {
		if (!item?.file?.sha256) error(400, phrase('A file has not arrived yet.'));
		for (const sha of incomingHashes(item.file)) if (!isSha256(sha) || !(await hasProof(db, sha, owner))) error(400, phrase('A file has not arrived yet.'));
		if (item.file.web) await requireCleanWebCopy(event.locals.env, item.file.web.sha256);
		// The page takes the place out before it sends anything. A file that still has one did not come from the page.
		const place = await locationOf(event.locals.env, item.file.sha256);
		if (place === LOCATION.found || place === LOCATION.typed) error(422, phrase('One of the files still says where it was made, so nothing was sent. Reload the page and try again.'));
	}

	const spent = await one(db, 'UPDATE gathering_link SET uses = uses + 1 WHERE id = ? AND uses < max_uses AND revoked_at IS NULL RETURNING id', [link.id]);
	if (!spent) error(410, phrase('This link has ended. Ask a steward for a new one.'));

	const id = newId();
	const receipt = randomToken();
	const now = Date.now();
	await db.batch([
		stmt(db, 'INSERT INTO contribution (id, gathering_id, link_id, name, widest, shown_in, receipt_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [id, gathering.id, link.id, name, widest, event.locals.t.lang, await sha256Hex(receipt), now]),
		...notes.map((note) =>
			stmt(
				db,
				`INSERT INTO gathering_note (id, gathering_id, kind, body, said_by, access, status, contribution_id, sort, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, 'stewards', 'waiting', ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM gathering_note WHERE gathering_id = ?), ?, ?)`,
				[newId(), gathering.id, note.kind, note.body, name, id, gathering.id, now, now]
			)
		)
	]);
	for (const [index, item] of items.entries()) {
		const { id: itemId } = await createItem(db, {
			collectionId: link.collection_id,
			createdBy: null,
			fields: {
				title: String(item.title ?? '').trim().slice(0, 300) || `${gathering.title}, ${index + 1}`,
				kind: isKind(item.kind) ? item.kind : 'photograph',
				creator: name,
				date_text: gathering.date_text,
				date_sort: gathering.date_sort,
				// Nobody asked them whether software of another company may read it.
				ai_allowed: 0
			}
		});
		await run(db, 'INSERT INTO gathering_item (gathering_id, item_id, sort, contribution_id) VALUES (?1, ?2, (SELECT COALESCE(MAX(sort), 0) + 1 FROM gathering_item WHERE gathering_id = ?1), ?3)', [gathering.id, itemId, id]);
		await attachFiles(db, itemId, [{ ...item.file, passages: [], textState: 'none' }]);
	}
	await record(db, {
		actor: { memberId: null, name: name || 'Someone who was there' },
		action: 'gathering.received',
		targetType: 'gathering',
		targetId: gathering.id,
		collectionId: link.collection_id,
		detail: { contribution: id, notes: notes.length, items: items.length, ...answered(event.locals.t.lang, [[WIDEST_WORDS[widest], true]]) }
	});
	return json({ mine: `/mine/${receipt}` });
};
