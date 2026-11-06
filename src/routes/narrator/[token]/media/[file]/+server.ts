import { error } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { streamBlob } from '#lib/server/files.ts';
import { findByReviewToken } from '#lib/server/interviews.ts';
import type { RequestHandler } from './$types';

/** The narrator hears their whole interview, private parts included. It is theirs. */
export const GET: RequestHandler = async ({ locals, params, request }) => {
	const interview = await findByReviewToken(locals.db, params.token);
	if (!interview || interview.review_status === 'withdrawn' || interview.status === 'withdrawn') error(404, 'We could not find that.');
	const file = await one<{ sha256: string; name: string; mime: string; size: number }>(
		locals.db,
		`SELECT file.sha256, file.name, blob.mime, blob.size FROM file JOIN blob ON blob.sha256 = file.sha256
		 WHERE file.id = ? AND file.item_id = ? AND file.role = 'original' AND (blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%')`,
		[params.file, interview.item_id]
	);
	if (!file) error(404, 'We could not find that.');
	return streamBlob(locals.env, file, request, false);
};
