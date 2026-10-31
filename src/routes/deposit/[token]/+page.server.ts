import { one } from '#lib/server/db.ts';
import { findDepositLink } from '#lib/server/deposits.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const link = await findDepositLink(locals.db, params.token);
	if (!link) return { open: false as const };
	const [collection, agreement] = await Promise.all([
		one<{ title: string }>(locals.db, 'SELECT title FROM collection WHERE id = ?', [link.collection_id]),
		one<{ id: string; version: number; body: string }>(
			locals.db,
			'SELECT id, version, body FROM agreement WHERE collection_id = ? ORDER BY version DESC LIMIT 1',
			[link.collection_id]
		)
	]);
	return {
		open: true as const,
		token: params.token,
		note: link.note,
		collectionTitle: collection?.title ?? '',
		agreement
	};
};
