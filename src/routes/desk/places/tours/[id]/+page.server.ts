import { fail, redirect } from '@sveltejs/kit';
import type { Access } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { readFeatures } from '#lib/server/collections.ts';
import { mapFor, mapKept, removeMap } from '#lib/server/basemap.ts';
import { all, one, run, stmt } from '#lib/server/db.ts';
import { deskOldMaps } from '#lib/server/old-maps.ts';
import { routeForDesk } from '#lib/server/routes.ts';
import { limitStrict, text } from '#lib/server/guards.ts';
import { approveFor, reopenFor, secondReviewOn, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
import { storySlug } from '#lib/server/stories.ts';
import { drawStreets, removeStreets, streetsDrawn, streetsFor } from '#lib/server/streets.ts';
import { cleanStops, deskTour, stopsForDesk, stopStatements } from '#lib/server/tour-desk.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { viewer, tour } = await deskTour(event);
	const db = event.locals.db;
	const [stops, places, items, circles, collection, streets, drawn, source, kept, way, overlays] = await Promise.all([
		stopsForDesk(db, viewer, tour),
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
		one<{ slug: string; features: string }>(db, 'SELECT slug, features FROM collection WHERE id = ?', [tour.collection_id]),
		streetsFor(db, tour.collection_id, tour.id),
		streetsDrawn(db, { collectionId: tour.collection_id, tourId: tour.id }),
		mapFor(db, viewer, tour.collection_id, tour.id),
		mapKept(db, viewer, { collectionId: tour.collection_id, tourId: tour.id }),
		routeForDesk(db, tour.id),
		deskOldMaps(db, viewer, { collectionId: tour.collection_id, tourId: tour.id })
	]);
	return {
		tour,
		stops,
		streets,
		drawn,
		map: { source, way, overlays },
		kept,
		canRecord: readFeatures(collection?.features).interviews,
		places,
		items,
		circles,
		collectionSlug: collection?.slug ?? '',
		secondReview: await secondReviewOn(db, tour.collection_id),
		isSubmitter: tour.submitted_by === viewer.memberId
	};
};

export const actions: Actions = {
	save: async (event) => {
		const { viewer, tour } = await deskTour(event);
		const db = event.locals.db;
		const form = await event.request.formData();
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'A tour needs a title.' });
		const cleaned = await cleanStops(db, viewer, tour, text(form, 'stops', 600000));
		if ('problem' in cleaned) return fail(400, { problem: cleaned.problem });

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
			stmt(db, 'UPDATE tour SET title = ?, summary = ?, slug = ?, length_note = ?, care_note = ?, travel = ?, credits = ?, access = ?, circle_id = ?, updated_at = ? WHERE id = ?', [
				title,
				text(form, 'summary', 1000),
				slug,
				text(form, 'length_note', 300),
				text(form, 'care_note', 2000),
				(['walk', 'drive', 'anywhere'] as const).find((way) => way === form.get('travel')) ?? tour.travel,
				form.has('credits') ? text(form, 'credits', 4000) : tour.credits,
				access,
				circleId || null,
				Date.now(),
				tour.id
			]),
			...stopStatements(db, tour.id, cleaned)
		]);
		await record(db, { actor: viewer, action: 'tour.edited', targetType: 'tour', targetId: tour.id, collectionId: tour.collection_id, detail: { stops: cleaned.stops.length } });
		return { saved: true, movedToReview };
	},

	streets: async (event) => {
		const { viewer, tour, db } = await deskTour(event);
		await limitStrict(event, 'streets');
		const result = await drawStreets(event.locals.env, db, viewer, { collectionId: tour.collection_id, tourId: tour.id });
		return result.ok ? { drew: true } : fail(400, { problem: result.reason });
	},

	unstreets: async (event) => {
		const { viewer, tour, db } = await deskTour(event);
		await removeStreets(db, viewer, { collectionId: tour.collection_id, tourId: tour.id });
		return { saved: true };
	},

	unmap: async (event) => {
		const { viewer, tour } = await deskTour(event);
		await removeMap(event.locals.env, viewer, { collectionId: tour.collection_id, tourId: tour.id });
		return { saved: true };
	},

	submit: async (event) => {
		const { viewer, tour } = await deskTour(event);
		if (tour.status !== 'draft') return fail(400, { problem: 'This tour is not a draft.' });
		const form = await event.request.formData();
		if (!['harm', 'accuracy'].every((key) => form.get(key) === 'on')) return fail(400, { problem: 'Answer both questions first.' });
		await submitFor(event.locals.db, viewer, 'tour', tour);
		return { saved: true };
	},

	approve: async (event) => {
		const { viewer, tour } = await deskTour(event);
		const result = await approveFor(event.locals.db, viewer, 'tour', tour, seenRevision(await event.request.formData()));
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},

	unpublish: async (event) => {
		const { viewer, tour } = await deskTour(event);
		await unpublishFor(event.locals.db, viewer, 'tour', tour);
		return { saved: true };
	},

	remove: async (event) => {
		const { viewer, tour } = await deskTour(event);
		if (tour.status === 'published') return fail(400, { problem: 'Take it down before deleting it.' });
		await run(event.locals.db, "UPDATE marker SET retired_at = ? WHERE target_type = 'tour' AND target_id = ? AND retired_at IS NULL", [Date.now(), tour.id]);
		await run(event.locals.db, 'DELETE FROM tour WHERE id = ?', [tour.id]);
		await record(event.locals.db, { actor: viewer, action: 'tour.deleted', targetType: 'tour', targetId: tour.id, collectionId: tour.collection_id, detail: { title: tour.title } });
		redirect(303, '/desk/places?tab=tours');
	}
};
