import { error, fail, redirect } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, run } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	await requireFeature(locals.db, active.id, 'findings');
	const findings = await all<{ id: string; statement: string; certainty: string; status: string; sources: number }>(
		locals.db,
		`SELECT finding.id, finding.statement, finding.certainty, finding.status,
			(SELECT COUNT(*) FROM evidence WHERE evidence.finding_id = finding.id) AS sources
		 FROM finding WHERE finding.collection_id = ? ORDER BY finding.updated_at DESC`,
		[active.id]
	);
	return { findings };
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'findings');
		const statement = text(form, 'statement', 1000);
		if (!statement) return fail(400, { problem: 'Write the statement first.' });
		const id = newId();
		const now = Date.now();
		await run(
			event.locals.db,
			'INSERT INTO finding (id, collection_id, statement, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
			[id, collectionId, statement, viewer.memberId, now, now]
		);
		await record(event.locals.db, { actor: viewer, action: 'finding.created', targetType: 'finding', targetId: id, collectionId });
		redirect(303, `/desk/findings/${id}`);
	}
};
