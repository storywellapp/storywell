// Answers at /embed/v1.js. The dot is written [x+2e] because Cloudflare's adapter stops the build when a folder's name ends in .js.
import { embedScript } from '#lib/exhibit/embed-script.ts';
import { sha256Hex } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

let etag = '';

/** The script other websites load. It holds no material from the archive, so it may be kept for an hour. */
export const GET: RequestHandler = async ({ request }) => {
	etag ||= `"${(await sha256Hex(embedScript)).slice(0, 32)}"`;
	const headers = {
		'Content-Type': 'text/javascript; charset=utf-8',
		'Cache-Control': 'public, max-age=3600',
		'Cross-Origin-Resource-Policy': 'cross-origin',
		'Access-Control-Allow-Origin': '*',
		ETag: etag
	};
	if (request.headers.get('if-none-match')?.replace(/^W\//, '') === etag) return new Response(null, { status: 304, headers });
	return new Response(embedScript, { headers });
};
