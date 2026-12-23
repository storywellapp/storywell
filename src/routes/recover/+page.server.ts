import { english, phrase, type Translate, type Values } from '#lib/i18n/say.ts';
import { fail, redirect } from '@sveltejs/kit';
import { createInvite, redeemRecoveryCode } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { findSafeKey, WAIT_DAYS } from '#lib/server/safe-key.ts';
import { limitStrict, text } from '#lib/server/guards.ts';
import type { Actions } from './$types';

const SAFE_KEY = phrase('You have the safe key of {name}. Make an account, or sign in to yours. In {days} days you will be a steward of it. Until then its stewards can say no.');
const SAFE_KEY_WHOLE = phrase('You have the safe key of {name}. Make an account, or sign in to yours. In {days} days you will be a steward of it, and the owner of this archive. Until then its stewards can say no.');

/** This is kept with the invitation, so the English goes with it while nobody has checked the translation. */
const saidOnce = (t: Translate, sentence: string, values: Values) => (t.unread ? `${t(sentence, values)} (${english(sentence, values)})` : t(sentence, values));

export const actions: Actions = {
	default: async (event) => {
		await limitStrict(event, 'recover');
		const form = await event.request.formData();
		const code = text(form, 'code', 60);
		const key = await findSafeKey(event.locals.db, code);
		if (key) {
			const { token } = await createInvite(event.locals.db, {
				kind: 'join',
				label: saidOnce(event.locals.t, key.whole ? SAFE_KEY_WHOLE : SAFE_KEY, { name: key.title, days: WAIT_DAYS }),
				grants: { safeKey: key.id },
				collectionId: key.collection_id,
				createdBy: null,
				days: 1
			});
			await record(event.locals.db, { action: 'safe_key.used', collectionId: key.collection_id });
			redirect(303, `/join/${token}`);
		}
		const memberId = await redeemRecoveryCode(event.locals.db, code);
		if (!memberId) return fail(400, { problem: phrase('That code is not right, or it has been used.') });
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
