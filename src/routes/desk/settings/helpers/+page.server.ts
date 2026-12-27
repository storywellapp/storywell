import { error, fail } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { hasRecentConfirmation, requireSteward, text } from '#lib/server/guards.ts';
import { forgetOwn, saveOwn } from '#lib/server/decisions.ts';
import { forgetService, helpFor, saveHelp, saveService } from '#lib/server/helpers.ts';
import { homeOf, isOn } from '#lib/server/meaning.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const [help, meaning, collection] = await Promise.all([
		helpFor(locals.db, locals.env, active.id),
		isOn(locals.db),
		one<{ machine_transcripts: number }>(locals.db, 'SELECT machine_transcripts FROM collection WHERE id = ?', [active.id])
	]);
	return { help, selfHosted: locals.env.SELF_HOSTED === '1', meaning: meaning ? homeOf(locals.env) : null, transcripts: collection?.machine_transcripts === 1 };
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
			decide: text(form, 'decide', 20),
			translate: text(form, 'translate', 20),
			onReview: form.get('on_review') === 'on',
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
	own: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		if (!hasRecentConfirmation(event)) return fail(403, { ownProblem: 'Please confirm with your passkey.' });
		const problem = await saveOwn(event.locals.env, viewer, collectionId, text(form, 'address', 300));
		if (problem) return fail(400, { ownProblem: problem });
		return { ownAdded: true };
	},
	forgetOwn: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await forgetOwn(event.locals.db, viewer, collectionId);
		return { ownForgotten: true };
	},
	forget: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await forgetService(event.locals.db, viewer, collectionId);
		return { forgotten: true };
	}
};
