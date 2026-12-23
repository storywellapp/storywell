import { ANONYMOUS, canSeeEntity, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, run, stmt } from './db.ts';
import { stopsFor, visiblePlaces, type PlaceRow } from './places.ts';
import { shownPoint, type Point } from '../shared/geo.ts';
import { boxAround, fromOverpass, overpassQuery, type Streets } from '../shared/streets.ts';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
/** The most of an answer that will be read, and the longest wait for it. The service puts people in line, and a minute is not unusual. */
const LARGEST_ANSWER = 12 * 1024 * 1024;
const LONGEST_WAIT = 100_000;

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

/** When the streets were last drawn, for the Desk. */
export async function streetsDrawn(db: D1Database, { collectionId, tourId }: MapOf): Promise<number | null> {
	const [row] = await all<{ drawn_at: number }>(db, 'SELECT drawn_at FROM street_map WHERE collection_id = ? AND tour_id IS ?', [collectionId, tourId]);
	return row?.drawn_at ?? null;
}

async function readAnswer(response: Response): Promise<unknown> {
	const reader = response.body!.getReader();
	const decoder = new TextDecoder();
	let text = '';
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > LARGEST_ANSWER) {
			await reader.cancel();
			throw new RangeError('too much');
		}
		text += decoder.decode(value, { stream: true });
	}
	return JSON.parse(text + decoder.decode());
}

/** The one place that asks OpenStreetMap anything. The question is a box, and nothing else about the archive. */
export async function askOverpass(env: Env, question: string): Promise<{ answer: unknown } | { reason: string }> {
	try {
		const response = await fetch(env.OVERPASS_URL ?? globalThis.process?.env?.OVERPASS_URL ?? OVERPASS, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Storywell', Accept: 'application/json' },
			body: new URLSearchParams({ data: question }).toString(),
			signal: AbortSignal.timeout(LONGEST_WAIT)
		});
		if (!response.ok || !response.body) {
			await response.body?.cancel();
			return { reason: 'OpenStreetMap’s free service is busy or not answering. Nothing was changed. Try again in a few minutes.' };
		}
		return { answer: await readAnswer(response) };
	} catch (problem) {
		if (problem instanceof RangeError) return { reason: 'There is too much on the map around these places to keep. Nothing was changed.' };
		return { reason: 'OpenStreetMap’s free service could not be reached. Nothing was changed. Try again in a few minutes.' };
	}
}

/** Asks OpenStreetMap once and keeps what comes back. What was there before stays if anything goes wrong. */
export async function drawStreets(env: Env, db: D1Database, viewer: Viewer, map: MapOf): Promise<{ ok: true } | { ok: false; reason: string }> {
	const points = await publicPoints(db, map);
	if (!points.length) return { ok: false, reason: 'There is no place here that visitors can see on the map yet. Publish a place with its location shown first.' };
	const box = boxAround(points);
	if (!box) return { ok: false, reason: 'These places are too far apart for one map of streets. It works for places within about five miles of each other.' };

	const asked = await askOverpass(env, overpassQuery(box));
	if ('reason' in asked) return { ok: false, reason: asked.reason };
	const streets = fromOverpass(asked.answer, box);
	if (!streets) return { ok: false, reason: 'OpenStreetMap has no streets around these places, or too many to keep. Nothing was changed.' };

	await db.batch([
		stmt(db, 'DELETE FROM street_map WHERE collection_id = ? AND tour_id IS ?', [map.collectionId, map.tourId]),
		stmt(db, 'INSERT INTO street_map (id, collection_id, tour_id, points, body, drawn_by, drawn_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
			newId(),
			map.collectionId,
			map.tourId,
			JSON.stringify(points),
			JSON.stringify(streets),
			viewer.memberId,
			Date.now()
		])
	]);
	await note(db, viewer, map, 'streets.drawn');
	return { ok: true };
}

export async function removeStreets(db: D1Database, viewer: Viewer, map: MapOf) {
	await run(db, 'DELETE FROM street_map WHERE collection_id = ? AND tour_id IS ?', [map.collectionId, map.tourId]);
	await note(db, viewer, map, 'streets.removed');
}

const note = (db: D1Database, viewer: Viewer, { collectionId, tourId }: MapOf, action: string) =>
	record(db, { actor: viewer, action, targetType: tourId ? 'tour' : 'collection', targetId: tourId ?? collectionId, collectionId });
