import { error } from '@sveltejs/kit';
import { phrase } from '#lib/i18n/say.ts';
import { one, sha256Hex } from '#lib/server/db.ts';
import { filesToGive, streamBlob } from '#lib/server/files.ts';
import { limitStrict } from '#lib/server/guards.ts';
import type { PermitRow } from '#lib/server/rights.ts';
import type { RequestHandler } from './$types';

/** One file, for somebody the stewards gave permission and the original to. */
export const GET: RequestHandler = async (event) => {
	await limitStrict(event, 'asked-file');
	const { db, env } = event.locals;
	const permit = await one<PermitRow>(db, 'SELECT permit.* FROM request JOIN permit ON permit.request_id = request.id WHERE request.answer_hash = ?', [await sha256Hex(event.params.token)]);
	const file = permit?.item_id ? (await filesToGive(db, permit.item_id, permit)).get(event.params.id) : undefined;
	if (!file) error(404, phrase('We could not find that.'));
	return streamBlob(env, file, event.request, true);
};
