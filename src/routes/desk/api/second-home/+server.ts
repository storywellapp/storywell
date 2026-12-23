import { json } from '@sveltejs/kit';
import { requireSteward } from '#lib/server/guards.ts';
import { sendHome } from '#lib/server/second-home.ts';
import type { RequestHandler } from './$types';

/** Sends a little now. The page asks again until everything is there. */
export const POST: RequestHandler = async (event) => {
	const { collection } = (await event.request.json()) as { collection?: string };
	requireSteward(event, String(collection ?? ''));
	return json(await sendHome(event.locals.env, String(collection), { files: 20, bytes: 300 * 1024 * 1024, until: Date.now() + 15000 }));
};
