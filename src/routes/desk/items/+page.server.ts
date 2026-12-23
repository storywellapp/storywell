import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { all, one } from '#lib/server/db.ts';
import { toMatch } from '#lib/server/search.ts';
import type { PageServerLoad } from './$types';

const STATUSES = ['draft', 'review', 'published', 'withdrawn'];
const PER_PAGE = 100;

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active } = await parent();
	if (!active) error(404, 'We could not find that.');
	const { db, viewer } = locals;
	const steward = isSteward(viewer, active.id);
	const status = url.searchParams.get('status') ?? '';
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120);
	const series = (url.searchParams.get('series') ?? '').slice(0, 200);
	const importId = (url.searchParams.get('import') ?? '').slice(0, 40);
	const page = Math.max(1, Math.min(10_000, Math.floor(Number(url.searchParams.get('page'))) || 1));
	const where = ['item.collection_id = ?'];
	const params: (string | number | null)[] = [active.id];
	if (!steward) {
		where.push('item.created_by = ?');
		params.push(viewer.memberId);
	}
	if (STATUSES.includes(status)) {
		where.push('item.status = ?');
		params.push(status);
	}
	if (series) {
		where.push('item.series = ?');
		params.push(series);
	}
	if (importId) {
		where.push('item.import_id = ?');
		params.push(importId);
	}
	// An object number is also looked up exactly as it stands.
	const match = q ? toMatch(q) : null;
	if (q) {
		// Private fields are searched only for stewards. A contributor would otherwise learn what they say.
		const scope = steward ? '' : " AND scope != 'desk'";
		where.push(`(lower(item.local_id) = lower(?)${match ? ` OR item.id IN (SELECT item_id FROM search WHERE search MATCH ?${scope})` : ''})`);
		params.push(q, ...(match ? [match] : []));
	}
	const from = `FROM item WHERE ${where.join(' AND ')}`;

	const [items, count, circles, seriesList, batch, every] = await Promise.all([
		all<{
			id: string;
			kind: string;
			thumb: string | null;
			accession: string;
			local_id: string;
			title: string;
			status: string;
			record_access: string;
			file_access: string;
			date_text: string;
			updated_at: number;
			revision: number;
		}>(
			db,
			`SELECT item.id, item.accession, item.local_id, item.title, item.status, item.record_access, item.file_access,
				item.date_text, item.updated_at, item.revision, item.kind, item.thumb_file_id AS thumb
			 ${from} ORDER BY item.updated_at DESC, item.accession LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`,
			params
		),
		one<{ n: number }>(db, `SELECT COUNT(*) AS n ${from}`, params),
		steward ? all<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [active.id]) : [],
		steward
			? all<{ series: string }>(db, "SELECT DISTINCT series FROM item WHERE collection_id = ? AND series != '' ORDER BY series COLLATE NOCASE LIMIT 300", [active.id])
			: [],
		importId ? one<{ name: string }>(db, 'SELECT name FROM import_batch WHERE id = ? AND collection_id = ?', [importId, active.id]) : null,
		// Asked for by “Choose all”: only what the page needs to act on them and to say what will happen.
		steward && url.searchParams.has('every')
			? all<{ id: string; status: string; record_access: string; revision: number }>(db, `SELECT item.id, item.status, item.record_access, item.revision ${from} ORDER BY item.accession LIMIT 20000`, params)
			: null
	]);
	return {
		items,
		status,
		q,
		series,
		importId: batch ? importId : '',
		importName: batch?.name ?? '',
		total: count?.n ?? 0,
		page,
		pages: Math.max(1, Math.ceil((count?.n ?? 0) / PER_PAGE)),
		circles,
		seriesList: seriesList.map((row) => row.series),
		every
	};
};
