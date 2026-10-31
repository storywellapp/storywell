import { error, fail } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, randomToken, run, sha256Hex } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import type { Actions, PageServerLoad } from './$types';

const DAY = 86400000;

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const [links, deposits] = await Promise.all([
		all<{ id: string; label: string; uses: number; max_uses: number; expires_at: number; revoked_at: number | null }>(
			locals.db,
			'SELECT id, label, uses, max_uses, expires_at, revoked_at FROM deposit_link WHERE collection_id = ? ORDER BY created_at DESC LIMIT 50',
			[active.id]
		),
		all<{ id: string; depositor_name: string; status: string; created_at: number }>(
			locals.db,
			'SELECT id, depositor_name, status, created_at FROM deposit WHERE collection_id = ? ORDER BY created_at DESC LIMIT 100',
			[active.id]
		)
	]);
	return { links, deposits };
};

export const actions: Actions = {
	create: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		const label = text(form, 'label', 200);
		if (!label) return fail(400, { problem: 'Say who this link is for.' });
		const token = randomToken();
		const id = newId();
		const now = Date.now();
		const days = Math.min(90, Math.max(1, Number(text(form, 'days', 4)) || 14));
		const uses = Math.min(100, Math.max(1, Number(text(form, 'uses', 4)) || 1));
		await run(
			event.locals.db,
			`INSERT INTO deposit_link (id, token_hash, collection_id, label, note, max_uses, created_by, created_at, expires_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			[id, await sha256Hex(token), collectionId, label, text(form, 'note', 1000), uses, viewer.memberId, now, now + days * DAY]
		);
		await record(event.locals.db, { actor: viewer, action: 'deposit_link.created', targetType: 'deposit_link', targetId: id, collectionId });
		return { link: `${event.url.origin}/deposit/${token}`, label };
	},
	revoke: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await run(event.locals.db, 'UPDATE deposit_link SET revoked_at = ? WHERE id = ? AND collection_id = ?', [
			Date.now(),
			text(form, 'id', 40),
			collectionId
		]);
		await record(event.locals.db, { actor: viewer, action: 'deposit_link.revoked', collectionId });
		return {};
	}
};
