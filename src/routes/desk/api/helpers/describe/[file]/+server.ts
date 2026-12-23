import { json } from '@sveltejs/kit';
import { describePicture, dropDraft, pictureFrom } from '#lib/server/helpers.ts';
import { requireFile } from '#lib/server/scans.ts';
import type { RequestHandler } from './$types';

/** Drafts what a picture shows. The words go into the record only when a person saves them there. */
export const POST: RequestHandler = async (event) => {
	const { viewer, item, steward, file } = await requireFile(event, event.params.file);
	return json(await describePicture({ env: event.locals.env, viewer, item, steward }, file, await pictureFrom(event.request), event.url.searchParams.get('sure') ?? ''));
};

export const DELETE: RequestHandler = async (event) => {
	const { file } = await requireFile(event, event.params.file);
	await dropDraft(event.locals.db, file.id, 1, 'describe');
	return json({});
};
