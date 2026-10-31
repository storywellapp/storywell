import { DEPOSIT_FILE_LIMIT, requireDepositLink } from '#lib/server/deposits.ts';
import { limitStrict } from '#lib/server/guards.ts';
import { handleUpload } from '#lib/server/upload.ts';
import type { RequestHandler } from './$types';

const accept: RequestHandler = async (event) => {
	if (event.url.searchParams.get('step') !== 'part') await limitStrict(event, 'deposit-upload');
	const link = await requireDepositLink(event.locals.db, event.params.token);
	return handleUpload(event.locals.env, event.request, event.url, `link:${link.id}`, DEPOSIT_FILE_LIMIT);
};

export const PUT = accept;
export const POST = accept;
