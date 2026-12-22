import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { all } from '#lib/server/db.ts';
import { toMatch } from '#lib/server/search.ts';
import type { PageServerLoad } from './$types';

const STATUSES = ['draft', 'review', 'published', 'withdrawn'];

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active } = await parent();
	if (!active) error(404, 'We could not find that.');
	const { db, viewer } = locals;
	const status = url.searchParams.get('status') ?? '';
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
	const where = ['item.collection_id = ?'];
	const params: (string | number | null)[] = [active.id];
	if (!isSteward(viewer, active.id)) {
		where.push('item.created_by = ?');
		params.push(viewer.memberId);
	}
	if (STATUSES.includes(status)) {
		where.push('item.status = ?');
		params.push(status);
	}
	const match = q ? toMatch(q) : null;
	if (match) {
		// Private fields are searched only for stewards. A contributor would otherwise learn what they say.
		const scope = isSteward(viewer, active.id) ? '' : " AND scope != 'desk'";
		where.push(`item.id IN (SELECT item_id FROM search WHERE search MATCH ?${scope})`);
		params.push(match);
	}
	const items = await all<{
		id: string;
		accession: string;
		local_id: string;
		title: string;
		status: string;
		record_access: string;
		file_access: string;
		date_text: string;
		updated_at: number;
	}>(
		db,
		`SELECT item.id, item.accession, item.local_id, item.title, item.status, item.record_access, item.file_access,
			item.date_text, item.updated_at
		 FROM item WHERE ${where.join(' AND ')} ORDER BY item.updated_at DESC LIMIT 200`,
		params
	);
	return { items, status, q };
};
