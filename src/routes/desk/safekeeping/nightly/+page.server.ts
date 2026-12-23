import { error, fail } from '@sveltejs/kit';
import { hasRecentConfirmation, requireSteward, text } from '#lib/server/guards.ts';
import { forgetHome, homeFor, keepHome, KEPT_DAYS, saveHome } from '#lib/server/second-home.ts';
import { companyName, regionOf } from '#lib/shared/storage.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	return { home: await homeFor(locals.db, active.id), keptDays: KEPT_DAYS, selfHosted: locals.env.SELF_HOSTED === '1' };
};

export const actions: Actions = {
	save: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		const input = {
			company: companyName(text(form, 'company', 20)),
			endpoint: text(form, 'endpoint', 300),
			region: text(form, 'region', 60) || regionOf(text(form, 'endpoint', 300)),
			bucket: text(form, 'bucket', 80),
			folder: text(form, 'folder', 120),
			keyId: text(form, 'keyId', 200),
			secret: text(form, 'secret', 400)
		};
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		const problem = await saveHome(event.locals.env, viewer, collectionId, input);
		if (problem) return fail(400, { problem });
		return { started: true };
	},
	keep: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		await keepHome(event.locals.db, viewer, collectionId);
		return { started: true };
	},
	forget: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		await forgetHome(event.locals.db, viewer, collectionId);
		return { forgotten: true };
	}
};
