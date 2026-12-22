import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { isSteward, type Access } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { all, one, run } from '#lib/server/db.ts';
import { requireMember, text } from '#lib/server/guards.ts';
import { parseCoordinates, type PlaceRow, type Precision } from '#lib/server/places.ts';
import { approveFor, reopenFor, secondReviewOn, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

async function loadPlace(event: RequestEvent) {
	const viewer = requireMember(event);
	const place = await one<PlaceRow>(event.locals.db, 'SELECT * FROM place WHERE id = ?', [event.params.id!]);
	if (!place || !isSteward(viewer, place.collection_id)) error(404, 'We could not find that.');
	await requireFeature(event.locals.db, place.collection_id, 'places');
	return { viewer, place };
}

const ORDER: Record<string, number> = { public: 0, circle: 1, stewards: 2 };
const SHOWN: Record<Precision, number> = { exact: 0, approximate: 1, hidden: 2 };

export const load: PageServerLoad = async (event) => {
	const { viewer, place } = await loadPlace(event);
	const db = event.locals.db;
	const [links, items, circles, events, tours] = await Promise.all([
		all<{ item_id: string; note: string; accession: string; title: string; status: string }>(
			db,
			`SELECT item_place.item_id, item_place.note, item.accession, item.title, item.status FROM item_place
			 JOIN item ON item.id = item_place.item_id WHERE item_place.place_id = ? ORDER BY item.accession`,
			[place.id]
		),
		all<{ accession: string; title: string }>(
			db,
			"SELECT accession, title FROM item WHERE collection_id = ? AND status != 'withdrawn' ORDER BY accession LIMIT 5000",
			[place.collection_id]
		),
		all<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [place.collection_id]),
		all<{ seq: number; at: number; actor_name: string; action: string }>(
			db,
			"SELECT seq, at, actor_name, action FROM event WHERE target_type = 'place' AND target_id = ? ORDER BY seq DESC LIMIT 20",
			[place.id]
		),
		all<{ id: string; title: string }>(
			db,
			'SELECT DISTINCT tour.id, tour.title FROM tour JOIN tour_stop ON tour_stop.tour_id = tour.id WHERE tour_stop.place_id = ?',
			[place.id]
		)
	]);
	return { place, links, items, circles, events, tours, secondReview: await secondReviewOn(db, place.collection_id), isSubmitter: place.submitted_by === viewer.memberId };
};

export const actions: Actions = {
	save: async (event) => {
		const { viewer, place } = await loadPlace(event);
		const db = event.locals.db;
		const form = await event.request.formData();
		const name = text(form, 'name', 200);
		if (!name) return fail(400, { problem: 'A place needs a name.' });
		const where = text(form, 'where', 2000);
		const point = where ? parseCoordinates(where) : null;
		if (where && !point) return fail(400, { problem: 'Those coordinates could not be read. Try “33.7731, -84.4311” or paste a map link.' });
		const precision = (['exact', 'approximate', 'hidden'] as Precision[]).find((p) => p === text(form, 'precision', 20)) ?? 'hidden';
		const access = (['public', 'circle', 'stewards'] as Access[]).find((a) => a === text(form, 'access', 20)) ?? 'stewards';
		const circleId = access === 'circle' ? text(form, 'circle', 40) : '';
		if (access === 'circle' && !(await one(db, 'SELECT 1 FROM circle WHERE id = ? AND collection_id = ?', [circleId, place.collection_id]))) {
			return fail(400, { problem: 'Choose a circle.' });
		}
		// Showing a place more precisely, or to more people, waits for a second steward, so it goes back to review before the change is written.
		const widened =
			ORDER[access] < ORDER[place.access] ||
			(access === 'circle' && circleId !== place.circle_id) ||
			SHOWN[precision] < SHOWN[place.precision] ||
			(point !== null && (point.lat !== place.lat || point.lng !== place.lng) && precision !== 'hidden') ||
			name !== place.name ||
			text(form, 'summary', 2000) !== place.summary;
		const movedToReview = widened || place.status === 'review' ? await reopenFor(db, viewer, 'place', place) : false;
		await run(db, 'UPDATE place SET name = ?, summary = ?, lat = ?, lng = ?, precision = ?, access = ?, circle_id = ?, updated_at = ? WHERE id = ?', [
			name,
			text(form, 'summary', 2000),
			point?.lat ?? null,
			point?.lng ?? null,
			precision,
			access,
			circleId || null,
			Date.now(),
			place.id
		]);
		await record(db, { actor: viewer, action: 'place.edited', targetType: 'place', targetId: place.id, collectionId: place.collection_id, detail: { precision, access } });
		return { saved: true, movedToReview };
	},

	link: async (event) => {
		const { viewer, place } = await loadPlace(event);
		const db = event.locals.db;
		const form = await event.request.formData();
		const accession = text(form, 'accession', 40);
		const item = await one<{ id: string }>(db, 'SELECT id FROM item WHERE collection_id = ? AND accession = ? COLLATE NOCASE', [place.collection_id, accession]);
		if (!item) return fail(400, { problem: `There is no item ${accession} in this collection.` });
		// Tying a record to a place is new public information, so it is reviewed.
		const movedToReview = await reopenFor(db, viewer, 'place', place);
		await run(db, 'INSERT INTO item_place (item_id, place_id, note) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET note = excluded.note', [
			item.id,
			place.id,
			text(form, 'note', 300)
		]);
		await record(db, { actor: viewer, action: 'place.item_linked', targetType: 'place', targetId: place.id, collectionId: place.collection_id, detail: { accession } });
		return { saved: true, movedToReview };
	},

	unlink: async (event) => {
		const { viewer, place } = await loadPlace(event);
		const form = await event.request.formData();
		await run(event.locals.db, 'DELETE FROM item_place WHERE item_id = ? AND place_id = ?', [text(form, 'item', 40), place.id]);
		await record(event.locals.db, { actor: viewer, action: 'place.item_unlinked', targetType: 'place', targetId: place.id, collectionId: place.collection_id });
		return { saved: true };
	},

	submit: async (event) => {
		const { viewer, place } = await loadPlace(event);
		if (place.status !== 'draft') return fail(400, { problem: 'This place is not a draft.' });
		const form = await event.request.formData();
		if (form.get('harm') !== 'on') return fail(400, { problem: 'Answer the question about harm first.' });
		await submitFor(event.locals.db, viewer, 'place', place);
		return { saved: true };
	},

	approve: async (event) => {
		const { viewer, place } = await loadPlace(event);
		const result = await approveFor(event.locals.db, viewer, 'place', place, seenRevision(await event.request.formData()));
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},

	unpublish: async (event) => {
		const { viewer, place } = await loadPlace(event);
		await unpublishFor(event.locals.db, viewer, 'place', place);
		return { saved: true };
	},

	remove: async (event) => {
		const { viewer, place } = await loadPlace(event);
		if (place.status === 'published') return fail(400, { problem: 'Take it down before deleting it.' });
		await run(event.locals.db, "UPDATE marker SET retired_at = ? WHERE target_type = 'place' AND target_id = ? AND retired_at IS NULL", [Date.now(), place.id]);
		await run(event.locals.db, 'DELETE FROM place WHERE id = ?', [place.id]);
		await record(event.locals.db, { actor: viewer, action: 'place.deleted', targetType: 'place', targetId: place.id, collectionId: place.collection_id, detail: { name: place.name } });
		redirect(303, '/desk/places');
	}
};
