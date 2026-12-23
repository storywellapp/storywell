import { phrase } from '#lib/i18n/say.ts';
import { error } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { DEPOSIT_FILE_LIMIT, DEPOSIT_LINK_LIMIT, requireDepositLink } from '#lib/server/deposits.ts';
import { limitStrict } from '#lib/server/guards.ts';
import { handleUpload } from '#lib/server/upload.ts';
import type { RequestHandler } from './$types';

const accept: RequestHandler = async (event) => {
	const step = event.url.searchParams.get('step') ?? 'single';
	if (step !== 'part') await limitStrict(event, 'deposit-upload');
	const db = event.locals.db;
	const link = await requireDepositLink(db, event.params.token);

	const incoming = step === 'single' ? Number(event.request.headers.get('content-length')) : step === 'create' ? Number(event.url.searchParams.get('size')) : 0;
	if (incoming > 0) {
		const room = await one(
			db,
			'UPDATE deposit_link SET bytes_received = bytes_received + ? WHERE id = ? AND bytes_received + ? <= ? RETURNING id',
			[incoming, link.id, incoming, DEPOSIT_LINK_LIMIT]
		);
		if (!room) error(413, phrase('This link has taken in as much as it can. Ask a steward for a new one.'));
	}
	return handleUpload(event.locals.env, event.request, event.url, `link:${link.id}`, DEPOSIT_FILE_LIMIT);
};

export const PUT = accept;
export const POST = accept;
