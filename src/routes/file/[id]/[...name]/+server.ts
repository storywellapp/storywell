import { serveFile } from '#lib/server/files.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, params, request, url }) =>
	serveFile(locals.env, locals.viewer, params.id, request, url.searchParams.has('download'));
