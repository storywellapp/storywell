import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { createInvite } from '#lib/server/auth.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { withdrawItem, type ItemRow } from '#lib/server/items.ts';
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
	const [item, circles] = await Promise.all([
		request.item_id
			? one<{ id: string; accession: string; title: string; status: string }>(
					event.locals.db,
					'SELECT id, accession, title, status FROM item WHERE id = ?',
					[request.item_id]
				)
			: Promise.resolve(null),
		all<{ id: string; name: string }>(event.locals.db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [request.collection_id])
	]);
	return { request, item, circles };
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
