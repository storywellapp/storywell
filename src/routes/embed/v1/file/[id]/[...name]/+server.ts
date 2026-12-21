import { mayAsk, notFound, openTo, preflight, publicFile, sitesForFile } from '#lib/server/embed.ts';
import type { RequestHandler } from './$types';

/** Pictures, sound and captions for the websites a collection allows, as any visitor may have them. */
export const GET: RequestHandler = async ({ locals, params, request }) => {
	const owner = await sitesForFile(locals.db, params.id);
	if (!owner || !mayAsk(request, owner.sites)) return notFound();
	const response = await publicFile(locals.env, request, params.id, params.name);
	if (!response) return notFound();
	openTo(request, response.headers);
	response.headers.set('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Length, Content-Range, ETag');
	return response;
};

export const OPTIONS: RequestHandler = async ({ locals, params, request }) => {
	const owner = await sitesForFile(locals.db, params.id);
	return owner && mayAsk(request, owner.sites) ? preflight(request) : notFound();
};
