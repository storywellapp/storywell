import { phrase } from '#lib/i18n/say.ts';
import { error, json } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { newId, one, randomToken, run, sha256Hex } from '#lib/server/db.ts';
import { requireDepositLink, type DepositTerms } from '#lib/server/deposits.ts';
import { hasProof, isSha256 } from '#lib/server/files.ts';
import { limitStrict } from '#lib/server/guards.ts';
import { requireCleanWebCopy } from '#lib/server/scans.ts';
import { attachFiles, createItem, incomingHashes, type IncomingFile } from '#lib/server/items.ts';
import { answered, DEPOSIT_AGREED, DEPOSIT_CHOICES } from '#lib/shared/choices.ts';
import { dateSort } from '#lib/shared/dates.ts';
import type { RequestHandler } from './$types';

interface Incoming {
	name: string;
	contact?: string;
	relation?: string;
	message?: string;
	agreed: boolean;
	agreementId: string;
	terms: DepositTerms;
	items: { title: string; date_text?: string; file: IncomingFile }[];
}

/** Everything a deposit link brings in stays a private draft until a steward acts. */
export const POST: RequestHandler = async (event) => {
	await limitStrict(event, 'deposit');
	const db = event.locals.db;
	const link = await requireDepositLink(db, event.params.token);
	const body = (await event.request.json()) as Incoming;

	const name = String(body.name ?? '').trim().slice(0, 200);
	if (!name) error(400, phrase('Please tell us your name.'));
	if (body.agreed !== true) error(400, phrase('Please read and accept the agreement.'));
	if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
		error(400, phrase('Please add between 1 and 50 files.'));
	}
	const agreement = await one<{ id: string; body_hash: string }>(
		db,
		'SELECT id, body_hash FROM agreement WHERE id = ? AND collection_id = ?',
		[String(body.agreementId), link.collection_id]
	);
	if (!agreement) error(400, phrase('That agreement has changed. Please reload the page.'));

	const owner = `link:${link.id}`;
	for (const item of body.items) {
		if (!item.file?.sha256) error(400, phrase('A file has not arrived yet.'));
		for (const sha of incomingHashes(item.file)) {
			if (!isSha256(sha) || !(await hasProof(db, sha, owner))) error(400, phrase('A file has not arrived yet.'));
		}
		if (item.file.web) await requireCleanWebCopy(event.locals.env, item.file.web.sha256);
	}

	const spent = await one(
		db,
		'UPDATE deposit_link SET uses = uses + 1 WHERE id = ? AND uses < max_uses AND revoked_at IS NULL RETURNING id',
		[link.id]
	);
	if (!spent) error(410, phrase('This link has ended.'));

	const terms: DepositTerms = {
		show_public: body.terms?.show_public === true,
		allow_download: body.terms?.allow_download === true,
		allow_search: body.terms?.allow_search === true,
		allow_ai: body.terms?.allow_ai === true,
		own_computer: body.terms?.own_computer === true
	};
	const depositId = newId();
	const receipt = randomToken();
	await run(
		db,
		`INSERT INTO deposit (id, collection_id, link_id, agreement_id, agreement_hash, receipt_hash, depositor_name,
			depositor_contact, relation, message, terms, shown_in, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		[
			depositId,
			link.collection_id,
			link.id,
			agreement.id,
			agreement.body_hash,
			await sha256Hex(receipt),
			name,
			String(body.contact ?? '').trim().slice(0, 200) || null,
			String(body.relation ?? '').trim().slice(0, 200),
			String(body.message ?? '').trim().slice(0, 4000),
			JSON.stringify(terms),
			event.locals.t.lang,
			Date.now()
		]
	);

	for (const item of body.items) {
		const dateText = String(item.date_text ?? '').slice(0, 120);
		const { id } = await createItem(db, {
			collectionId: link.collection_id,
			createdBy: null,
			depositId,
			fields: {
				title: String(item.title ?? 'Untitled').slice(0, 300) || 'Untitled',
				kind: 'thesis',
				creator: name,
				date_text: dateText,
				date_sort: dateSort(dateText),
				ai_allowed: terms.allow_ai ? 1 : 0
			}
		});
		// If they said no to text search, the text is not kept.
		await attachFiles(db, id, [
			{ ...item.file, passages: terms.allow_search ? item.file.passages : [], textState: terms.allow_search ? item.file.textState : 'none' }
		]);
	}

	await record(db, {
		actor: { memberId: null, name },
		action: 'deposit.received',
		targetType: 'deposit',
		targetId: depositId,
		collectionId: link.collection_id,
		detail: {
			items: body.items.length,
			terms,
			...answered(event.locals.t.lang, [
				...(Object.keys(DEPOSIT_CHOICES) as (keyof typeof DEPOSIT_CHOICES)[]).map((key): [string, boolean] => [DEPOSIT_CHOICES[key], terms[key]]),
				[DEPOSIT_AGREED, true]
			])
		}
	});
	return json({ receipt: `/receipt/${receipt}` });
};
