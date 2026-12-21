import { redirect } from '@sveltejs/kit';
import { requireFeature } from '#lib/server/features.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, canAdd } = await parent();
	if (!active || !canAdd) redirect(303, '/desk');
	await requireFeature(locals.db, active.id, 'interviews');
	return {};
};
