import { fail } from '@sveltejs/kit';
import { requireOwner } from '#lib/server/guards.ts';
import { progress, turnOff, turnOn } from '#lib/server/meaning.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	requireOwner(event);
	return { progress: await progress(event.locals.env) };
};

export const actions: Actions = {
	on: async (event) => {
		const problem = await turnOn(event.locals.env, requireOwner(event));
		return problem ? fail(400, { problem }) : { on: true };
	},
	off: async (event) => {
		await turnOff(event.locals.env, requireOwner(event));
		return { off: true };
	}
};
