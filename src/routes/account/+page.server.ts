import { fail, redirect } from '@sveltejs/kit';
import { alertsFor, askAddress, chooseAlerts, confirmAddress, forgetAddress, sendTest } from '#lib/server/alerts.ts';
import { endSession, issueRecoveryCode } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { all, one, run } from '#lib/server/db.ts';
import { hasRecentConfirmation, limitStrict, requireMember, text } from '#lib/server/guards.ts';
import { settleKeys, waitingAs } from '#lib/server/safe-key.ts';
import type { Actions, PageServerLoad } from './$types';

const chosen = (form: FormData) => ({ urgent: form.get('urgent') === 'on', daily: form.get('daily') === 'on' });

export const load: PageServerLoad = async (event) => {
	const viewer = requireMember(event);
	const db = event.locals.db;
	// Someone whose three days are over sees it here first.
	const before = await waitingAs(db, viewer.memberId!);
	if (before.some((use) => use.opens_at <= Date.now()) && (await settleKeys(db)) > 0) redirect(303, '/account');
	const [alerts, passkeys, roles, circles] = await Promise.all([
		alertsFor(db, viewer),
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
	return { alerts, passkeys, roles, circles, waiting: before };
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
	alertAddress: async (event) => {
		const viewer = requireMember(event);
		if (!viewer.steward.length) return fail(403, { alertProblem: 'Only stewards get these emails.' });
		await limitStrict(event, 'mail');
		const form = await event.request.formData();
		const alertProblem = await askAddress(event.locals.env, viewer, text(form, 'address', 200), chosen(form));
		return alertProblem ? fail(400, { alertProblem }) : { alertGood: 'The code is on its way.' };
	},
	alertCode: async (event) => {
		const viewer = requireMember(event);
		await limitStrict(event, 'mail');
		const alertProblem = await confirmAddress(event.locals.db, viewer, text(await event.request.formData(), 'code', 12));
		return alertProblem ? fail(400, { alertProblem }) : { alertGood: 'Your address is confirmed.' };
	},
	alertChoices: async (event) => {
		await chooseAlerts(event.locals.db, requireMember(event), chosen(await event.request.formData()));
		return { alertGood: 'Saved.' };
	},
	alertTest: async (event) => {
		const viewer = requireMember(event);
		await limitStrict(event, 'mail');
		const alerts = await alertsFor(event.locals.db, viewer);
		if (!alerts?.address) return fail(400, { alertProblem: 'Add your email address first.' });
		const sent = await sendTest(event.locals.env, alerts.address);
		return sent.ok ? { alertGood: `The test is on its way. ${sent.answer}` } : fail(400, { alertProblem: `The test was not sent. ${sent.reason}` });
	},
	alertForget: async (event) => {
		await forgetAddress(event.locals.db, requireMember(event));
		return { alertGood: 'Your address is deleted. You will get no more emails.' };
	},
	signOut: async (event) => {
		await endSession(event.locals.db, event.cookies, event.url, event.locals.sessionHash);
		redirect(303, '/');
	}
};
