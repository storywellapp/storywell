import { requireOwner } from '#lib/server/guards.ts';
import { unfinishedRestores } from '#lib/server/restore.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const viewer = requireOwner(event);
	return { unfinished: await unfinishedRestores(event.locals.db, viewer) };
};
