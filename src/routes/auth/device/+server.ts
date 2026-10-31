import { error, json } from '@sveltejs/kit';
import { finishPasskeyRegistration, passkeyRegistrationOptions, relyingParty } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { hasRecentConfirmation, limitStrict } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

/** Adds a passkey for another device to the signed-in account. */
export const POST: RequestHandler = async (event) => {
	const { db, env, site, viewer } = event.locals;
	if (!viewer.memberId) error(401, 'Please sign in first.');
	await limitStrict(event, 'device');
	if (!hasRecentConfirmation(event)) error(403, 'Please confirm with your passkey first.');
	const body = (await event.request.json()) as Record<string, never>;
	const rp = relyingParty(env, event.url);
	const person = { memberId: viewer.memberId, name: viewer.name ?? '' };

	if (body.step === 'options') {
		return json(await passkeyRegistrationOptions(db, rp, site.name, person, 'device'));
	}
	const label = String(body.label ?? '').trim().slice(0, 60) || 'Another device';
	const passkey = await finishPasskeyRegistration(db, rp, body.challengeId, 'device', body.response, label);
	if (!passkey || passkey.memberId !== viewer.memberId) error(400, 'That passkey could not be checked.');
	await passkey.insert.run();
	await record(db, { actor: viewer, action: 'passkey.added', targetType: 'member', targetId: viewer.memberId });
	return json({ ok: true });
};
