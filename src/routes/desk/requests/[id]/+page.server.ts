import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { createInvite } from '#lib/server/auth.ts';
import { filesToGive } from '#lib/server/files.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { createPermission, type PermitRow } from '#lib/server/rights.ts';
import { withdrawItem, type ItemRow } from '#lib/server/items.ts';
import { useAdvice } from '#lib/shared/advice.ts';
import { creditOf, readDetails } from '#lib/shared/basis.ts';
import { throughDay } from '#lib/shared/gatherings.ts';
import type { Actions, PageServerLoad } from './$types';

const DAY = 86400000;

interface RequestRow {
	id: string;
	collection_id: string;
	item_id: string | null;
	kind: string;
	about_me: number;
	name: string;
	contact: string | null;
	shown_in: string;
	relation: string;
	body: string;
	status: string;
	decision: string;
	created_at: number;
	answer_hash: string | null;
	details: string;
}

async function loadRequest(event: RequestEvent) {
	const request = await one<RequestRow>(event.locals.db, 'SELECT * FROM request WHERE id = ?', [event.params.id!]);
	if (!request) error(404, 'We could not find that.');
	return { request, viewer: requireSteward(event, request.collection_id) };
}

async function close(event: RequestEvent, request: RequestRow, viewerId: string | null, status: 'done' | 'declined', decision: string) {
	const now = Date.now();
	await run(
		event.locals.db,
		'UPDATE request SET status = ?, decision = ?, decided_by = ?, decided_at = ?, purge_contact_at = ? WHERE id = ?',
		[status, decision, viewerId, now, now + 30 * DAY, request.id]
	);
}

export const load: PageServerLoad = async (event) => {
	const { request } = await loadRequest(event);
	const [item, circles, collection, permit] = await Promise.all([
		request.item_id
			? one<ItemRow & { owner: string | null }>(event.locals.db, 'SELECT item.*, permission.owner FROM item LEFT JOIN permission ON permission.id = item.permission_id WHERE item.id = ?', [request.item_id])
			: Promise.resolve(null),
		all<{ id: string; name: string }>(event.locals.db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [request.collection_id]),
		one<{ title: string }>(event.locals.db, 'SELECT title FROM collection WHERE id = ?', [request.collection_id]),
		one<PermitRow>(event.locals.db, 'SELECT * FROM permit WHERE request_id = ?', [request.id])
	]);
	const { answer_hash: _hash, details, ...shown } = request;
	return {
		request: shown,
		details: readDetails(details),
		item: item && { id: item.id, accession: item.accession, title: item.title, status: item.status, basis: item.basis },
		circles,
		permit,
		canGive: item && request.kind === 'use' ? (await filesToGive(event.locals.db, item.id)).size > 0 : false,
		advice: item && request.kind === 'use' ? useAdvice(item, item.owner ?? '') : null,
		credit: item ? creditOf(item, collection?.title ?? '', event.locals.site.name) : ''
	};
};

export const actions: Actions = {
	hide: async (event) => {
		const { request, viewer } = await loadRequest(event);
		if (!request.item_id) return fail(400, { problem: 'This request is not about one item.' });
		const item = await one<ItemRow>(event.locals.db, 'SELECT * FROM item WHERE id = ?', [request.item_id]);
		if (!item) return fail(404, { problem: 'That item is gone.' });
		await withdrawItem(event.locals.db, viewer, item, 'Hidden while the stewards look into a request.');
		return { saved: true };
	},
	close: async (event) => {
		const { request, viewer } = await loadRequest(event);
		const form = await event.request.formData();
		const status = text(form, 'status', 10) === 'declined' ? 'declined' : 'done';
		await close(event, request, viewer.memberId, status, text(form, 'decision', 2000));
		await record(event.locals.db, { actor: viewer, action: `request.${status}`, targetType: 'request', targetId: request.id, collectionId: request.collection_id, detail: { kind: request.kind } });
		return { saved: true };
	},
	/** Yes or no to somebody who asked to use something. They read it on the page they were given. */
	answer: async (event) => {
		const { request, viewer } = await loadRequest(event);
		if (request.kind !== 'use' || request.status !== 'open') return fail(400, { problem: 'This has been answered.' });
		const form = await event.request.formData();
		const answer = text(form, 'answer', 5) === 'yes' ? 'yes' : 'no';
		const words = text(form, 'words', 4000);
		const db = event.locals.db;
		const day = text(form, 'ends_at', 10);
		const endsAt = answer === 'yes' ? throughDay(day) : null;
		if (endsAt !== null && endsAt < Date.now()) return fail(400, { problem: 'That day has passed.' });
		if (answer === 'no' && !words) return fail(400, { problem: 'Write a sentence to them, so that they are not left guessing.' });
		const giving = answer === 'yes' && request.item_id !== null && form.get('original') === 'on';
		if (giving && !(await filesToGive(db, request.item_id!)).size) return fail(400, { problem: 'The files of this item cannot be given away. Somebody was promised that they stay here, or a permission is missing. You can still say yes without them.' });
		const made = await one(
			db,
			`INSERT INTO permit (id, collection_id, item_id, request_id, answer, who, purpose, words, credit_line, original, ends_at, given_by, given_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (request_id) DO NOTHING RETURNING id`,
			[
				newId(),
				request.collection_id,
				request.item_id,
				request.id,
				answer,
				request.name,
				readDetails(request.details).purpose ?? '',
				words,
				answer === 'yes' ? text(form, 'credit', 500) : '',
				giving ? 1 : 0,
				endsAt,
				viewer.memberId,
				Date.now()
			]
		);
		if (!made) return fail(400, { problem: 'Another steward has answered this.' });
		await close(event, request, viewer.memberId, answer === 'yes' ? 'done' : 'declined', answer === 'yes' ? 'They may use it.' : 'They were told no.');
		await record(db, { actor: viewer, action: `permit.${answer}`, targetType: 'request', targetId: request.id, collectionId: request.collection_id, detail: { item: request.item_id } });
		return { saved: true };
	},
	/** Somebody says that this is theirs. Their name becomes the owner, and the files close until they agree. */
	owner: async (event) => {
		const { request, viewer } = await loadRequest(event);
		if (request.kind !== 'rights' || !request.item_id) return fail(400, { problem: 'This is not about one item.' });
		const db = event.locals.db;
		const id = await createPermission(db, viewer, request.collection_id, {
			owner: request.name || 'The person who wrote to us',
			contact: request.contact ?? '',
			notes: `They wrote to us: ${request.body}`.slice(0, 4000),
			asked_on: new Date().toISOString().slice(0, 10)
		});
		await run(db, "UPDATE item SET basis = 'permission', permission_id = ?, updated_at = ? WHERE id = ?", [id, Date.now(), request.item_id]);
		await record(db, { actor: viewer, action: 'item.permission_linked', targetType: 'item', targetId: request.item_id, collectionId: request.collection_id, detail: { permission: id } });
		redirect(303, `/desk/rights/${id}`);
	},
	publishVoice: async (event) => {
		const { request, viewer } = await loadRequest(event);
		if (request.kind !== 'note' || !request.item_id) return fail(400, { problem: 'This is not a note about an item.' });
		await run(
			event.locals.db,
			`INSERT INTO voice (id, item_id, author, relation, body, access, status, created_by, created_at)
			 SELECT ?, ?, ?, ?, ?, 'public', CASE second_review WHEN 1 THEN 'review' ELSE 'published' END, ?, ?
			 FROM collection WHERE id = ?`,
			[newId(), request.item_id, request.name || 'A community member', request.relation, request.body, viewer.memberId, Date.now(), request.collection_id]
		);
		await close(event, request, viewer.memberId, 'done', 'Added as a voice on the item.');
		await record(event.locals.db, { actor: viewer, action: 'voice.added', targetType: 'item', targetId: request.item_id, collectionId: request.collection_id });
		return { saved: true };
	},
	grant: async (event) => {
		const { request, viewer } = await loadRequest(event);
		const form = await event.request.formData();
		const circleId = text(form, 'circle', 40);
		const circle = await one(event.locals.db, 'SELECT 1 FROM circle WHERE id = ? AND collection_id = ?', [circleId, request.collection_id]);
		if (!circle) return fail(400, { problem: 'Choose a circle.' });
		const { token } = await createInvite(event.locals.db, {
			kind: 'join',
			label: 'You have been given access.',
			grants: { circles: [circleId] },
			createdBy: viewer.memberId
		});
		await close(event, request, viewer.memberId, 'done', 'Invited to a circle.');
		await record(event.locals.db, { actor: viewer, action: 'request.access_granted', targetType: 'request', targetId: request.id, collectionId: request.collection_id });
		return { link: `${event.url.origin}/join/${token}` };
	}
};
