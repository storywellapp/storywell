import { notFound, passOpens, publicFile, sitesForFile } from '#lib/server/embed.ts';
import type { RequestHandler } from './$types';

/** The same files for the version in a frame, which cannot say which website it is on. */
export const GET: RequestHandler = async ({ locals, params, request }) => {
	const owner = await sitesForFile(locals.db, params.id);
	if (!owner || !owner.sites.length || !(await passOpens(locals.db, params.pass, owner.id))) return notFound();
	const response = await publicFile(locals.env, request, params.id, params.name);
	if (!response) return notFound();
	response.headers.set('Access-Control-Allow-Origin', '*');
	response.headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
	response.headers.set('X-Robots-Tag', 'noindex');
	return response;
};
