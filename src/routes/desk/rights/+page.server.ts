import { error, fail, redirect } from '@sveltejs/kit';
import { requireSteward, text } from '#lib/server/guards.ts';
import { record } from '#lib/server/audit.ts';
import { one, run } from '#lib/server/db.ts';
import { createPermission, giveReason, listPermissions, listPermits, listUses, permitStands, rightsWaiting, takeBack, withoutReason } from '#lib/server/rights.ts';
import type { Actions, PageServerLoad } from './$types';

const SHOWN = 60;

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const [waiting, permissions, gaps, permits, uses] = await Promise.all([
		rightsWaiting(locals.db, active.id),
		listPermissions(locals.db, active.id),
		withoutReason(locals.db, active.id, SHOWN),
		listPermits(locals.db, active.id),
		listUses(locals.db, active.id)
	]);
	return {
		waiting: { withoutReason: waiting.withoutReason, withoutLetter: waiting.withoutLetter, ending: waiting.ending.map((row) => row.id), unanswered: waiting.unanswered.map((row) => row.id) },
		permissions: permissions.map(({ id, owner, state, ends_at, items, asked_on, letter_sha256 }) => ({ id, owner, state, ends_at, items, asked_on, letter: letter_sha256 !== null })),
		gaps,
		permits: permits.map((permit) => ({ ...permit, stands: permitStands(permit) })),
		uses,
		me: locals.viewer.memberId,
		secondReview: active.second_review === 1
	};
};

export const actions: Actions = {
	add: async (event) => {
		const form = await event.request.formData();
		const collection = text(form, 'collection', 40);
		const viewer = requireSteward(event, collection);
		const owner = text(form, 'owner', 300);
		if (!owner) return fail(400, { problem: 'Write who the owner is.' });
		redirect(303, `/desk/rights/${await createPermission(event.locals.db, viewer, collection, { owner })}`);
	},
	reason: async (event) => {
		const form = await event.request.formData();
		const collection = text(form, 'collection', 40);
		const viewer = requireSteward(event, collection);
		const basis = (['ours', 'free', 'elsewhere'] as const).find((key) => key === text(form, 'basis', 20));
		const ids = form.getAll('item').map(String);
		if (!basis || !ids.length) return fail(400, { problem: 'Mark the items first, then choose the reason.' });
		return { given: await giveReason(event.locals.db, viewer, collection, basis, ids) };
	},
	takeBack: async (event) => {
		const form = await event.request.formData();
		const viewer = requireSteward(event, text(form, 'collection', 40));
		await takeBack(event.locals.db, viewer, text(form, 'permit', 40));
		return { saved: true };
	},
	use: async (event) => {
		const form = await event.request.formData();
		const db = event.locals.db;
		const use = await one<{ id: string; collection_id: string; item_id: string; created_by: string | null; second_review: number }>(
			db,
			'SELECT used_in.id, used_in.collection_id, used_in.item_id, used_in.created_by, collection.second_review FROM used_in JOIN collection ON collection.id = used_in.collection_id WHERE used_in.id = ?',
			[text(form, 'use', 40)]
		);
		if (!use) error(404, 'We could not find that.');
		const viewer = requireSteward(event, use.collection_id);
		const remove = text(form, 'step', 10) === 'remove';
		if (!remove && use.second_review === 1 && use.created_by === viewer.memberId) return fail(403, { problem: 'A second steward needs to approve this.' });
		await run(db, remove ? 'DELETE FROM used_in WHERE id = ?' : "UPDATE used_in SET status = 'published' WHERE id = ?", [use.id]);
		await record(db, { actor: viewer, action: remove ? 'item.use_removed' : 'item.use_approved', targetType: 'item', targetId: use.item_id, collectionId: use.collection_id });
		return { saved: true };
	}
};
