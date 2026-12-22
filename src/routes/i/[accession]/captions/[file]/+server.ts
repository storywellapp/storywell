import { error } from '@sveltejs/kit';
import { chooseFile } from '#lib/server/files.ts';
import { all, one } from '#lib/server/db.ts';
import { shownCue } from '#lib/server/interviews.ts';
import { toVtt } from '#lib/shared/transcript.ts';
import type { RequestHandler } from './$types';

/** Captions carry only the lines anyone may read. Private lines never leave the Desk. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const file = await one<{ id: string }>(
		locals.db,
		'SELECT file.id FROM file JOIN item ON item.id = file.item_id WHERE file.id = ? AND item.accession = ?',
		[params.file, params.accession]
	);
	if (!file || !(await chooseFile(locals.db, locals.viewer, file.id, { original: false, bucket: locals.env.FILES }))) error(404, 'We could not find that.');
	const cues = await all<{ start_ms: number; end_ms: number; speaker: string; body: string }>(
		locals.db,
		`SELECT start_ms, end_ms, speaker, body FROM cue WHERE file_id = ? AND ${shownCue()} ORDER BY start_ms`,
		[file.id]
	);
	return new Response(toVtt(cues), {
		headers: { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' }
	});
};
