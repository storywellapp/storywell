import { error, json } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import { requireFile, saveWords, type Words } from '#lib/server/scans.ts';
import type { RequestHandler } from './$types';

/** Which pages already have words, so that reading can carry on where it stopped. */
export const GET: RequestHandler = async (event) => {
	const { file } = await requireFile(event, event.params.id);
	const pages = await all<{ page: number }>(event.locals.db, 'SELECT DISTINCT page FROM passage WHERE file_id = ? ORDER BY page', [file.id]);
	return json({ pages: pages.map((row) => row.page) });
};

/** Keeps the words of some pages, typed by a person or read by software in their browser. */
export const POST: RequestHandler = async (event) => {
	const { viewer, item, file } = await requireFile(event, event.params.id);
	const body = (await event.request.json()) as Words;
	if (!Array.isArray(body.pages) || !['typed', 'machine'].includes(body.source)) error(400, 'That is not the text of a page.');
	const result = await saveWords(event.locals.db, viewer, item, file.id, body);
	if (!result.ok) error(400, result.reason);
	return json(result);
};
