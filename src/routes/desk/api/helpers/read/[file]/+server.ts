import { error, json } from '@sveltejs/kit';
import { acceptDraft, correctDraft, dropDraft, keepBrowserReading, pagesDone, pictureFrom, readPage } from '#lib/server/helpers.ts';
import { requireFile } from '#lib/server/scans.ts';
import type { RequestHandler } from './$types';

/** Which pages are done, so that a long job goes on where it stopped. */
export const GET: RequestHandler = async (event) => {
	const { file } = await requireFile(event, event.params.file);
	return json({ pages: await pagesDone(event.locals.db, file.id) });
};

/** A picture of one page, to be read by a service and forgotten, or the words this person's own browser made of it. */
export const POST: RequestHandler = async (event) => {
	const { viewer, item, steward, file } = await requireFile(event, event.params.file);
	const working = { env: event.locals.env, viewer, item, steward };
	const page = Number(event.url.searchParams.get('page'));
	if (event.request.headers.get('content-type')?.startsWith('application/json')) {
		const { body } = (await event.request.json()) as { body?: unknown };
		if (typeof body !== 'string') error(400, 'That is not the text of a page.');
		return json(await keepBrowserReading(working, file, page, body));
	}
	return json(await readPage(working, file, page, await pictureFrom(event.request), event.url.searchParams.get('sure') ?? ''));
};

/** Corrections to a draft, or a person's word that they have checked it. */
export const PUT: RequestHandler = async (event) => {
	const { viewer, item, steward, file } = await requireFile(event, event.params.file);
	const { page, body, checked } = (await event.request.json()) as { page?: unknown; body?: unknown; checked?: unknown };
	if (typeof body !== 'string' || !Number.isInteger(page)) error(400, 'That is not the text of a page.');
	if (checked === true) return json(await acceptDraft({ env: event.locals.env, viewer, item, steward }, file, page as number, body));
	await correctDraft(event.locals.db, file, page as number, body);
	return json({});
};

export const DELETE: RequestHandler = async (event) => {
	const { file } = await requireFile(event, event.params.file);
	await dropDraft(event.locals.db, file.id, Number(event.url.searchParams.get('page')), 'read');
	return json({});
};
