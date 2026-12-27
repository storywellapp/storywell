import { error } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { streamBlob } from '#lib/server/files.ts';
import { requireMember } from '#lib/server/guards.ts';
import { loadPermission } from '#lib/server/rights.ts';
import type { RequestHandler } from './$types';

/** An owner's letter is for stewards only. */
export const GET: RequestHandler = async (event) => {
	const permission = await loadPermission(event.locals.db, requireMember(event), event.params.id);
	const blob = await one<{ sha256: string; mime: string; size: number }>(event.locals.db, 'SELECT sha256, mime, size FROM blob WHERE sha256 = ?', [permission.letter_sha256]);
	if (!blob) error(404, 'We could not find that.');
	return streamBlob(event.locals.env, { ...blob, name: permission.letter_name || 'letter' }, event.request, false);
};
