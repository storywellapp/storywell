import { error, json } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { exhibitItems, searchToPick } from '#lib/server/exhibits.ts';
import { requireFeature } from '#lib/server/features.ts';
import { requireSteward } from '#lib/server/guards.ts';
import { removeOldMap, saveOldMap } from '#lib/server/old-maps.ts';
import type { RequestHandler } from './$types';

/** The item picker asks here. With `item`, the picture of the one that was chosen. */
export const GET: RequestHandler = async (event) => {
	const { db } = event.locals;
	const collectionId = event.params.collection;
	const viewer = requireSteward(event, collectionId);
	await requireFeature(db, collectionId, 'places');
	const query = event.url.searchParams;
	const chosen = query.get('item');
	if (chosen) {
		const item = await one<{ id: string }>(db, 'SELECT id FROM item WHERE collection_id = ? AND accession = ?', [collectionId, chosen.slice(0, 40)]);
		return json((item && (await exhibitItems(db, viewer, [item.id])).get(item.id)?.image) ?? null);
	}
	return json(
		await searchToPick(
			db,
			{ collection_id: collectionId, access: 'public', circle_id: null },
			{ q: (query.get('q') ?? '').slice(0, 200), only: 'pictures', page: Math.min(1000, Math.max(0, Math.floor(Number(query.get('page'))) || 0)) }
		)
	);
};

/** Keeps where an old map lies, or with `remove`, takes it off. The item itself is not touched. */
export const POST: RequestHandler = async (event) => {
	const { db } = event.locals;
	const collectionId = event.params.collection;
	const viewer = requireSteward(event, collectionId);
	await requireFeature(db, collectionId, 'places');
	const sent = (await event.request.json().catch(() => ({}))) as Record<string, unknown>;
	const tourId = sent.tour ? String(sent.tour) : null;
	if (tourId && !(await one(db, 'SELECT 1 FROM tour WHERE id = ? AND collection_id = ?', [tourId, collectionId]))) error(404, 'We could not find that.');
	if (sent.remove) {
		await removeOldMap(db, viewer, { collectionId, tourId }, String(sent.remove));
		return json({ ok: true });
	}
	const result = await saveOldMap(db, viewer, { collectionId, tourId }, sent);
	return json(result, { status: result.ok ? 200 : 400 });
};
