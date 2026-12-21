import { error, fail } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, randomToken, run, sha256Hex } from '#lib/server/db.ts';
import { hasRecentConfirmation, requireSteward, text } from '#lib/server/guards.ts';
import { checkFixity } from '#lib/server/jobs.ts';
import { countWithoutWebCopy } from '#lib/server/scans.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const db = locals.db;
	const scope = `FROM blob WHERE sha256 IN (
		SELECT file.sha256 FROM file JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1
		UNION SELECT rendition.sha256 FROM rendition JOIN file ON file.id = rendition.file_id JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1)`;
	const [stats, copies, pictures] = await Promise.all([
		one<{ files: number; bytes: number; checked: number; failed: number; oldest: number | null }>(
			db,
			`SELECT COUNT(*) AS files, COALESCE(SUM(size), 0) AS bytes,
				SUM(CASE WHEN verified_ok = 1 THEN 1 ELSE 0 END) AS checked,
				SUM(CASE WHEN verified_ok = 0 THEN 1 ELSE 0 END) AS failed,
				MIN(verified_at) AS oldest ${scope}`,
			[active.id]
		),
		all<{ id: string; location: string; keeper: string; items: number; made_at: number }>(
			db,
			'SELECT id, location, keeper, items, made_at FROM safekeeping_copy WHERE collection_id = ? ORDER BY made_at DESC',
			[active.id]
		),
		countWithoutWebCopy(db, active.id)
	]);
	return { stats, copies, pictures };
};

export const actions: Actions = {
	check: async (event) => {
		const form = await event.request.formData();
		requireSteward(event, text(form, 'collection', 40));
		return { result: await checkFixity(event.locals.env, 25) };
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
		const token = randomToken();
		const now = Date.now();
		await run(
			event.locals.db,
			'INSERT INTO export_token (token_hash, id, collection_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
			[await sha256Hex(token), newId(), collectionId, viewer.memberId, now, now + 24 * 60 * 60 * 1000]
		);
		await record(event.locals.db, { actor: viewer, action: 'export.token_created', collectionId });
		return { token, origin: event.url.origin };
	}
};
