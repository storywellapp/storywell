import tool from '../../../bin/storywell.mjs?raw';
import type { RequestHandler } from './$types';

/**
 * The tool that copies an archive to somebody's computer and checks the copy.
 * Every archive hands out its own, so nobody has to fetch it, with a key to
 * everything in hand, from anywhere else.
 */
export const GET: RequestHandler = () =>
	new Response(tool, {
		headers: {
			'Content-Type': 'text/javascript; charset=utf-8',
			'Content-Disposition': 'attachment; filename="storywell.mjs"',
			'Cache-Control': 'no-cache'
		}
	});
