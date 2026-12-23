import { phrase } from '#lib/i18n/say.ts';
import { error, json } from '@sveltejs/kit';
import {
	acceptInviteStatements,
	findInvite,
	finishPasskeyRegistration,
	hasOutgrown,
	issueRecoveryCode,
	passkeyRegistrationOptions,
	relyingParty,
	spendInvite,
	startSession
} from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { newId, stmt } from '#lib/server/db.ts';
import { limitStrict } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

/** Turns an invite link into an account, a new passkey, or both. */
export const POST: RequestHandler = async (event) => {
	const { db, env, site, viewer } = event.locals;
	await limitStrict(event, 'join');
	const body = (await event.request.json()) as Record<string, never>;
	const invite = await findInvite(db, String(body.token ?? ''));
	if (!invite) error(410, phrase('This link has expired or has already been used.'));
	if (await hasOutgrown(db, invite)) error(403, phrase('This person has been given access to more since this link was made, so it no longer works. They can use their recovery code, or a steward can make a new link.'));
	const rp = relyingParty(env, event.url);

	const logged = (actor: { memberId: string | null; name: string | null }, action: string, memberId: string) =>
		record(db, { actor, action, targetType: 'member', targetId: memberId, collectionId: invite.collection_id, detail: { shown_in: event.locals.t.lang } });

	// Someone already signed in just takes the grant.
	if (body.step === 'accept') {
		if (!viewer.memberId || invite.kind !== 'join') error(400, phrase('Please sign in first.'));
		if (!(await spendInvite(db, invite))) error(410, phrase('This link has already been used.'));
		await db.batch(acceptInviteStatements(db, invite, viewer.memberId));
		await logged(viewer, 'invite.accepted', viewer.memberId);
		return json({ ok: true });
	}

	const name = String(body.name ?? '').trim().slice(0, 120);
	const memberId = invite.kind === 'recover' ? invite.member_id : null;

	if (body.step === 'options') {
		if (!memberId && !name) error(400, phrase('Please tell us your name.'));
		const person = { memberId: memberId ?? newId(), name: name || 'Storywell member' };
		return json(await passkeyRegistrationOptions(db, rp, site.name, person, `join:${invite.id}`));
	}

	const passkey = await finishPasskeyRegistration(db, rp, body.challengeId, `join:${invite.id}`, body.response, 'Passkey');
	if (!passkey) error(400, phrase('That passkey could not be checked. Please try again.'));
	if (!(await spendInvite(db, invite))) error(410, phrase('This link has already been used.'));

	const statements = [];
	if (!memberId) {
		statements.push(
			stmt(db, 'INSERT INTO member (id, name, created_at) VALUES (?, ?, ?)', [passkey.memberId, name, Date.now()])
		);
	}
	statements.push(passkey.insert, ...acceptInviteStatements(db, invite, passkey.memberId));
	await db.batch(statements);
	await startSession(db, event.cookies, event.url, passkey.memberId);
	await logged({ memberId: passkey.memberId, name }, invite.kind === 'recover' ? 'member.recovered' : 'member.joined', passkey.memberId);
	const recoveryCode = memberId ? null : await issueRecoveryCode(db, passkey.memberId);
	return json({ recoveryCode });
};
