import { fail, redirect } from '@sveltejs/kit';
import { endSession, issueRecoveryCode } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { all, one, run } from '#lib/server/db.ts';
import { hasRecentConfirmation, requireMember, text } from '#lib/server/guards.ts';
import { settleKeys, waitingAs } from '#lib/server/safe-key.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const viewer = requireMember(event);
	const db = event.locals.db;
	// Someone whose three days are over sees it here first.
	const before = await waitingAs(db, viewer.memberId!);
	if (before.some((use) => use.opens_at <= Date.now()) && (await settleKeys(db)) > 0) redirect(303, '/account');
	const [passkeys, roles, circles] = await Promise.all([
		all<{ id: string; label: string; created_at: number; last_used_at: number | null }>(
			db,
			'SELECT id, label, created_at, last_used_at FROM passkey WHERE member_id = ? ORDER BY created_at',
			[viewer.memberId]
		),
		all<{ title: string; role: string }>(
			db,
			`SELECT collection.title, collection_role.role FROM collection_role
			 JOIN collection ON collection.id = collection_role.collection_id WHERE member_id = ?`,
			[viewer.memberId]
		),
		all<{ name: string; title: string }>(
			db,
			`SELECT circle.name, collection.title FROM circle_member
			 JOIN circle ON circle.id = circle_member.circle_id
			 JOIN collection ON collection.id = circle.collection_id WHERE circle_member.member_id = ?`,
			[viewer.memberId]
		)
	]);
	return { passkeys, roles, circles, waiting: before };
};

export const actions: Actions = {
	rename: async (event) => {
		const viewer = requireMember(event);
		const form = await event.request.formData();
		const name = text(form, 'name', 120);
		if (!name) return fail(400, { problem: 'Please enter a name.' });
		await run(event.locals.db, 'UPDATE member SET name = ? WHERE id = ?', [name, viewer.memberId]);
		return { saved: true };
	},
	removePasskey: async (event) => {
		const viewer = requireMember(event);
		const form = await event.request.formData();
		const count = await one<{ n: number }>(event.locals.db, 'SELECT COUNT(*) AS n FROM passkey WHERE member_id = ?', [
			viewer.memberId
		]);
		if ((count?.n ?? 0) <= 1) return fail(400, { problem: 'You need at least one passkey to sign in.' });
		await run(event.locals.db, 'DELETE FROM passkey WHERE id = ? AND member_id = ?', [text(form, 'id'), viewer.memberId]);
		await record(event.locals.db, { actor: viewer, action: 'passkey.removed', targetType: 'member', targetId: viewer.memberId! });
		return { saved: true };
	},
	newCode: async (event) => {
		const viewer = requireMember(event);
		if (!hasRecentConfirmation(event)) return fail(403, { needsConfirm: true });
		const recoveryCode = await issueRecoveryCode(event.locals.db, viewer.memberId!);
		await record(event.locals.db, { actor: viewer, action: 'recovery.code_replaced', targetType: 'member', targetId: viewer.memberId! });
		return { recoveryCode };
	},
	signOut: async (event) => {
		await endSession(event.locals.db, event.cookies, event.url, event.locals.sessionHash);
		redirect(303, '/');
	}
};
