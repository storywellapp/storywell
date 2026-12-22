import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { isSteward, type Access } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, placeholders, run, stmt } from '#lib/server/db.ts';
import { requireMember, text } from '#lib/server/guards.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { TourRow } from '#lib/server/places.ts';
import { approveFor, reopenFor, secondReviewOn, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
import { storySlug } from '#lib/server/stories.ts';
import type { Actions, PageServerLoad } from './$types';

async function loadTour(event: RequestEvent) {
	const viewer = requireMember(event);
	const tour = await one<TourRow>(event.locals.db, 'SELECT * FROM tour WHERE id = ?', [event.params.id!]);
	if (!tour || !isSteward(viewer, tour.collection_id)) error(404, 'We could not find that.');
	await requireFeature(event.locals.db, tour.collection_id, 'places');
	return { viewer, tour };
}

export const load: PageServerLoad = async (event) => {
	const { viewer, tour } = await loadTour(event);
	const db = event.locals.db;
	const [stops, places, items, circles, collection] = await Promise.all([
		all<{ place_id: string; title: string; body: string; accession: string | null; at: number | null }>(
			db,
			'SELECT tour_stop.place_id, tour_stop.title, tour_stop.body, item.accession, tour_stop.at FROM tour_stop LEFT JOIN item ON item.id = tour_stop.item_id WHERE tour_id = ? ORDER BY sort',
			[tour.id]
		),
		all<{ id: string; name: string; status: string; precision: string; lat: number | null; lng: number | null }>(
			db,
			'SELECT id, name, status, precision, lat, lng FROM place WHERE collection_id = ? ORDER BY name COLLATE NOCASE',
			[tour.collection_id]
		),
		all<{ accession: string; title: string; kind: string }>(
			db,
			"SELECT accession, title, kind FROM item WHERE collection_id = ? AND status != 'withdrawn' ORDER BY accession LIMIT 5000",
			[tour.collection_id]
		),
		all<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [tour.collection_id]),
		one<{ slug: string }>(db, 'SELECT slug FROM collection WHERE id = ?', [tour.collection_id])
	]);
	return {
		tour,
		stops: stops.map((stop) => ({ ...stop, accession: stop.accession ?? '' })),
		places,
		items,
		circles,
		collectionSlug: collection?.slug ?? '',
		secondReview: await secondReviewOn(db, tour.collection_id),
		isSubmitter: tour.submitted_by === viewer.memberId
	};
};

interface StopInput {
	place_id?: string;
	title?: string;
	body?: string;
	accession?: string;
	at?: number | null;
}

export const actions: Actions = {
	save: async (event) => {
		const { viewer, tour } = await loadTour(event);
		const db = event.locals.db;
		const form = await event.request.formData();
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'A tour needs a title.' });
		let stops: StopInput[];
		try {
			stops = JSON.parse(text(form, 'stops', 300000) || '[]');
			if (!Array.isArray(stops) || stops.length > 100) throw new Error();
		} catch {
			return fail(400, { problem: 'The stops could not be read. Reload the page and try again.' });
		}
		const placeIds = [...new Set(stops.map((stop) => String(stop.place_id ?? '')))];
		const known = new Set(
			placeIds.length
				? (await all<{ id: string }>(db, `SELECT id FROM place WHERE collection_id = ? AND id IN (${placeholders(placeIds)})`, [tour.collection_id, ...placeIds])).map((p) => p.id)
				: []
		);
		if (stops.some((stop) => !known.has(String(stop.place_id)))) return fail(400, { problem: 'Every stop needs a place from this collection.' });
		const accessions = [...new Set(stops.map((stop) => String(stop.accession ?? '').trim()).filter(Boolean))];
		const items = accessions.length
			? await all<{ id: string; accession: string }>(db, `SELECT id, accession FROM item WHERE collection_id = ? AND accession IN (${placeholders(accessions)})`, [
					tour.collection_id,
					...accessions
				])
			: [];
		const missing = accessions.find((accession) => !items.some((item) => item.accession === accession));
		if (missing) return fail(400, { problem: `There is no item ${missing} in this collection.` });

		const access = (['public', 'circle', 'stewards'] as Access[]).find((a) => a === text(form, 'access', 20)) ?? 'public';
		const circleId = access === 'circle' ? text(form, 'circle', 40) : '';
		if (access === 'circle' && !(await one(db, 'SELECT 1 FROM circle WHERE id = ? AND collection_id = ?', [circleId, tour.collection_id]))) {
			return fail(400, { problem: 'Choose a circle.' });
		}
		const slug = storySlug(text(form, 'slug', 80) || title);
		if (await one(db, 'SELECT 1 FROM tour WHERE collection_id = ? AND slug = ? AND id != ?', [tour.collection_id, slug, tour.id])) {
			return fail(400, { problem: 'Another tour already uses that address.' });
		}
		// Back to review first, so changed words are never public before someone has read them.
		const movedToReview = await reopenFor(db, viewer, 'tour', tour);
		await db.batch([
			stmt(db, 'UPDATE tour SET title = ?, summary = ?, slug = ?, length_note = ?, care_note = ?, access = ?, circle_id = ?, updated_at = ? WHERE id = ?', [
				title,
				text(form, 'summary', 1000),
				slug,
				text(form, 'length_note', 300),
				text(form, 'care_note', 2000),
				access,
				circleId || null,
				Date.now(),
				tour.id
			]),
			stmt(db, 'DELETE FROM tour_stop WHERE tour_id = ?', [tour.id]),
			...stops.map((stop, index) => {
				const at = Number(stop.at);
				return stmt(db, 'INSERT INTO tour_stop (id, tour_id, sort, place_id, title, body, item_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
					newId(),
					tour.id,
					index,
					String(stop.place_id),
					String(stop.title ?? '').slice(0, 200),
					String(stop.body ?? '').slice(0, 8000),
					items.find((item) => item.accession === String(stop.accession ?? '').trim())?.id ?? null,
					stop.at !== null && stop.at !== undefined && Number.isFinite(at) && at >= 0 ? Math.floor(at) : null
				]);
			})
		]);
		await record(db, { actor: viewer, action: 'tour.edited', targetType: 'tour', targetId: tour.id, collectionId: tour.collection_id, detail: { stops: stops.length } });
		return { saved: true, movedToReview };
	},

	submit: async (event) => {
		const { viewer, tour } = await loadTour(event);
		if (tour.status !== 'draft') return fail(400, { problem: 'This tour is not a draft.' });
		const form = await event.request.formData();
		if (!['harm', 'accuracy'].every((key) => form.get(key) === 'on')) return fail(400, { problem: 'Answer both questions first.' });
		await submitFor(event.locals.db, viewer, 'tour', tour);
		return { saved: true };
	},

	approve: async (event) => {
		const { viewer, tour } = await loadTour(event);
		const result = await approveFor(event.locals.db, viewer, 'tour', tour, seenRevision(await event.request.formData()));
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},

	unpublish: async (event) => {
		const { viewer, tour } = await loadTour(event);
		await unpublishFor(event.locals.db, viewer, 'tour', tour);
		return { saved: true };
	},

	remove: async (event) => {
		const { viewer, tour } = await loadTour(event);
		if (tour.status === 'published') return fail(400, { problem: 'Take it down before deleting it.' });
		await run(event.locals.db, "UPDATE marker SET retired_at = ? WHERE target_type = 'tour' AND target_id = ? AND retired_at IS NULL", [Date.now(), tour.id]);
		await run(event.locals.db, 'DELETE FROM tour WHERE id = ?', [tour.id]);
		await record(event.locals.db, { actor: viewer, action: 'tour.deleted', targetType: 'tour', targetId: tour.id, collectionId: tour.collection_id, detail: { title: tour.title } });
		redirect(303, '/desk/places?tab=tours');
	}
};
