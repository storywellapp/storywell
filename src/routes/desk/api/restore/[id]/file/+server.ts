import { error } from '@sveltejs/kit';
import { requireOwner } from '#lib/server/guards.ts';
import { openRestore, proofOwner } from '#lib/server/restore.ts';
import { handleUpload } from '#lib/server/upload.ts';
import type { RequestHandler } from './$types';

const take: RequestHandler = async (event) => {
	const viewer = requireOwner(event);
	const restore = await openRestore(event.locals.db, viewer, event.params.id);
	if (!restore) error(404, 'We could not find that.');
	return handleUpload(event.locals.env, event.request, event.url, proofOwner(restore.id));
};

export const PUT = take;
export const POST = take;
