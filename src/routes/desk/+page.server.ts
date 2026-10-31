import { redirect } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active) return { queue: null };
	if (!isSteward) redirect(303, '/desk/items');
	const db = locals.db;
	const [review, deposits, requests, drafts] = await Promise.all([
		all<{ id: string; accession: string; title: string; updated_at: number; submitted_by: string | null; submitter: string | null }>(
			db,
			`SELECT item.id, item.accession, item.title, item.updated_at, item.submitted_by, member.name AS submitter
			 FROM item LEFT JOIN member ON member.id = item.submitted_by
			 WHERE item.collection_id = ? AND item.status = 'review' ORDER BY item.updated_at`,
			[active.id]
		),
		all<{ id: string; depositor_name: string; created_at: number; items: number; message: string }>(
			db,
			`SELECT deposit.id, deposit.depositor_name, deposit.created_at, deposit.message,
				(SELECT COUNT(*) FROM item WHERE item.deposit_id = deposit.id) AS items
			 FROM deposit WHERE deposit.collection_id = ? AND deposit.status = 'received' ORDER BY deposit.created_at`,
			[active.id]
		),
		all<{ id: string; kind: string; name: string; body: string; created_at: number; accession: string | null; title: string | null }>(
			db,
			`SELECT request.id, request.kind, request.name, request.body, request.created_at, item.accession, item.title
			 FROM request LEFT JOIN item ON item.id = request.item_id
			 WHERE request.collection_id = ? AND request.status = 'open' ORDER BY request.kind = 'removal' DESC, request.created_at`,
			[active.id]
		),
		all<{ id: string; accession: string; title: string; updated_at: number }>(
			db,
			`SELECT id, accession, title, updated_at FROM item WHERE collection_id = ? AND status = 'draft'
			 ORDER BY updated_at DESC LIMIT 50`,
			[active.id]
		)
	]);
	const tabs = ['review', 'deposits', 'requests', 'drafts'] as const;
	const counts = { review: review.length, deposits: deposits.length, requests: requests.length, drafts: drafts.length };
	const chosen = tabs.find((tab) => tab === url.searchParams.get('tab'));
	const tab = chosen ?? tabs.find((key) => counts[key] > 0) ?? 'review';
	return { queue: { review, deposits, requests, drafts }, counts, tab };
};
