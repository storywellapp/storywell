import { error } from '@sveltejs/kit';
import { phrase } from '#lib/i18n/say.ts';
import { permitOpens } from '#lib/server/access.ts';
import { one, sha256Hex } from '#lib/server/db.ts';
import { streamBlob } from '#lib/server/files.ts';
import { limitStrict } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

/** The original of one file, for somebody the stewards gave permission and the original to. */
export const GET: RequestHandler = async (event) => {
	await limitStrict(event, 'asked-file');
	const { db, env } = event.locals;
	const row = await one<{ answer: string; original: number; ends_at: number | null; taken_back_at: number | null; status: string; sha256: string; name: string; mime: string; size: number }>(
		db,
		`SELECT permit.answer, permit.original, permit.ends_at, permit.taken_back_at, item.status, file.sha256, file.name, blob.mime, blob.size
		 FROM request JOIN permit ON permit.request_id = request.id JOIN item ON item.id = permit.item_id
		 JOIN file ON file.item_id = item.id AND file.role = 'original' JOIN blob ON blob.sha256 = file.sha256
		 WHERE request.answer_hash = ? AND file.id = ?`,
		[await sha256Hex(event.params.token), event.params.id]
	);
	if (!row || !permitOpens(row, row)) error(404, phrase('We could not find that.'));
	return streamBlob(env, { sha256: row.sha256, name: row.name, mime: row.mime, size: row.size }, event.request, true);
};
