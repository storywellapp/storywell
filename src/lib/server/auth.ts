import {
	generateAuthenticationOptions,
	generateRegistrationOptions,
	verifyAuthenticationResponse,
	verifyRegistrationResponse,
	type AuthenticationResponseJSON,
	type AuthenticatorTransport,
	type RegistrationResponseJSON
} from '@simplewebauthn/server';
import type { Cookies } from '@sveltejs/kit';
import { newId, one, randomToken, run, sha256Hex, stmt } from './db.ts';
import { askWithKey } from './safe-key.ts';

const DAY = 24 * 60 * 60 * 1000;
export const SESSION_DAYS = 30;
export const CONFIRM_WINDOW = 10 * 60 * 1000;

export function sessionCookieName(url: URL): string {
	return url.protocol === 'https:' ? '__Host-sw_session' : 'sw_session';
}

export function relyingParty(env: Env, url: URL) {
	const origin = env.PUBLIC_ORIGIN || url.origin;
	return { origin, rpID: new URL(origin).hostname };
}

export async function startSession(db: D1Database, cookies: Cookies, url: URL, memberId: string) {
	const token = randomToken();
	const now = Date.now();
	await run(
		db,
		'INSERT INTO session (token_hash, member_id, created_at, expires_at, verified_at) VALUES (?, ?, ?, ?, ?)',
		[await sha256Hex(token), memberId, now, now + SESSION_DAYS * DAY, now]
	);
	cookies.set(sessionCookieName(url), token, {
		path: '/',
		httpOnly: true,
		secure: url.protocol === 'https:',
		sameSite: 'lax',
		maxAge: SESSION_DAYS * 24 * 60 * 60
	});
}

export async function readSession(db: D1Database, token: string | undefined) {
	if (!token) return null;
	const hash = await sha256Hex(token);
	const session = await one<{ member_id: string; expires_at: number; verified_at: number }>(
		db,
		'SELECT member_id, expires_at, verified_at FROM session WHERE token_hash = ?',
		[hash]
	);
	if (!session || session.expires_at < Date.now()) return null;
	return { hash, memberId: session.member_id, verifiedAt: session.verified_at };
}

export async function endSession(db: D1Database, cookies: Cookies, url: URL, hash: string | null) {
	if (hash) await run(db, 'DELETE FROM session WHERE token_hash = ?', [hash]);
	cookies.delete(sessionCookieName(url), { path: '/' });
}

async function storeChallenge(db: D1Database, challenge: string, purpose: string, memberId?: string) {
	const id = newId();
	await run(db, 'INSERT INTO challenge (id, challenge, purpose, member_id, expires_at) VALUES (?, ?, ?, ?, ?)', [
		id,
		challenge,
		purpose,
		memberId ?? null,
		Date.now() + 5 * 60 * 1000
	]);
	return id;
}

/** A challenge works once, for one purpose, for five minutes. */
async function takeChallenge(db: D1Database, id: string, purpose: string) {
	const row = await one<{ challenge: string; member_id: string | null; expires_at: number; purpose: string }>(
		db,
		'DELETE FROM challenge WHERE id = ? RETURNING challenge, member_id, expires_at, purpose',
		[id]
	);
	if (!row || row.purpose !== purpose || row.expires_at < Date.now()) return null;
	return row;
}

export async function passkeyRegistrationOptions(
	db: D1Database,
	rp: { rpID: string },
	siteName: string,
	person: { memberId: string; name: string },
	purpose: string
) {
	const options = await generateRegistrationOptions({
		rpName: siteName,
		rpID: rp.rpID,
		userName: person.name,
		userDisplayName: person.name,
		userID: new TextEncoder().encode(person.memberId) as Uint8Array<ArrayBuffer>,
		attestationType: 'none',
		authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
	});
	const challengeId = await storeChallenge(db, options.challenge, purpose, person.memberId);
	return { options, challengeId };
}

export async function finishPasskeyRegistration(
	db: D1Database,
	rp: { origin: string; rpID: string },
	challengeId: string,
	purpose: string,
	response: RegistrationResponseJSON,
	label: string
) {
	const challenge = await takeChallenge(db, challengeId, purpose);
	if (!challenge?.member_id) return null;
	const result = await verifyRegistrationResponse({
		response,
		expectedChallenge: challenge.challenge,
		expectedOrigin: rp.origin,
		expectedRPID: rp.rpID,
		requireUserVerification: true
	});
	if (!result.verified || !result.registrationInfo) return null;
	const { credential } = result.registrationInfo;
	return {
		memberId: challenge.member_id,
		insert: stmt(
			db,
			'INSERT INTO passkey (id, member_id, public_key, counter, transports, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
			[
				credential.id,
				challenge.member_id,
				credential.publicKey.buffer.slice(
					credential.publicKey.byteOffset,
					credential.publicKey.byteOffset + credential.publicKey.byteLength
				) as ArrayBuffer,
				credential.counter,
				JSON.stringify(credential.transports ?? []),
				label,
				Date.now()
			]
		)
	};
}

export async function passkeySigninOptions(db: D1Database, rp: { rpID: string }, purpose: string) {
	const options = await generateAuthenticationOptions({
		rpID: rp.rpID,
		allowCredentials: [],
		userVerification: 'required'
	});
	return { options, challengeId: await storeChallenge(db, options.challenge, purpose) };
}

export async function finishPasskeySignin(
	db: D1Database,
	rp: { origin: string; rpID: string },
	challengeId: string,
	purpose: string,
	response: AuthenticationResponseJSON
): Promise<string | null> {
	const challenge = await takeChallenge(db, challengeId, purpose);
	if (!challenge) return null;
	const key = await one<{
		id: string;
		member_id: string;
		public_key: ArrayBuffer;
		counter: number;
		transports: string;
	}>(db, 'SELECT id, member_id, public_key, counter, transports FROM passkey WHERE id = ?', [response.id]);
	if (!key) return null;
	const result = await verifyAuthenticationResponse({
		response,
		expectedChallenge: challenge.challenge,
		expectedOrigin: rp.origin,
		expectedRPID: rp.rpID,
		requireUserVerification: true,
		credential: {
			id: key.id,
			publicKey: new Uint8Array(key.public_key),
			counter: key.counter,
			transports: JSON.parse(key.transports) as AuthenticatorTransport[]
		}
	});
	if (!result.verified) return null;
	await run(db, 'UPDATE passkey SET counter = ?, last_used_at = ? WHERE id = ?', [
		result.authenticationInfo.newCounter,
		Date.now(),
		key.id
	]);
	return key.member_id;
}

export interface InviteGrants {
	roles?: { collectionId: string; role: 'steward' | 'contributor' }[];
	circles?: string[];
	/** Made with the organization's safe key: starts the wait for a steward's place, and gives nothing yet. */
	safeKey?: string;
	/** For a sign-in link: what the account opened when it was made. This grants nothing. */
	reach?: string[];
}

export interface InviteRow {
	token_hash: string;
	id: string;
	kind: 'join' | 'recover';
	collection_id: string | null;
	label: string;
	grants: string;
	member_id: string | null;
	expires_at: number;
	used_at: number | null;
}

/**
 * Everything one account opens: 'owner', and each collection and circle. A steward
 * can do all a contributor can, so losing the bigger role never looks like a new one.
 */
export async function accountReach(db: D1Database, memberId: string): Promise<{ what: string; collection_id: string | null }[]> {
	const { results } = await stmt(
		db,
		`SELECT 'owner' AS what, NULL AS collection_id FROM member WHERE id = ?1 AND is_owner = 1
		 UNION ALL SELECT 'member ' || collection_id, collection_id FROM collection_role WHERE member_id = ?1
		 UNION ALL SELECT 'steward ' || collection_id, collection_id FROM collection_role WHERE member_id = ?1 AND role = 'steward'
		 UNION ALL SELECT 'circle ' || circle.id, circle.collection_id FROM circle_member JOIN circle ON circle.id = circle_member.circle_id WHERE circle_member.member_id = ?1`,
		[memberId]
	).all<{ what: string; collection_id: string | null }>();
	return results;
}

/**
 * A sign-in link hands over a whole account. One made by a steward opens only what
 * the account opened on the day it was made, so it stops working if that has grown.
 * A person's own recovery code, and the owner's script, make links with no collection.
 */
export async function hasOutgrown(db: D1Database, invite: InviteRow): Promise<boolean> {
	if (invite.kind !== 'recover' || !invite.member_id || invite.collection_id === null) return false;
	const { reach } = JSON.parse(invite.grants) as InviteGrants;
	return (await accountReach(db, invite.member_id)).some((now) => (reach ? !reach.includes(now.what) : now.collection_id !== invite.collection_id));
}

export async function createInvite(
	db: D1Database,
	options: {
		kind: 'join' | 'recover';
		label: string;
		collectionId?: string;
		grants?: InviteGrants;
		memberId?: string;
		createdBy: string | null;
		days?: number;
	}
): Promise<{ id: string; token: string; expiresAt: number }> {
	const token = randomToken();
	const id = newId();
	const now = Date.now();
	const expiresAt = now + (options.days ?? 7) * DAY;
	await run(
		db,
		`INSERT INTO invite (token_hash, id, kind, collection_id, label, grants, member_id, created_by, created_at, expires_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		[
			await sha256Hex(token),
			id,
			options.kind,
			options.collectionId ?? null,
			options.label,
			JSON.stringify(options.grants ?? {}),
			options.memberId ?? null,
			options.createdBy,
			now,
			expiresAt
		]
	);
	return { id, token, expiresAt };
}

export async function findInvite(db: D1Database, token: string): Promise<InviteRow | null> {
	const invite = await one<InviteRow>(db, 'SELECT * FROM invite WHERE token_hash = ?', [
		await sha256Hex(token)
	]);
	if (!invite || invite.used_at || invite.expires_at < Date.now()) return null;
	return invite;
}

/** Claims an invite for one person. Two people racing for a link cannot both win. */
export async function spendInvite(db: D1Database, invite: InviteRow): Promise<boolean> {
	const spent = await one(db, 'UPDATE invite SET used_at = ? WHERE token_hash = ? AND used_at IS NULL RETURNING id', [
		Date.now(),
		invite.token_hash
	]);
	return spent !== null;
}

/** Statements that hand out what the invite grants. Spend the invite first. */
export function acceptInviteStatements(db: D1Database, invite: InviteRow, memberId: string) {
	const grants = JSON.parse(invite.grants) as InviteGrants;
	const now = Date.now();
	const statements = (grants.roles ?? []).map((grant) =>
		stmt(
			db,
			`INSERT INTO collection_role (collection_id, member_id, role, added_at) VALUES (?, ?, ?, ?)
			 ON CONFLICT(collection_id, member_id) DO UPDATE SET role = excluded.role`,
			[grant.collectionId, memberId, grant.role, now]
		)
	);
	for (const circleId of grants.circles ?? []) {
		statements.push(
			stmt(db, 'INSERT OR IGNORE INTO circle_member (circle_id, member_id, added_at) VALUES (?, ?, ?)', [
				circleId,
				memberId,
				now
			])
		);
	}
	if (grants.safeKey) statements.push(askWithKey(db, grants.safeKey, memberId));
	return statements;
}

export async function issueRecoveryCode(db: D1Database, memberId: string): Promise<string> {
	const bytes = crypto.getRandomValues(new Uint8Array(15));
	const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
	const raw = [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
	const code = raw.match(/.{5}/g)!.join('-');
	await run(db, 'UPDATE recovery_code SET used_at = ? WHERE member_id = ? AND used_at IS NULL', [Date.now(), memberId]);
	await run(db, 'INSERT INTO recovery_code (code_hash, member_id, created_at) VALUES (?, ?, ?)', [
		await sha256Hex(code),
		memberId,
		Date.now()
	]);
	return code;
}

export async function redeemRecoveryCode(db: D1Database, code: string): Promise<string | null> {
	const row = await one<{ member_id: string }>(
		db,
		'UPDATE recovery_code SET used_at = ? WHERE code_hash = ? AND used_at IS NULL RETURNING member_id',
		[Date.now(), await sha256Hex(code.trim().toUpperCase())]
	);
	return row?.member_id ?? null;
}

/** Compares without leaking how much of the secret matched. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
	const [left, right] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
	let difference = 0;
	for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
	return difference === 0;
}
