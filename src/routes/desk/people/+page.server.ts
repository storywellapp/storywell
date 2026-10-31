import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { createInvite, type InviteGrants } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const db = locals.db;
	const [team, circles, circleMembers] = await Promise.all([
		all<{ id: string; name: string; role: string }>(
			db,
			`SELECT member.id, member.name, collection_role.role FROM collection_role
			 JOIN member ON member.id = collection_role.member_id
			 WHERE collection_role.collection_id = ? AND member.disabled_at IS NULL
			 ORDER BY collection_role.role DESC, member.name`,
			[active.id]
		),
		all<{ id: string; name: string; description: string }>(db, 'SELECT id, name, description FROM circle WHERE collection_id = ? ORDER BY name', [active.id]),
		all<{ circle_id: string; id: string; name: string }>(
			db,
			`SELECT circle_member.circle_id, member.id, member.name FROM circle_member
			 JOIN circle ON circle.id = circle_member.circle_id
			 JOIN member ON member.id = circle_member.member_id
			 WHERE circle.collection_id = ? ORDER BY member.name`,
			[active.id]
		)
	]);
	return { team, circles, circleMembers, me: locals.viewer.memberId };
};

function collectionFrom(event: RequestEvent, form: FormData) {
	const collectionId = text(form, 'collection', 40);
	return { collectionId, viewer: requireSteward(event, collectionId) };
}

export const actions: Actions = {
	invite: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const db = event.locals.db;
		const role = text(form, 'role', 20);
		const grants: InviteGrants = {};
		let label = '';
		const collection = await one<{ title: string }>(db, 'SELECT title FROM collection WHERE id = ?', [collectionId]);
		if (role === 'steward' || role === 'contributor') {
			grants.roles = [{ collectionId, role }];
			label = `You are invited to be a ${role} of ${collection?.title}.`;
		} else {
			const circle = await one<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE id = ? AND collection_id = ?', [role, collectionId]);
			if (!circle) return fail(400, { problem: 'Choose what this person can do.' });
			grants.circles = [circle.id];
			label = `You are invited to the ${circle.name} circle of ${collection?.title}.`;
		}
		const { token, id } = await createInvite(db, { kind: 'join', label, grants, createdBy: viewer.memberId });
		await record(db, { actor: viewer, action: 'invite.created', targetType: 'invite', targetId: id, collectionId, detail: { role } });
		return { link: `${event.url.origin}/join/${token}` };
	},
	recover: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const memberId = text(form, 'member', 40);
		const inCollection = await one(event.locals.db, 'SELECT 1 FROM collection_role WHERE collection_id = ? AND member_id = ?', [collectionId, memberId]);
		if (!inCollection) return fail(400, { problem: 'That person is not part of this collection.' });
		const { token, id } = await createInvite(event.locals.db, {
			kind: 'recover',
			label: 'Make a new passkey',
			memberId,
			createdBy: viewer.memberId,
			days: 1
		});
		await record(event.locals.db, { actor: viewer, action: 'recovery.link_created', targetType: 'member', targetId: memberId, collectionId, detail: { invite: id } });
		return { link: `${event.url.origin}/join/${token}` };
	},
	removeRole: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const memberId = text(form, 'member', 40);
		const stewards = await one<{ n: number }>(event.locals.db, "SELECT COUNT(*) AS n FROM collection_role WHERE collection_id = ? AND role = 'steward'", [collectionId]);
		const target = await one<{ role: string }>(event.locals.db, 'SELECT role FROM collection_role WHERE collection_id = ? AND member_id = ?', [collectionId, memberId]);
		if (target?.role === 'steward' && (stewards?.n ?? 0) <= 1) return fail(400, { problem: 'A collection needs at least one steward.' });
		await run(event.locals.db, 'DELETE FROM collection_role WHERE collection_id = ? AND member_id = ?', [collectionId, memberId]);
		await record(event.locals.db, { actor: viewer, action: 'role.removed', targetType: 'member', targetId: memberId, collectionId });
		return {};
	},
	addCircle: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const name = text(form, 'name', 120);
		if (!name) return fail(400, { problem: 'Name the circle.' });
		const id = newId();
		await run(event.locals.db, 'INSERT INTO circle (id, collection_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)', [
			id,
			collectionId,
			name,
			text(form, 'description', 300),
			Date.now()
		]);
		await record(event.locals.db, { actor: viewer, action: 'circle.created', targetType: 'circle', targetId: id, collectionId, detail: { name } });
		return {};
	},
	leaveCircle: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const circleId = text(form, 'circle', 40);
		const memberId = text(form, 'member', 40);
		await run(
			event.locals.db,
			'DELETE FROM circle_member WHERE member_id = ? AND circle_id IN (SELECT id FROM circle WHERE id = ? AND collection_id = ?)',
			[memberId, circleId, collectionId]
		);
		await record(event.locals.db, { actor: viewer, action: 'circle.member_removed', targetType: 'circle', targetId: circleId, collectionId });
		return {};
	}
};
