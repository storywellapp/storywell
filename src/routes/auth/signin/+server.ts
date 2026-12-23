import { phrase } from '#lib/i18n/say.ts';
import { error, json } from '@sveltejs/kit';
import { finishPasskeySignin, passkeySigninOptions, relyingParty, startSession } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { run } from '#lib/server/db.ts';
import { limitStrict } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const { db, env, viewer, sessionHash } = event.locals;
	await limitStrict(event, 'signin');
	const body = (await event.request.json()) as Record<string, never>;
	const purpose = body.purpose === 'confirm' ? 'confirm' : 'signin';
	const rp = relyingParty(env, event.url);

	if (body.step === 'options') return json(await passkeySigninOptions(db, rp, purpose));

	const memberId = await finishPasskeySignin(db, rp, body.challengeId, purpose, body.response);
	if (!memberId) error(401, phrase('That passkey is not recognised here.'));

	if (purpose === 'confirm') {
		if (memberId !== viewer.memberId || !sessionHash) error(403, phrase('That is a different person’s passkey.'));
		await run(db, 'UPDATE session SET verified_at = ? WHERE token_hash = ?', [Date.now(), sessionHash]);
		return json({ ok: true });
	}

	const disabled = await db.prepare('SELECT disabled_at FROM member WHERE id = ?').bind(memberId).first('disabled_at');
	if (disabled) error(403, phrase('This account has been turned off.'));
	await startSession(db, event.cookies, event.url, memberId);
	await record(db, { actor: { memberId, name: '' }, action: 'member.signed_in' });
	return json({ ok: true });
};
