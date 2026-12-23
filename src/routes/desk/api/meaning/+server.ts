import { json } from '@sveltejs/kit';
import { requireOwner } from '#lib/server/guards.ts';
import { progress, readSome } from '#lib/server/meaning.ts';
import type { RequestHandler } from './$types';

/** Reads a little now. The page asks again until everything is read. */
export const POST: RequestHandler = async (event) => {
	requireOwner(event);
	const { env } = event.locals;
	const { more } = await readSome(env, env.MEANING ? { steps: 100, until: Date.now() + 5000 } : { steps: 4 });
	return json({ more, progress: await progress(env) });
};
