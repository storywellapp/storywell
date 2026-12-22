import { error, fail } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { makeExportKey } from '#lib/server/export.ts';
import { hasRecentConfirmation, requireSteward, text } from '#lib/server/guards.ts';
import { checkFixity } from '#lib/server/jobs.ts';
import { safekeepingChecks } from '#lib/server/safekeeping.ts';
import { countWithoutWebCopy } from '#lib/server/scans.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const db = locals.db;
	const [found, copies, pictures] = await Promise.all([
		safekeepingChecks(db, locals.viewer, active.id),
		all<{ id: string; location: string; keeper: string; items: number; made_at: number }>(
			db,
			'SELECT id, location, keeper, items, made_at FROM safekeeping_copy WHERE collection_id = ? ORDER BY made_at DESC',
			[active.id]
		),
		countWithoutWebCopy(db, active.id)
	]);
	return { ...found, copies, pictures, origin: url.origin, selfHosted: locals.env.SELF_HOSTED === '1' };
};

export const actions: Actions = {
	check: async (event) => {
		const form = await event.request.formData();
		requireSteward(event, text(form, 'collection', 40));
		return { result: await checkFixity(event.locals.env, { files: 25, bytes: 512 * 1024 * 1024, largest: 512 * 1024 * 1024 }) };
	},
	addCopy: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		const location = text(form, 'location', 200);
		if (!location) return fail(400, { problem: 'Say where the copy is kept.' });
		const count = await one<{ n: number }>(event.locals.db, 'SELECT COUNT(*) AS n FROM item WHERE collection_id = ?', [collectionId]);
		await run(
			event.locals.db,
			'INSERT INTO safekeeping_copy (id, collection_id, location, keeper, items, made_at, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
			[newId(), collectionId, location, text(form, 'keeper', 200), count?.n ?? 0, Date.now(), viewer.memberId]
		);
		await record(event.locals.db, { actor: viewer, action: 'copy.recorded', collectionId, detail: { location } });
		return { recorded: true };
	},
	dropCopy: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		const copy = await one<{ location: string }>(event.locals.db, 'DELETE FROM safekeeping_copy WHERE id = ? AND collection_id = ? RETURNING location', [text(form, 'id', 40), collectionId]);
		if (copy) await record(event.locals.db, { actor: viewer, action: 'copy.no_longer_kept', collectionId, detail: { location: copy.location } });
		return { saved: true };
	},
	cancelKeys: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await run(event.locals.db, 'DELETE FROM export_token WHERE collection_id = ?', [collectionId]);
		await record(event.locals.db, { actor: viewer, action: 'export.tokens_cancelled', collectionId });
		return { saved: true };
	},
	token: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		const token = await makeExportKey(event.locals.db, collectionId, viewer.memberId);
		await record(event.locals.db, { actor: viewer, action: 'export.token_created', collectionId });
		return { token };
	}
};
