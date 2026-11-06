import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { one } from '#lib/server/db.ts';
import { streamBlob } from '#lib/server/files.ts';
import { requireMember } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

/** A signed consent form is for stewards only. */
export const GET: RequestHandler = async (event) => {
	const viewer = requireMember(event);
	const row = await one<{ collection_id: string; sha256: string; mime: string; size: number }>(
		event.locals.db,
		`SELECT item.collection_id, blob.sha256, blob.mime, blob.size FROM interview
		 JOIN item ON item.id = interview.item_id JOIN blob ON blob.sha256 = interview.consent_sha256 WHERE interview.item_id = ?`,
		[event.params.id]
	);
	if (!row || !isSteward(viewer, row.collection_id)) error(404, 'We could not find that.');
	return streamBlob(event.locals.env, { sha256: row.sha256, name: 'consent-form', mime: row.mime, size: row.size }, event.request, false);
};
