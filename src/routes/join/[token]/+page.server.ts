import { findInvite } from '#lib/server/auth.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const invite = await findInvite(locals.db, params.token);
	return {
		token: params.token,
		valid: invite !== null,
		label: invite?.label ?? '',
		recover: invite?.kind === 'recover'
	};
};
