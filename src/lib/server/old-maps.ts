import type { Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, run } from './db.ts';
import { exhibitItems } from './exhibits.ts';
import { reopenFor } from './review.ts';
import type { MapOf } from './streets.ts';
import { readCorners, readPairs, type Corners, type Pair } from '../shared/lay.ts';

/** An old map as one reader may see it, ready for ArchiveMap. */
export interface OldMap {
	id: string;
	accession: string;
	title: string;
	date: string;
	credit: string;
	/** Something to read before looking. The map then starts with today's streets. */
	note: string;
	src: string;
	width: number | null;
	height: number | null;
	corners: Corners;
	/** What the steward chose to begin with, from 0 to 1. */
	opacity: number;
}
export type DeskOldMap = OldMap & { pairs: Pair[]; whole: boolean };

interface Row {
	id: string;
	tour_id: string | null;
	item_id: string;
	corners: string;
	pairs: string;
	opacity: number;
}
const json = (text: string): unknown => {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
};

/**
 * The old maps for a tour, or with no tour for all the collection's places. A
 * tour also gets the collection's. The pictures go through the same door as an
 * exhibit's, so a closed or withdrawn one is simply not in the list.
 */
export async function deskOldMaps(db: D1Database, viewer: Viewer, { collectionId, tourId }: MapOf): Promise<DeskOldMap[]> {
	const rows = await all<Row>(
		db,
		`SELECT old_map.id, old_map.tour_id, item_id, corners, pairs, opacity FROM old_map JOIN item ON item.id = old_map.item_id AND item.collection_id = old_map.collection_id
		 WHERE old_map.collection_id = ? AND (old_map.tour_id IS NULL OR old_map.tour_id = ?) ORDER BY old_map.tour_id IS NULL, item.date_sort IS NULL, item.date_sort, old_map.created_at`,
		[collectionId, tourId]
	);
	if (!rows.length) return [];
	const items = await exhibitItems(db, viewer, rows.map((row) => row.item_id));
	return rows.flatMap((row) => {
		const item = items.get(row.item_id);
		const corners = readCorners(json(row.corners));
		if (!item?.image || !corners) return [];
		return [
			{
				id: row.id,
				accession: item.accession,
				title: item.title,
				date: item.date_text,
				credit: item.credit,
				note: item.content_note,
				src: `/file/${item.image.id}/picture?size=web`,
				width: item.image.width,
				height: item.image.height,
				corners,
				opacity: row.opacity,
				pairs: readPairs(json(row.pairs)),
				whole: row.tour_id === null
			}
		];
	});
}
export const oldMapsFor = async (db: D1Database, viewer: Viewer, map: MapOf): Promise<OldMap[]> =>
	(await deskOldMaps(db, viewer, map)).map(({ pairs: _pairs, whole: _whole, ...shown }) => shown);

/** A published tour goes back to its reviewer, as with any other change to it. */
async function reopenTour(db: D1Database, viewer: Viewer, tourId: string | null) {
	return tourId ? reopenFor(db, viewer, 'tour', { id: tourId }) : false;
}

export async function saveOldMap(
	db: D1Database,
	viewer: Viewer,
	{ collectionId, tourId }: MapOf,
	sent: { id?: unknown; item?: unknown; corners?: unknown; pairs?: unknown; opacity?: unknown }
): Promise<{ ok: true; id: string; movedToReview: boolean } | { ok: false; reason: string }> {
	const item = await one<{ id: string }>(db, "SELECT id FROM item WHERE collection_id = ? AND accession = ? AND status != 'withdrawn'", [collectionId, String(sent.item ?? '').slice(0, 40)]);
	const picture = item && (await exhibitItems(db, viewer, [item.id])).get(item.id)?.image;
	if (!item || !picture) return { ok: false, reason: 'That item has no picture to lay on the map.' };
	const corners = readCorners(sent.corners);
	if (!corners) return { ok: false, reason: 'The corners cross each other, or the map is far too large. Move them so that they make a frame.' };
	const opacity = typeof sent.opacity === 'number' && sent.opacity >= 0 && sent.opacity <= 1 ? sent.opacity : 0.8;
	const old = sent.id ? await one<{ id: string }>(db, 'SELECT id FROM old_map WHERE id = ? AND collection_id = ? AND tour_id IS ?', [String(sent.id), collectionId, tourId]) : null;
	if (sent.id && !old) return { ok: false, reason: 'Someone has taken this map away. Reload the page.' };
	const movedToReview = await reopenTour(db, viewer, tourId);
	const id = old?.id ?? newId();
	const placed = [item.id, JSON.stringify(corners), JSON.stringify(readPairs(sent.pairs)), opacity];
	if (old) await run(db, 'UPDATE old_map SET item_id = ?, corners = ?, pairs = ?, opacity = ?, updated_at = ? WHERE id = ?', [...placed, Date.now(), id]);
	else
		await run(db, 'INSERT INTO old_map (item_id, corners, pairs, opacity, id, collection_id, tour_id, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
			...placed,
			id,
			collectionId,
			tourId,
			viewer.memberId,
			Date.now(),
			Date.now()
		]);
	await note(db, viewer, { collectionId, tourId }, 'old_map.laid', id);
	return { ok: true, id, movedToReview };
}

export async function removeOldMap(db: D1Database, viewer: Viewer, map: MapOf, id: string) {
	await run(db, 'DELETE FROM old_map WHERE id = ? AND collection_id = ? AND tour_id IS ?', [id, map.collectionId, map.tourId]);
	await note(db, viewer, map, 'old_map.removed', id);
}

const note = (db: D1Database, viewer: Viewer, { collectionId, tourId }: MapOf, action: string, id: string) =>
	record(db, { actor: viewer, action, targetType: tourId ? 'tour' : 'collection', targetId: tourId ?? collectionId, collectionId, detail: { old_map: id } });
