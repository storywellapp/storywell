import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { accountReach, createInvite, type InviteGrants } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run, stmt } from '#lib/server/db.ts';
import { hasRecentConfirmation, requireOwner, requireSteward, text } from '#lib/server/guards.ts';
import { GUEST_DAYS, LONGEST_GUEST, makeGuestLink, type GuestLink } from '#lib/server/guests.ts';
import { handover, stewardships, transferOwnership } from '#lib/server/owner.ts';
import type { Actions, PageServerLoad } from './$types';

/** What goes no further now that the person who set it up has left. */
async function stoppedWith(db: D1Database, collectionId: string, memberId: string) {
	const [home, service] = await Promise.all([
		one<{ company: string }>(db, 'SELECT company FROM second_home WHERE collection_id = ? AND created_by = ?', [collectionId, memberId]),
		one(db, 'SELECT 1 FROM helper_service WHERE collection_id = ? AND created_by = ?', [collectionId, memberId])
	]);
	return { nightly: home?.company ?? null, software: service !== null };
}

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	const db = locals.db;
	const me = locals.viewer.memberId;
	const owner = locals.viewer.isOwner && me ? await handover(db, me) : null;
	if (!active || !isSteward) {
		if (!owner) error(404, 'We could not find that.');
		// An owner who is not a steward here sees only how to hand the archive over.
		return { team: [], circles: [], circleMembers: [], pending: [], guests: [], guestDays: GUEST_DAYS, me, owner };
	}
	const [team, circles, circleMembers, pending, guests] = await Promise.all([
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
		),
		all<{ id: string; label: string; expires_at: number }>(
			db,
			'SELECT id, label, expires_at FROM invite WHERE collection_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 50',
			[active.id, Date.now()]
		),
		all<Omit<GuestLink, 'collection_id' | 'created_at' | 'revoked_at'>>(
			db,
			'SELECT id, circle_id, label, ends_at, opened, last_opened_at FROM guest_link WHERE collection_id = ? AND revoked_at IS NULL AND ends_at > ? ORDER BY created_at DESC LIMIT 200',
			[active.id, Date.now()]
		)
	]);
	return { team, circles, circleMembers, pending, guests, guestDays: GUEST_DAYS, me, owner };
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
		const role = text(form, 'role', 40);
		// A new steward can export everything, so a stolen session cannot make one.
		if (role === 'steward' && !hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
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
		const { token, id } = await createInvite(db, { kind: 'join', label, grants, collectionId, createdBy: viewer.memberId });
		await record(db, { actor: viewer, action: 'invite.created', targetType: 'invite', targetId: id, collectionId, detail: { role } });
		return { link: `${event.url.origin}/join/${token}` };
	},
	recover: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const db = event.locals.db;
		const memberId = text(form, 'member', 40);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		const role = await one(db, 'SELECT 1 FROM collection_role WHERE member_id = ? AND collection_id = ?', [memberId, collectionId]);
		if (!role) return fail(400, { problem: 'That person is not part of this collection.' });
		// A sign-in link hands over a whole account, so a steward can only make one
		// for someone whose whole account is inside this collection.
		const reach = await accountReach(db, memberId);
		if (reach.some((part) => part.collection_id !== collectionId)) {
			return fail(403, { problem: 'This person also has access elsewhere, so they need to use their recovery code.' });
		}
		const { token, id } = await createInvite(db, {
			kind: 'recover',
			label: 'Make a new passkey',
			grants: { reach: reach.map((part) => part.what) },
			memberId,
			collectionId,
			createdBy: viewer.memberId,
			days: 1
		});
		await record(db, { actor: viewer, action: 'recovery.link_created', targetType: 'member', targetId: memberId, collectionId, detail: { invite: id } });
		return { link: `${event.url.origin}/join/${token}` };
	},
	cancelInvite: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		await run(event.locals.db, 'DELETE FROM invite WHERE id = ? AND collection_id = ? AND used_at IS NULL', [text(form, 'id', 40), collectionId]);
		await record(event.locals.db, { actor: viewer, action: 'invite.cancelled', targetType: 'invite', targetId: text(form, 'id', 40), collectionId });
		return {};
	},
	letIn: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const db = event.locals.db;
		const circleId = text(form, 'circle', 40);
		if (!(await one(db, 'SELECT 1 FROM circle WHERE id = ? AND collection_id = ?', [circleId, collectionId]))) return fail(400, { problem: 'That circle is gone. Reload the page.' });
		const label = text(form, 'label', 200);
		if (!label) return fail(400, { problem: 'Say who the link is for, so that you know which one to end.' });
		// Whoever has the link can read everything the circle can, so a stolen session cannot make one.
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		const days = Math.min(LONGEST_GUEST, Math.max(1, Math.round(Number(text(form, 'days', 4))) || GUEST_DAYS));
		const token = await makeGuestLink(db, viewer, { collectionId, circleId, label, days });
		return { guestLink: `${event.url.origin}/guest/${token}`, guestCircle: circleId };
	},
	endGuest: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const id = text(form, 'id', 40);
		const ended = await one<{ circle_id: string; label: string }>(event.locals.db, 'UPDATE guest_link SET revoked_at = ? WHERE id = ? AND collection_id = ? AND revoked_at IS NULL RETURNING circle_id, label', [Date.now(), id, collectionId]);
		if (ended) await record(event.locals.db, { actor: viewer, action: 'guest.link_ended', targetType: 'circle', targetId: ended.circle_id, collectionId, detail: { link: id, for: ended.label } });
		return {};
	},
	removeRole: async (event) => {
		const form = await event.request.formData();
		const { collectionId, viewer } = collectionFrom(event, form);
		const db = event.locals.db;
		const memberId = text(form, 'member', 40);
		// Someone whose account is turned off cannot look after anything, so they do not count.
		const others = await one(
			db,
			`SELECT 1 FROM collection_role JOIN member ON member.id = collection_role.member_id
			 WHERE collection_id = ? AND role = 'steward' AND member_id != ? AND member.disabled_at IS NULL LIMIT 1`,
			[collectionId, memberId]
		);
		const target = await one<{ role: string }>(db, 'SELECT role FROM collection_role WHERE collection_id = ? AND member_id = ?', [collectionId, memberId]);
		if (target?.role === 'steward' && !others) return fail(400, { problem: 'A collection needs at least one steward.' });
		// Whatever they set up before leaving goes with them.
		await db.batch([
			stmt(db, 'DELETE FROM collection_role WHERE collection_id = ? AND member_id = ?', [collectionId, memberId]),
			stmt(db, 'DELETE FROM invite WHERE collection_id = ? AND created_by = ? AND used_at IS NULL', [collectionId, memberId]),
			stmt(db, 'DELETE FROM export_token WHERE collection_id = ? AND created_by = ?', [collectionId, memberId]),
			stmt(db, 'UPDATE deposit_link SET revoked_at = ? WHERE collection_id = ? AND created_by = ? AND revoked_at IS NULL', [Date.now(), collectionId, memberId]),
			stmt(db, 'UPDATE guest_link SET revoked_at = ? WHERE collection_id = ? AND created_by = ? AND revoked_at IS NULL', [Date.now(), collectionId, memberId]),
			stmt(db, 'UPDATE gathering_link SET revoked_at = ? WHERE created_by = ? AND revoked_at IS NULL AND gathering_id IN (SELECT id FROM gathering WHERE collection_id = ?)', [Date.now(), memberId, collectionId])
		]);
		await record(db, { actor: viewer, action: 'role.removed', targetType: 'member', targetId: memberId, collectionId });
		const stopped = await stoppedWith(db, collectionId, memberId);
		// Someone who has just left can no longer see this page.
		if (memberId === viewer.memberId) redirect(303, '/desk');
		return { stopped };
	},
	makeOwner: async (event) => {
		const viewer = requireOwner(event);
		const form = await event.request.formData();
		const db = event.locals.db;
		// A stolen session cannot give the archive away.
		if (!hasRecentConfirmation(event)) return fail(403, { ownerProblem: 'Please confirm with your passkey.' });
		const memberId = text(form, 'member', 40);
		const moved = await transferOwnership(db, viewer, memberId);
		if (!moved) {
			return fail(409, { ownerProblem: 'Nothing was changed. That person cannot be made the owner, or somebody else already has been. Reload this page to see how things are now.' });
		}
		await record(db, {
			actor: viewer,
			action: 'archive.owner_changed',
			targetType: 'member',
			targetId: memberId,
			detail: { from: viewer.memberId, to: memberId, invites_ended: moved.invitesEnded }
		});
		return { newOwner: moved.name, stillSteward: await stewardships(db, viewer.memberId!), hasDesk: viewer.steward.length + viewer.contributor.length > 0 };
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
