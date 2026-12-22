import { fail, redirect } from '@sveltejs/kit';
import { createInvite, redeemRecoveryCode } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { findSafeKey, WAIT_DAYS } from '#lib/server/safe-key.ts';
import { limitStrict, text } from '#lib/server/guards.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async (event) => {
		await limitStrict(event, 'recover');
		const form = await event.request.formData();
		const code = text(form, 'code', 60);
		const key = await findSafeKey(event.locals.db, code);
		if (key) {
			const { token } = await createInvite(event.locals.db, {
				kind: 'join',
				label: `You have the safe key of ${key.title}. Make an account, or sign in to yours. In ${WAIT_DAYS} days you will be a steward of it${key.whole ? ', and the owner of this archive' : ''}. Until then its stewards can say no.`,
				grants: { safeKey: key.id },
				collectionId: key.collection_id,
				createdBy: null,
				days: 1
			});
			await record(event.locals.db, { action: 'safe_key.used', collectionId: key.collection_id });
			redirect(303, `/join/${token}`);
		}
		const memberId = await redeemRecoveryCode(event.locals.db, code);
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
