import { error, json } from '@sveltejs/kit';
import { draftPiece, loadWork } from '#lib/server/transcripts.ts';
import type { RequestHandler } from './$types';

/** One short piece of sound, to be written down and forgotten. It is never stored. */
export const POST: RequestHandler = async (event) => {
	const work = await loadWork(event, event.params.file);
	if (Number(event.request.headers.get('content-length') ?? 0) > 2_200_000) error(413, 'That piece is too long.');
	const start = Number(event.url.searchParams.get('start'));
	const end = Number(event.url.searchParams.get('end'));
	const wav = await event.request.arrayBuffer();
	if (wav.byteLength > 2_200_000) error(413, 'That piece is too long.');
	return json(await draftPiece(event.locals.db, event.locals.env, work, start, end, wav));
};
