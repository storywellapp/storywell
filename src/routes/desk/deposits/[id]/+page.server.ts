import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, one, run } from '#lib/server/db.ts';
import { requireSteward } from '#lib/server/guards.ts';
import type { Actions, PageServerLoad } from './$types';

const DAY = 86400000;

interface DepositRow {
	id: string;
	collection_id: string;
	status: string;
	depositor_name: string;
	depositor_contact: string | null;
	relation: string;
	message: string;
	terms: string;
	shown_in: string;
	agreement_hash: string | null;
	created_at: number;
	decided_at: number | null;
	agreement_id: string | null;
}

async function loadDeposit(event: RequestEvent) {
	const deposit = await one<DepositRow>(event.locals.db, 'SELECT * FROM deposit WHERE id = ?', [event.params.id!]);
	if (!deposit) error(404, 'We could not find that.');
	return { deposit, viewer: requireSteward(event, deposit.collection_id) };
}

export const load: PageServerLoad = async (event) => {
	const { deposit } = await loadDeposit(event);
	const [items, agreement] = await Promise.all([
		all<{ id: string; accession: string; title: string; status: string }>(
			event.locals.db,
			'SELECT id, accession, title, status FROM item WHERE deposit_id = ?',
			[deposit.id]
		),
		deposit.agreement_id
			? one<{ version: number; body: string }>(event.locals.db, 'SELECT version, body FROM agreement WHERE id = ?', [deposit.agreement_id])
			: Promise.resolve(null)
	]);
	return { deposit: { ...deposit, terms: JSON.parse(deposit.terms) as Record<string, boolean> }, items, agreement };
};

async function decide(event: RequestEvent, status: 'accepted' | 'declined') {
	const { deposit, viewer } = await loadDeposit(event);
	if (deposit.status !== 'received') return fail(400, { problem: 'This has already been decided.' });
	const now = Date.now();
	await run(
		event.locals.db,
		'UPDATE deposit SET status = ?, decided_by = ?, decided_at = ?, purge_contact_at = ? WHERE id = ?',
		[status, viewer.memberId, now, now + 30 * DAY, deposit.id]
	);
	await record(event.locals.db, {
		actor: viewer,
		action: `deposit.${status}`,
		targetType: 'deposit',
		targetId: deposit.id,
		collectionId: deposit.collection_id
	});
	return { saved: true };
}

export const actions: Actions = {
	accept: (event) => decide(event, 'accepted'),
	decline: (event) => decide(event, 'declined')
};
