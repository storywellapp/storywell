import { ANONYMOUS, canSeeEntity, type Viewer } from './access.ts';
import { all, newId, one, stmt } from './db.ts';
import { stopsFor, visiblePlaces, type PlaceRow } from './places.ts';
import { shownPoint, type Point } from '../shared/geo.ts';
import { readStreets, type Box, type Streets } from '../shared/streets.ts';

/** Which map: one tour's, or with no tour, the collection's. */
export interface MapOf {
	collectionId: string;
	tourId: string | null;
}

export type PublicPoint = { id: string } & Point;

/**
 * The points a stranger can already see on the map. Hidden places are never here.
 * Approximate ones are used only when there is nothing else, and then as the
 * rounded point that is already public, never the real one.
 */
export async function publicPoints(db: D1Database, { collectionId, tourId }: MapOf): Promise<PublicPoint[]> {
	const places = tourId ? (await stopsFor(db, ANONYMOUS, tourId)).map((stop) => stop.place) : await visiblePlaces(db, ANONYMOUS, collectionId);
	const shown = places.flatMap(({ id, point }) => (point ? [{ id, ...point }] : []));
	const exact = shown.filter((point) => !point.approximate);
	const seen = new Set<string>();
	return (exact.length ? exact : shown).filter(({ id }) => !seen.has(id) && seen.add(id)).map(({ id, lat, lng }) => ({ id, lat, lng }));
}

/** Whether every one of these points is still public, and still where it was. */
export async function stillPublic(db: D1Database, points: PublicPoint[]): Promise<boolean> {
	const rows = await all<PlaceRow>(db, 'SELECT * FROM place WHERE id IN (SELECT value FROM json_each(?))', [JSON.stringify(points.map(({ id }) => id))]);
	const byId = new Map(rows.map((row) => [row.id, row]));
	return points.every((point) => {
		const row = byId.get(point.id);
		const now = row && canSeeEntity(ANONYMOUS, row) ? shownPoint(row.precision, row.lat, row.lng) : null;
		return now?.lat === point.lat && now.lng === point.lng;
	});
}

/**
 * The streets to draw under a map, or null. A tour without its own uses the
 * collection's. A box is a hint at the places it was drawn around, so it is only
 * used while every one of them is still public and still where it was.
 */
export async function streetsFor(db: D1Database, collectionId: string, tourId: string | null = null): Promise<Streets | null> {
	const kept = await all<{ points: string; body: string }>(
		db,
		'SELECT points, body FROM street_map WHERE collection_id = ? AND (tour_id IS NULL OR tour_id = ?) ORDER BY tour_id IS NULL',
		[collectionId, tourId]
	);
	for (const { points, body } of kept) {
		try {
			if (await stillPublic(db, JSON.parse(points) as PublicPoint[])) return JSON.parse(body) as Streets;
		} catch {
			// A row that cannot be read is the same as no row.
		}
	}
	return null;
}

/** Whether a map has a plain drawing, for the Desk. */
export const streetsDrawn = async (db: D1Database, { collectionId, tourId }: MapOf): Promise<boolean> =>
	Boolean(await one(db, 'SELECT 1 FROM street_map WHERE collection_id = ? AND tour_id IS ?', [collectionId, tourId]));

/** Keeps the plain drawing that a steward's browser made from a kept map, with the points that map was made around. */
export async function keepStreets(db: D1Database, viewer: Viewer, map: { collection_id: string; tour_id: string | null; points: string; box: string }, sent: unknown): Promise<boolean> {
	const streets = readStreets(sent, JSON.parse(map.box) as Box);
	if (!streets) return false;
	await db.batch([
		stmt(db, 'DELETE FROM street_map WHERE collection_id = ? AND tour_id IS ?', [map.collection_id, map.tour_id]),
		stmt(db, 'INSERT INTO street_map (id, collection_id, tour_id, points, body, drawn_by, drawn_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [newId(), map.collection_id, map.tour_id, map.points, JSON.stringify(streets), viewer.memberId, Date.now()])
	]);
	return true;
}
