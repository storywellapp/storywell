import { error, fail } from '@sveltejs/kit';
import { hasRecentConfirmation, requireMember, requireSteward, text } from '#lib/server/guards.ts';
import { letInNow, makeSafeKey, safeKeyOf, stopKey, WAIT_DAYS } from '#lib/server/safe-key.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	return { key: await safeKeyOf(locals.db, active.id), waitDays: WAIT_DAYS, origin: url.origin };
};

export const actions: Actions = {
	make: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		const whole = viewer.isOwner && form.get('whole') === 'yes';
		const keptWhere = text(form, 'where', 200);
		return { code: await makeSafeKey(event.locals.db, viewer, collectionId, { whole, keptWhere }), whole, keptWhere };
	},
	// These two are also pressed in the notice on every page of the Desk.
	stop: async (event) => {
		const viewer = requireMember(event);
		if (!(await stopKey(event.locals.db, viewer, text(await event.request.formData(), 'use', 40)))) error(404, 'We could not find that.');
		return { stopped: true };
	},
	letIn: async (event) => {
		const viewer = requireMember(event);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		if (!(await letInNow(event.locals.db, viewer, text(await event.request.formData(), 'use', 40)))) error(404, 'We could not find that.');
		return { letIn: true };
	}
};
