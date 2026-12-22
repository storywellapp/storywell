import { error, json } from '@sveltejs/kit';
import {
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
import { startingPoint } from '#lib/shared/starting-points.ts';
import type { RequestHandler } from './$types';

/** First run. Works only while nobody has an account, and only with the setup key. */
export const POST: RequestHandler = async (event) => {
	const { db, env } = event.locals;
	await limitStrict(event, 'setup');
	if ((await memberCount(db)) > 0) error(409, 'This archive has already been set up.');
	if (!env.SETUP_KEY) error(503, 'This installation has no setup key. See the install guide.');

	const body = (await event.request.json()) as Record<string, never>;
	const key = String(body.key ?? '');
	if (!(await safeEqual(key, env.SETUP_KEY))) error(403, 'That setup key is not right.');

	const name = String(body.name ?? '').trim().slice(0, 120);
	const archive = String(body.archive ?? '').trim().slice(0, 120);
	const collection = String(body.collection ?? '').trim().slice(0, 160);
	if (!name || !archive || !collection) error(400, 'Please fill in every field.');
	const start = startingPoint(String(body.kind ?? ''));
	const review = String(body.review ?? '');
	if (body.kind && start.mayPublishAlone && !['one', 'two'].includes(review)) error(400, 'Choose who checks something before it goes public.');

	const rp = relyingParty(env, event.url);
	if (body.step === 'options') {
		return json(await passkeyRegistrationOptions(db, rp, archive, { memberId: newId(), name }, 'setup'));
	}

	const passkey = await finishPasskeyRegistration(db, rp, body.challengeId, 'setup', body.response, 'First passkey');
	if (!passkey) error(400, 'That passkey could not be checked. Please try again.');

	const now = Date.now();
	const { id: collectionId, kind, alone, statements } = await createCollectionStatements(db, {
		title: collection,
		kind: start.key,
		secondReview: review !== 'one',
		stewardId: passkey.memberId,
		createdBy: passkey.memberId
	});
	await db.batch([
		stmt(db, 'INSERT INTO member (id, name, is_owner, created_at) VALUES (?, ?, 1, ?)', [
			passkey.memberId,
			name,
			now
		]),
		passkey.insert,
		stmt(db, "INSERT OR REPLACE INTO setting (key, value) VALUES ('name', ?)", [archive]),
		stmt(db, "INSERT OR REPLACE INTO setting (key, value) VALUES ('ready', '1')"),
		...statements
	]);
	await startSession(db, event.cookies, event.url, passkey.memberId);
	await record(db, {
		actor: { memberId: passkey.memberId, name },
		action: 'archive.created',
		detail: { archive, collection }
	});
	await record(db, {
		actor: { memberId: passkey.memberId, name },
		action: 'collection.created',
		collectionId,
		// Publishing alone is the kind of choice people should be able to find.
		detail: { title: collection, kind, second_review: alone ? 0 : 1 }
	});
	await record(db, {
		actor: { memberId: passkey.memberId, name },
		action: 'role.granted',
		targetType: 'member',
		targetId: passkey.memberId,
		collectionId,
		detail: { role: 'steward' }
	});
	return json({ recoveryCode: await issueRecoveryCode(db, passkey.memberId) });
};
