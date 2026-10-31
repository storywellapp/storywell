import { error, type RequestEvent } from '@sveltejs/kit';
import { ANONYMOUS } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { all, one, run, sha256Hex } from '#lib/server/db.ts';
import { limitStrict } from '#lib/server/guards.ts';
import { withdrawItem, type ItemRow } from '#lib/server/items.ts';
import type { Actions, PageServerLoad } from './$types';

async function loadDeposit(event: RequestEvent) {
	const hash = await sha256Hex(event.params.token!);
	const deposit = await one<{
		id: string;
		collection_id: string;
		status: string;
		depositor_name: string;
		created_at: number;
		terms: string;
	}>(event.locals.db, 'SELECT id, collection_id, status, depositor_name, created_at, terms FROM deposit WHERE receipt_hash = ?', [hash]);
	if (!deposit) error(404, 'We could not find that.');
	return deposit;
}

export const load: PageServerLoad = async (event) => {
	const deposit = await loadDeposit(event);
	const items = await all<{ accession: string; title: string; status: string }>(
		event.locals.db,
		'SELECT accession, title, status FROM item WHERE deposit_id = ?',
		[deposit.id]
	);
	return { deposit: { ...deposit, terms: JSON.parse(deposit.terms) as Record<string, boolean> }, items, url: event.url.href };
};

export const actions: Actions = {
	withdraw: async (event) => {
		await limitStrict(event, 'receipt');
		const deposit = await loadDeposit(event);
		if (deposit.status === 'withdrawn') return { done: true };
		const db = event.locals.db;
		const viewer = { ...ANONYMOUS, name: deposit.depositor_name };
		const items = await all<ItemRow>(db, "SELECT * FROM item WHERE deposit_id = ? AND status != 'withdrawn'", [deposit.id]);
		for (const item of items) {
			await withdrawItem(db, viewer, item, 'Withdrawn by the person who gave it.');
		}
		await run(db, "UPDATE deposit SET status = 'withdrawn', purge_contact_at = ? WHERE id = ?", [
			Date.now() + 30 * 86400000,
			deposit.id
		]);
		await record(db, {
			actor: { memberId: null, name: deposit.depositor_name },
			action: 'deposit.withdrawn',
			targetType: 'deposit',
			targetId: deposit.id,
			collectionId: deposit.collection_id
		});
		return { done: true };
	}
};
