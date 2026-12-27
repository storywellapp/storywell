import { fail, redirect } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, run } from '#lib/server/db.ts';
import { requireFeature } from '#lib/server/features.ts';
import { gatheringSlug } from '#lib/server/gatherings.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { dateSort } from '#lib/shared/dates.ts';
import { gatheringLabel, isGatheringKind } from '#lib/shared/gatherings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) redirect(303, '/desk');
	await requireFeature(locals.db, active.id, 'gatherings');
	const rows = await all<{ id: string; title: string; kind: string; date_text: string; series: string; summary: string; status: string; notes: number; items: number; unread: number; thumb: string | null }>(
		locals.db,
		`SELECT gathering.id, gathering.title, gathering.kind, gathering.date_text, gathering.series, gathering.summary, gathering.status,
			(SELECT COUNT(*) FROM gathering_note WHERE gathering_note.gathering_id = gathering.id AND gathering_note.status != 'waiting') AS notes,
			(SELECT COUNT(*) FROM gathering_item WHERE gathering_item.gathering_id = gathering.id) AS items,
			(SELECT COUNT(*) FROM contribution WHERE contribution.gathering_id = gathering.id AND contribution.read_at IS NULL AND contribution.taken_back_at IS NULL) AS unread,
			(SELECT item.thumb_file_id FROM gathering_item JOIN item ON item.id = gathering_item.item_id
			 WHERE gathering_item.gathering_id = gathering.id AND item.thumb_file_id IS NOT NULL AND item.status != 'withdrawn' ORDER BY item.id = gathering.cover_item_id DESC, gathering_item.sort LIMIT 1) AS thumb
		 FROM gathering WHERE gathering.collection_id = ? ORDER BY gathering.date_sort IS NULL DESC, gathering.date_sort DESC, gathering.created_at DESC LIMIT 1000`,
		[active.id]
	);
	return {
		gatherings: rows.map((row) => ({ ...row, kind: gatheringLabel(row.kind) })),
		series: [...new Set(rows.map((row) => row.series).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
		today: new Date().toISOString().slice(0, 10)
	};
};

export const actions: Actions = {
	create: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		const db = event.locals.db;
		await requireFeature(db, collectionId, 'gatherings');
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'Say what it was, so that people can find it.' });
		const kind = text(form, 'kind', 20);
		const date = text(form, 'date_text', 120);
		const series = text(form, 'series', 200);
		// The group that a program had last time is most likely its group again.
		const last = series ? (await all<{ circle_id: string | null }>(db, 'SELECT circle_id FROM gathering WHERE collection_id = ? AND series = ? COLLATE NOCASE ORDER BY created_at DESC LIMIT 1', [collectionId, series]))[0] : null;
		const id = newId();
		const now = Date.now();
		await run(
			db,
			`INSERT INTO gathering (id, collection_id, slug, title, kind, date_text, date_sort, series, circle_id, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			[id, collectionId, await gatheringSlug(db, collectionId, title), title, isGatheringKind(kind) ? kind : 'meeting', date, dateSort(date), series, last?.circle_id ?? null, viewer.memberId, now, now]
		);
		await record(db, { actor: viewer, action: 'gathering.created', targetType: 'gathering', targetId: id, collectionId, detail: { title } });
		redirect(303, `/desk/gatherings/${id}`);
	}
};
