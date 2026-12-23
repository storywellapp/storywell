import { error, fail } from '@sveltejs/kit';
import { hasRecentConfirmation, requireSteward, text } from '#lib/server/guards.ts';
import { forgetService, helpFor, saveHelp, saveService } from '#lib/server/helpers.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	return { help: await helpFor(locals.db, locals.env, active.id), selfHosted: locals.env.SELF_HOSTED === '1' };
};

export const actions: Actions = {
	save: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		const problem = await saveHelp(event.locals.db, event.locals.env, viewer, collectionId, {
			read: text(form, 'read', 20),
			describe: text(form, 'describe', 20),
			suggest: text(form, 'suggest', 20),
			limit: Number(text(form, 'limit', 10) || NaN)
		});
		if (problem) return fail(400, { problem });
		return { saved: true };
	},
	service: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.' });
		const problem = await saveService(event.locals.env, viewer, collectionId, {
			company: text(form, 'company', 20),
			address: text(form, 'address', 300),
			model: text(form, 'model', 120),
			second: text(form, 'second', 120),
			key: text(form, 'key', 400)
		});
		if (problem) return fail(400, { problem });
		return { added: true };
	},
	forget: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await forgetService(event.locals.db, viewer, collectionId);
		return { forgotten: true };
	}
};
