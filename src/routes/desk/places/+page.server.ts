import { fail, redirect } from '@sveltejs/kit';
import { ANONYMOUS } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { mapFor, mapKept, removeMap } from '#lib/server/basemap.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { limitStrict, requireSteward, text } from '#lib/server/guards.ts';
import { deskOldMaps } from '#lib/server/old-maps.ts';
import { markerCode, markerTarget, TARGETS, type Target } from '#lib/server/places.ts';
import { drawStreets, removeStreets, streetsDrawn } from '#lib/server/streets.ts';
import { storySlug } from '#lib/server/stories.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) redirect(303, '/desk');
	await requireFeature(locals.db, active.id, 'places');
	const db = locals.db;
	const [places, tours, markers, stories, items, exhibits] = await Promise.all([
		all<{ id: string; name: string; summary: string; precision: string; status: string; lat: number | null; lng: number | null; items: number; thumb: string | null }>(
			db,
			`SELECT place.id, place.name, place.summary, place.precision, place.status, place.lat, place.lng,
				(SELECT COUNT(*) FROM item_place WHERE item_place.place_id = place.id) AS items,
				(SELECT item.thumb_file_id FROM item_place JOIN item ON item.id = item_place.item_id
				 WHERE item_place.place_id = place.id AND item.thumb_file_id IS NOT NULL AND item.status != 'withdrawn' ORDER BY item.date_sort IS NULL, item.date_sort, item.accession LIMIT 1) AS thumb
			 FROM place WHERE collection_id = ? ORDER BY name COLLATE NOCASE`,
			[active.id]
		),
		all<{ id: string; slug: string; title: string; status: string; stops: number; thumb: string | null }>(
			db,
			`SELECT tour.id, tour.slug, tour.title, tour.status, (SELECT COUNT(*) FROM tour_stop WHERE tour_stop.tour_id = tour.id) AS stops,
				(SELECT item.thumb_file_id FROM tour_stop LEFT JOIN tour_picture ON tour_picture.stop_id = tour_stop.id JOIN item ON item.id = COALESCE(tour_picture.item_id, tour_stop.item_id)
				 WHERE tour_stop.tour_id = tour.id AND item.thumb_file_id IS NOT NULL AND item.status != 'withdrawn' ORDER BY tour_stop.sort, tour_picture.sort LIMIT 1) AS thumb
			 FROM tour WHERE collection_id = ? ORDER BY title COLLATE NOCASE`,
			[active.id]
		),
		all<{ code: string; target_type: Target; target_id: string; label: string; created_at: number; retired_at: number | null }>(
			db,
			'SELECT code, target_type, target_id, label, created_at, retired_at FROM marker WHERE collection_id = ? ORDER BY retired_at IS NOT NULL, created_at DESC',
			[active.id]
		),
		all<{ id: string; title: string }>(db, 'SELECT id, title FROM story WHERE collection_id = ? ORDER BY title', [active.id]),
		all<{ id: string; accession: string; title: string }>(
			db,
			"SELECT id, accession, title FROM item WHERE collection_id = ? AND status != 'withdrawn' ORDER BY accession LIMIT 5000",
			[active.id]
		),
		all<{ id: string; title: string }>(db, 'SELECT id, title FROM exhibit WHERE collection_id = ? ORDER BY title', [active.id])
	]);
	const names = new Map<string, string>([
		...places.map((p) => [`place:${p.id}`, p.name] as [string, string]),
		...tours.map((t) => [`tour:${t.id}`, t.title] as [string, string]),
		...exhibits.map((e) => [`exhibit:${e.id}`, e.title] as [string, string]),
		...stories.map((s) => [`story:${s.id}`, s.title] as [string, string]),
		...items.map((i) => [`item:${i.id}`, `${i.accession} · ${i.title}`] as [string, string])
	]);
	// What each marker opens for someone with no account: what a passer-by gets.
	const withState = await Promise.all(
		markers.map(async (marker) => ({
			...marker,
			name: names.get(`${marker.target_type}:${marker.target_id}`) ?? 'Something that has been deleted',
			opensForPublic: marker.retired_at ? false : (await markerTarget(db, ANONYMOUS, marker.target_type, marker.target_id)) !== null
		}))
	);
	const tab = (['places', 'tours', 'markers'] as const).find((t) => t === url.searchParams.get('tab')) ?? 'places';
	const drawn = tab === 'places' ? await streetsDrawn(db, { collectionId: active.id, tourId: null }) : null;
	const kept = tab === 'places' ? await mapKept(db, locals.viewer, { collectionId: active.id, tourId: null }) : null;
	const source = tab === 'places' ? await mapFor(db, locals.viewer, active.id) : null;
	const overlays = tab === 'places' ? await deskOldMaps(db, locals.viewer, { collectionId: active.id, tourId: null }) : [];
	return { places, drawn, kept, source, overlays, tours, markers: withState, stories, items, exhibits, tab, wanted: url.searchParams.get('target') ?? '', origin: url.origin };
};

export const actions: Actions = {
	streets: async (event) => {
		const collectionId = text(await event.request.formData(), 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'places');
		await limitStrict(event, 'streets');
		const result = await drawStreets(event.locals.env, event.locals.db, viewer, { collectionId, tourId: null });
		return result.ok ? { drew: true } : fail(400, { problem: result.reason });
	},

	unstreets: async (event) => {
		const collectionId = text(await event.request.formData(), 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'places');
		await removeStreets(event.locals.db, viewer, { collectionId, tourId: null });
		return { saved: true };
	},

	unmap: async (event) => {
		const collectionId = text(await event.request.formData(), 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'places');
		await removeMap(event.locals.env, viewer, { collectionId, tourId: null });
		return { saved: true };
	},

	place: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'places');
		const name = text(form, 'name', 200);
		if (!name) return fail(400, { problem: 'A place needs a name.' });
		const id = newId();
		const now = Date.now();
		await run(event.locals.db, 'INSERT INTO place (id, collection_id, name, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [
			id,
			collectionId,
			name,
			viewer.memberId,
			now,
			now
		]);
		await record(event.locals.db, { actor: viewer, action: 'place.created', targetType: 'place', targetId: id, collectionId });
		redirect(303, `/desk/places/${id}`);
	},

	tour: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'places');
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'A tour needs a title.' });
		const db = event.locals.db;
		let slug = storySlug(title);
		for (let n = 2; await one(db, 'SELECT 1 FROM tour WHERE collection_id = ? AND slug = ?', [collectionId, slug]); n++) slug = `${storySlug(title)}-${n}`;
		const id = newId();
		const now = Date.now();
		await run(db, 'INSERT INTO tour (id, collection_id, slug, title, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
			id,
			collectionId,
			slug,
			title,
			viewer.memberId,
			now,
			now
		]);
		await record(db, { actor: viewer, action: 'tour.created', targetType: 'tour', targetId: id, collectionId });
		redirect(303, `/desk/places/tours/${id}`);
	},

	marker: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'places');
		const [type, id] = text(form, 'target', 60).split(':') as [Target, string];
		if (!TARGETS.includes(type) || !id) return fail(400, { problem: 'Choose what the marker should open.' });
		const owned = await one(event.locals.db, `SELECT 1 FROM ${type} WHERE id = ? AND collection_id = ?`, [id, collectionId]);
		if (!owned) return fail(400, { problem: 'That is not in this collection.' });
		const code = markerCode();
		await run(event.locals.db, 'INSERT INTO marker (code, collection_id, target_type, target_id, label, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
			code,
			collectionId,
			type,
			id,
			text(form, 'label', 200),
			viewer.memberId,
			Date.now()
		]);
		await record(event.locals.db, { actor: viewer, action: 'marker.created', targetType: 'marker', targetId: code, collectionId, detail: { target: `${type}:${id}` } });
		return { made: code };
	},

	retire: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'places');
		const code = text(form, 'code', 20);
		const retire = form.get('back') !== '1';
		await run(event.locals.db, 'UPDATE marker SET retired_at = ? WHERE code = ? AND collection_id = ?', [retire ? Date.now() : null, code, collectionId]);
		await record(event.locals.db, { actor: viewer, action: retire ? 'marker.retired' : 'marker.restored', targetType: 'marker', targetId: code, collectionId });
		return { saved: true };
	}
};
