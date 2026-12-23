import { json } from '@sveltejs/kit';
import { publicCopy } from '#lib/server/copy.ts';
import { collectionFromToken } from '#lib/server/export.ts';
import { countUnseen, lookInside } from '#lib/server/files.ts';
import type { RequestHandler } from './$types';

/** What any visitor can see. It takes a key all the same, because putting it together is a lot of work. */
export const GET: RequestHandler = async ({ request, locals, url }) => {
	const collectionId = await collectionFromToken(request, locals.db);
	// A photograph may carry the place where it was made. Here somebody walks off with the file, so each is looked at first.
	const unseen = await countUnseen(locals.db, collectionId);
	if (unseen) {
		await lookInside(locals.env, 100, collectionId);
		const left = await countUnseen(locals.db, collectionId);
		// When storage does not answer, the copy is made without those.
		if (left && left < unseen) return json({ waiting: left }, { headers: { 'Cache-Control': 'no-store' } });
	}
	return json(await publicCopy(locals.db, collectionId, locals.env.PUBLIC_ORIGIN || url.origin), { headers: { 'Cache-Control': 'no-store' } });
};
