import { error, json } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { makeExportKey } from '#lib/server/export.ts';
import { hasRecentConfirmation, requireSteward } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

/** The key for a copy made in the browser. It is never shown. */
export const POST: RequestHandler = async (event) => {
	const { collection } = (await event.request.json()) as { collection?: string };
	const viewer = requireSteward(event, String(collection ?? ''));
	if (!hasRecentConfirmation(event)) error(403, 'Please confirm with your passkey.');
	const token = await makeExportKey(event.locals.db, String(collection), viewer.memberId);
	await record(event.locals.db, { actor: viewer, action: 'export.token_created', collectionId: String(collection) });
	return json({ token });
};
