import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
	const { active, canAdd } = await parent();
	if (!active || !canAdd) redirect(303, '/desk');
	return {};
};
