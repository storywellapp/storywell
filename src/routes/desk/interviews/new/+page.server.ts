import { redirect } from '@sveltejs/kit';
import { requireFeature } from '#lib/server/features.ts';
import { one } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, canAdd } = await parent();
	if (!active || !canAdd) redirect(303, '/desk');
	await requireFeature(locals.db, active.id, 'interviews');
	const collection = await one<{ machine_transcripts: number }>(locals.db, 'SELECT machine_transcripts FROM collection WHERE id = ?', [active.id]);
	return { asksMachine: collection?.machine_transcripts === 1 };
};
