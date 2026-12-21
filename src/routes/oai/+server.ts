import { answerOai } from '#lib/server/oai.ts';
import type { RequestHandler } from './$types';

/** OAI-PMH 2.0. A question sent as a form is turned into a link in worker/index.ts. */
export const GET: RequestHandler = async ({ url, locals }) =>
	new Response(await answerOai(locals.db, locals.site, url.origin, url.searchParams), {
		headers: { 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-cache' }
	});
