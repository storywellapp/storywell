import { error } from '@sveltejs/kit';
import { all, one } from '#lib/server/db.ts';
import { shownCue } from '#lib/server/interviews.ts';
import { fileForAnySite } from '#lib/server/public-files.ts';
import { toVtt, type Cue } from '#lib/shared/transcript.ts';
import type { RequestHandler } from './$types';

/** The transcript for viewers on other websites. Only the lines anyone may read. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const file = await one<{ id: string }>(
		locals.db,
		'SELECT file.id FROM file JOIN item ON item.id = file.item_id WHERE file.id = ? AND item.accession = ?',
		[params.file, params.accession]
	);
	if (!file || !(await fileForAnySite(locals.env, file.id, false))) error(404, 'We could not find that.');
	const cues = await all<Cue>(locals.db, `SELECT start_ms, end_ms, speaker, body FROM cue WHERE file_id = ? AND ${shownCue()} ORDER BY start_ms`, [file.id]);
	if (cues.length === 0) error(404, 'We could not find that.');
	return new Response(toVtt(cues), {
		headers: { 'Content-Type': 'text/vtt; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }
	});
};
