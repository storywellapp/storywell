import { ANONYMOUS } from '#lib/server/access.ts';
import { mayAsk, notFound, openTo, preflight, publicFile, sitesForFile } from '#lib/server/embed.ts';
import { chooseFile } from '#lib/server/files.ts';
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

/** Says yes only to what GET would answer, so that asking first cannot tell a closed file from a missing one. */
export const OPTIONS: RequestHandler = async ({ locals, params, request }) => {
	const owner = await sitesForFile(locals.db, params.id);
	if (!owner || !mayAsk(request, owner.sites)) return notFound();
	return (await chooseFile(locals.db, ANONYMOUS, params.id, { original: false, bucket: locals.env.FILES })) ? preflight(request) : notFound();
};
