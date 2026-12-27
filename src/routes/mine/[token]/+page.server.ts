import { error, type RequestEvent } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import { limitCrowd, loadContribution, takeBackContribution } from '#lib/server/gatherings.ts';
import type { Actions, PageServerLoad } from './$types';

async function find(event: RequestEvent) {
	const contribution = await loadContribution(event.locals.db, event.params.token!);
	if (!contribution) error(404, 'We could not find that.');
	return contribution;
}

export const load: PageServerLoad = async (event) => {
	const contribution = await find(event);
	const db = event.locals.db;
	const [notes, items] = await Promise.all([
		all<{ id: string; kind: string; body: string; access: string; status: string }>(db, 'SELECT id, kind, body, access, status FROM gathering_note WHERE contribution_id = ? ORDER BY sort', [contribution.id]),
		all<{ accession: string; title: string; status: string; record_access: string; shown: number }>(
			db,
			'SELECT item.accession, item.title, item.status, item.record_access, item.published_at IS NOT NULL AS shown FROM item JOIN gathering_item ON gathering_item.item_id = item.id WHERE gathering_item.contribution_id = ? ORDER BY gathering_item.sort',
			[contribution.id]
		)
	]);
	const { title, name, widest, created_at, read_at, taken_back_at } = contribution;
	return { mine: { title, name, widest, created_at, read_at, taken_back_at }, unfinished: taken_back_at !== null && items.some((item) => !item.shown), notes, items, url: event.url.href };
};

export const actions: Actions = {
	takeBack: async (event) => {
		await limitCrowd(event, 'mine');
		await takeBackContribution(event.locals.env, await find(event));
		return { done: true };
	}
};
