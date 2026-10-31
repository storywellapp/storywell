import { error } from '@sveltejs/kit';
import { requireMember } from '#lib/server/guards.ts';
import { handleUpload } from '#lib/server/upload.ts';
import type { RequestHandler } from './$types';

/** Anyone who can add to at least one collection may send bytes. Bytes alone show nothing. */
const accept: RequestHandler = async (event) => {
	const viewer = requireMember(event);
	if (viewer.steward.length === 0 && viewer.contributor.length === 0) error(404, 'We could not find that.');
	return handleUpload(event.locals.env, event.request, event.url, `member:${viewer.memberId}`);
};

export const PUT = accept;
export const POST = accept;
