import { phrase } from '#lib/i18n/say.ts';
import { error, json } from '@sveltejs/kit';
import {
	createInvite,
	finishPasskeyRegistration,
	issueRecoveryCode,
	passkeyRegistrationOptions,
	relyingParty,
	safeEqual,
	startSession
} from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { createCollectionStatements } from '#lib/server/collections.ts';
import { newId, stmt } from '#lib/server/db.ts';
import { limitStrict } from '#lib/server/guards.ts';
import { memberCount } from '#lib/server/site.ts';
import { knownTimeZone } from '#lib/shared/dates.ts';
import { startingPoint } from '#lib/shared/starting-points.ts';
import type { RequestHandler } from './$types';

/** First run. Works only while nobody has an account, and only with the setup key. */
export const POST: RequestHandler = async (event) => {
	const { db, env } = event.locals;
	await limitStrict(event, 'setup');
	if ((await memberCount(db)) > 0) error(409, phrase('This archive has already been set up.'));
	if (!env.SETUP_KEY) error(503, phrase('This installation has no setup key. See the install guide.'));

	const body = (await event.request.json()) as Record<string, never>;
	const key = String(body.key ?? '');
	if (!(await safeEqual(key, env.SETUP_KEY))) error(403, phrase('That setup key is not right.'));

	const name = String(body.name ?? '').trim().slice(0, 120);
	const archive = String(body.archive ?? '').trim().slice(0, 120);
	const collection = String(body.collection ?? '').trim().slice(0, 160);
	// Someone who has a copy brings their collection with them, so none is made here.
	const bringing = body.bringing === true;
	if (!name || !archive || (!collection && !bringing)) error(400, phrase('Please fill in every field.'));
	// Someone who sets this up for others owns it, and is not made a steward, so
	// they get no view inside. The first steward comes in by invitation, and is
	// the one who may decide to publish alone.
	const forOthers = body.forOthers === true;
	const start = startingPoint(String(body.kind ?? ''));
	const review = String(body.review ?? '');
	if (body.kind && !forOthers && !bringing && start.mayPublishAlone && !['one', 'two'].includes(review)) error(400, phrase('Choose who checks something before it goes public.'));

	const rp = relyingParty(env, event.url);
	if (body.step === 'options') {
		return json(await passkeyRegistrationOptions(db, rp, archive, { memberId: newId(), name }, 'setup'));
	}

	const passkey = await finishPasskeyRegistration(db, rp, body.challengeId, 'setup', body.response, 'First passkey');
	if (!passkey) error(400, phrase('That passkey could not be checked. Please try again.'));

	const now = Date.now();
	const { id: collectionId, kind, alone, statements } = await createCollectionStatements(db, {
		title: collection,
		kind: start.key,
		secondReview: forOthers || review !== 'one',
		stewardId: forOthers ? null : passkey.memberId,
		createdBy: passkey.memberId
	});
	try {
		await db.batch([
			// If two people claim the archive at the same moment, the second one's passkey has nobody to belong to, and nothing of theirs is kept.
			stmt(db, 'INSERT INTO member (id, name, is_owner, created_at) SELECT ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM member)', [
				passkey.memberId,
				name,
				now
			]),
			passkey.insert,
			stmt(db, "INSERT OR REPLACE INTO setting (key, value) VALUES ('name', ?)", [archive]),
			stmt(db, "INSERT OR REPLACE INTO setting (key, value) VALUES ('time_zone', ?)", [knownTimeZone(body.timeZone)]),
			stmt(db, "INSERT OR REPLACE INTO setting (key, value) VALUES ('ready', '1')"),
			...(bringing ? [] : statements)
		]);
	} catch (problem) {
		if ((await memberCount(db)) > 0) error(409, phrase('This archive has already been set up.'));
		throw problem;
	}
	await startSession(db, event.cookies, event.url, passkey.memberId);
	const actor = { memberId: passkey.memberId, name };
	await record(db, { actor, action: 'archive.created', detail: { archive, collection, for_others: forOthers } });
	if (bringing) return json({ recoveryCode: await issueRecoveryCode(db, passkey.memberId) });
	await record(db, {
		actor,
		action: 'collection.created',
		collectionId,
		// Publishing alone is the kind of choice people should be able to find.
		detail: { title: collection, kind, second_review: alone ? 0 : 1 }
	});
	const recoveryCode = await issueRecoveryCode(db, passkey.memberId);
	if (!forOthers) {
		await record(db, { actor, action: 'role.granted', targetType: 'member', targetId: passkey.memberId, collectionId, detail: { role: 'steward' } });
		return json({ recoveryCode });
	}
	// If this link is lost, Settings makes another for as long as the collection has no steward.
	const { token, id } = await createInvite(db, {
		kind: 'join',
		label: `You are invited to be a steward of ${collection}.`,
		grants: { roles: [{ collectionId, role: 'steward' }] },
		collectionId,
		createdBy: passkey.memberId,
		days: 14
	});
	await record(db, { actor, action: 'invite.created', targetType: 'invite', targetId: id, collectionId, detail: { role: 'steward' } });
	return json({ recoveryCode, invitation: `${event.url.origin}/join/${token}` });
};
