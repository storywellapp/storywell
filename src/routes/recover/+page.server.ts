import { fail, redirect } from '@sveltejs/kit';
import { createInvite, redeemRecoveryCode } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { limitStrict, text } from '#lib/server/guards.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async (event) => {
		await limitStrict(event, 'recover');
		const form = await event.request.formData();
		const memberId = await redeemRecoveryCode(event.locals.db, text(form, 'code', 40));
		if (!memberId) return fail(400, { problem: 'That code is not right, or it has been used.' });
		const { token } = await createInvite(event.locals.db, {
			kind: 'recover',
			label: 'Recovery',
			memberId,
			createdBy: memberId,
			days: 1
		});
		await record(event.locals.db, { actor: { memberId, name: '' }, action: 'recovery.code_used' });
		redirect(303, `/join/${token}`);
	}
};
