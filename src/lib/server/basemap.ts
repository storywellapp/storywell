import { findTile, type Entry, type Header } from 'pmtiles';
import { canSeeEntity, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, stmt } from './db.ts';
import { featureOn } from './features.ts';
import type { TourRow } from './places.ts';
import { publicPoints, stillPublic, type MapOf, type PublicPoint } from './streets.ts';
import type { Box } from '../shared/streets.ts';
import { areaFor, HEAD, joinStretches, readDirectory, readHeader, writeArchive, type Stretch } from '../shared/tiles.ts';

/**
 * Today's streets, kept as one file for each map. It is copied once, when a
 * steward asks, out of the map of the world that Protomaps makes each day from
 * OpenStreetMap. Protomaps asks people not to show maps straight from its
 * server, and to copy what they need. That suits an archive, because then nobody
 * else learns who looked at which grave.
 */
const BUILDS = 'https://build-metadata.protomaps.dev/builds.json';
const BUILD = 'https://build.protomaps.com/';
/** The layout the style in src/lib/map/style.ts is written for. */
const LAYOUT = /^4\./;
/** The largest map to keep, in bytes. A town is about 3 MB. A Worker has 128 MB to work in. */
const LARGEST = 30 * 1024 * 1024;
/**
 * A Worker on the free plan may ask other servers 50 times in one go. The first
 * go also asks for the list of builds, the start of the file and up to twelve
 * lists. A town takes one go. Places all over a state take three or four, and
 * the browser asks for each.
 */
const MOST_LISTS = 12;
const ASKS_IN_ONE_GO = 34;
const MOST_ASKS = 170;
const AT_ONCE = 4;
const LONGEST_WAIT = 60_000;

const mapKey = (id: string) => `maps/${id}.pmtiles`;

export interface MapSource {
	/** Where the browser reads the map from, a piece at a time. */
	url: string;
	/** South, west, north, east. */
	box: Box;
	deepest: number;
	bytes: number;
}

interface MapRow {
	id: string;
	collection_id: string;
	tour_id: string | null;
	points: string;
	box: string;
	size: number;
	deepest: number;
	fetched_at: number;
}

export type Progress = { done: number; of: number };
export type Fetched =
	| { ok: true; bytes: number; map: Pick<MapSource, 'url' | 'box'> }
	/** Not finished. Ask again with this, from the same person. */
	| { ok: true; more: string }
	| { ok: false; reason: string };

/** What is left to do between one go and the next. */
interface Plan {
	map: MapOf;
	points: PublicPoint[];
	url: string;
	build: string;
	box: Box;
	deepest: number;
	/** Every square, in order: its id, and where it is in the map of the world. */
	pieces: [id: number, offset: number, length: number][];
	stretches: Stretch[];
	/** How many stretches have come, and in how many parts they are kept. */
	next: number;
	parts: number;
	done: number;
	of: number;
}

const BUSY = 'The free map service could not be reached. Nothing was changed. Try again in a few minutes.';
class Problem extends Error {}
const fail = (reason: string): never => {
	throw new Problem(reason);
};

/** One map a reader may use, or null. A tour's own map follows the tour, and any map goes when a place it was made around is hidden or moved. */
async function usable(db: D1Database, viewer: Viewer, row: MapRow): Promise<boolean> {
	if (row.tour_id) {
		const tour = await one<TourRow>(db, 'SELECT * FROM tour WHERE id = ?', [row.tour_id]);
		if (!tour || !canSeeEntity(viewer, tour)) return false;
	}
	try {
		return await stillPublic(db, JSON.parse(row.points) as PublicPoint[]);
	} catch {
		return false;
	}
}

/** The map to show, or null. A tour without its own uses the collection's. */
export async function mapFor(db: D1Database, viewer: Viewer, collectionId: string, tourId: string | null = null): Promise<MapSource | null> {
	const rows = await all<MapRow>(db, 'SELECT * FROM base_map WHERE collection_id = ? AND (tour_id IS NULL OR tour_id = ?) ORDER BY tour_id IS NULL', [collectionId, tourId]);
	for (const row of rows) {
		if (await usable(db, viewer, row)) return { url: `/map/${row.id}`, box: JSON.parse(row.box) as Box, deepest: row.deepest, bytes: row.size };
	}
	return null;
}

/** When a map was fetched and how large it is, for the Desk. `shown` is false once a place it was made around has been hidden or moved. */
export async function mapKept(db: D1Database, viewer: Viewer, { collectionId, tourId }: MapOf): Promise<{ at: number; bytes: number; shown: boolean } | null> {
	const row = await one<MapRow>(db, 'SELECT * FROM base_map WHERE collection_id = ? AND tour_id IS ?', [collectionId, tourId]);
	return row && { at: row.fetched_at, bytes: row.size, shown: await usable(db, viewer, row) };
}

/** Sends part of a map, or null when this reader may not have it. */
export async function serveMap(env: Env, viewer: Viewer, id: string, range: (size: number) => Stretch | null): Promise<Response | null> {
	const row = await one<MapRow>(env.DB, `SELECT * FROM base_map WHERE id = ? AND ${featureOn('base_map', 'places')}`, [id]);
	if (!row || !(await usable(env.DB, viewer, row))) return null;
	const part = range(row.size);
	const object = await env.FILES.get(mapKey(row.id), part ? { range: part } : undefined);
	if (!object) return null;
	const headers = new Headers({
		'Content-Type': 'application/octet-stream',
		'Content-Length': String(part?.length ?? row.size),
		'Accept-Ranges': 'bytes',
		'X-Content-Type-Options': 'nosniff',
		// A new map has a new address, so this one never changes. It is kept by the
		// reader's own browser and by nothing in between. The squares inside are
		// already packed, and nothing on the way may pack them again.
		'Cache-Control': 'private, max-age=2592000, immutable, no-transform',
		ETag: `"${row.id}"`
	});
	if (part) headers.set('Content-Range', `bytes ${part.offset}-${part.offset + part.length - 1}/${row.size}`);
	return new Response(object.body, { status: part ? 206 : 200, headers });
}

/** Reads one stretch of the map of the world. */
async function ask(url: string, { offset, length }: Stretch, signal?: AbortSignal, came: (bytes: number) => void = () => {}): Promise<Uint8Array> {
	const response = await fetch(url, {
		headers: { Range: `bytes=${offset}-${offset + length - 1}`, 'User-Agent': 'Storywell' },
		signal: AbortSignal.any([AbortSignal.timeout(LONGEST_WAIT), ...(signal ? [signal] : [])])
	});
	// A server that ignores the range would send the whole world.
	if (response.status !== 206 || !response.body) {
		await response.body?.cancel();
		throw new Problem(BUSY);
	}
	const bytes = new Uint8Array(length);
	let at = 0;
	const reader = response.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (at + value.length > length) {
			await reader.cancel();
			throw new Problem(BUSY);
		}
		bytes.set(value, at);
		at += value.length;
		came(value.length);
	}
	return bytes.subarray(0, at);
}

async function newestBuild(env: Env): Promise<{ url: string; name: string }> {
	const own = env.BASEMAP_URL ?? globalThis.process?.env?.BASEMAP_URL;
	if (own) return { url: own, name: own.split('/').pop()!.replace(/\.pmtiles$/, '') };
	const response = await fetch(BUILDS, { headers: { 'User-Agent': 'Storywell' }, signal: AbortSignal.timeout(LONGEST_WAIT) });
	if (!response.ok) throw new Problem(BUSY);
	const builds = ((await response.json()) as { key?: unknown; version?: unknown }[])
		.filter((build) => /^\d{8}\.pmtiles$/.test(String(build.key)) && LAYOUT.test(String(build.version)))
		.map((build) => String(build.key))
		.sort();
	const key = builds.at(-1);
	if (!key) throw new Problem('The free map service has changed, and this version of Storywell cannot read it. Nothing was changed. A newer version may.');
	return { url: BUILD + key, name: key.slice(0, 8) };
}

const within = (bytes: Uint8Array, from: number, { offset, length }: Stretch) => {
	const part = bytes.subarray(offset - from, offset - from + length);
	if (part.length !== length) throw new Problem(BUSY);
	return part;
};

/** Finds where each square is. Lists point to further lists, never more than three deep. */
async function locate(url: string, header: Header, head: Uint8Array, ids: number[], signal?: AbortSignal): Promise<Map<number, Stretch>> {
	const found = new Map<number, Stretch>();
	let asks = 0;
	const look = async (wanted: number[], entries: Entry[], depth: number): Promise<void> => {
		const further = new Map<number, Stretch & { wanted: number[] }>();
		for (const id of wanted) {
			const entry = findTile(entries, id);
			if (!entry) continue;
			if (entry.runLength > 0) found.set(id, { offset: header.tileDataOffset + entry.offset, length: entry.length });
			else {
				if (!further.has(entry.offset)) further.set(entry.offset, { offset: header.leafDirectoryOffset + entry.offset, length: entry.length, wanted: [] });
				further.get(entry.offset)!.wanted.push(id);
			}
		}
		if (!further.size || depth >= 3) return;
		const lists = [...further.values()];
		const stretches = joinStretches(lists, Math.max(1, MOST_LISTS - asks));
		if (stretches.reduce((sum, one) => sum + one.length, 0) > LARGEST) throw new RangeError();
		asks += stretches.length;
		await inTurn(stretches, async (stretch) => {
			const bytes = await ask(url, stretch, signal);
			for (const list of lists) {
				if (list.offset < stretch.offset || list.offset >= stretch.offset + stretch.length) continue;
				await look(list.wanted, readDirectory(within(bytes, stretch.offset, list)), depth + 1);
			}
		});
	};
	await look(ids, readDirectory(within(head, 0, { offset: header.rootDirectoryOffset, length: header.rootDirectoryLength })), 1);
	return found;
}

/** A few at a time, because a Worker may hold only six connections open. */
async function inTurn<T>(list: T[], work: (one: T) => Promise<void>) {
	const waiting = [...list];
	await Promise.all(
		Array.from({ length: Math.min(AT_ONCE, waiting.length) }, async () => {
			for (let next = waiting.shift(); next; next = waiting.shift()) await work(next);
		})
	);
}

/** Each different square once, in the order of the map of the world. */
const singles = (pieces: Plan['pieces']): Stretch[] => [...new Map(pieces.map(([, offset, length]) => [offset, { offset, length }])).values()].sort((a, b) => a.offset - b.offset);
const total = (list: Stretch[]) => list.reduce((sum, { length }) => sum + length, 0);

/** The squares to fetch, and how. The closest looks are given up first when it is too much. */
function choose(points: PublicPoint[], found: Map<number, Stretch>): Pick<Plan, 'box' | 'deepest' | 'pieces' | 'stretches' | 'of'> {
	for (let limit = 15; limit >= 6; limit--) {
		const { box, deepest, ids } = areaFor(points, undefined, limit)!;
		const pieces = ids.flatMap((id): Plan['pieces'] => (found.has(id) ? [[id, found.get(id)!.offset, found.get(id)!.length]] : []));
		const wanted = singles(pieces);
		const size = total(wanted);
		if (size > LARGEST) continue;
		// One go, unless that would mean reading far more than is kept.
		const few = joinStretches(wanted, ASKS_IN_ONE_GO);
		const stretches = total(few) <= size * 2 + 4_000_000 ? few : joinStretches(wanted, MOST_ASKS);
		const of = total(stretches);
		if (of <= size * 2 + 16_000_000) return { box, deepest, pieces, stretches, of };
	}
	throw new Problem('There is too much on the map around these places to keep. Nothing was changed.');
}

async function makePlan(env: Env, map: MapOf, points: PublicPoint[], signal?: AbortSignal): Promise<Plan> {
	const { url, name: build } = await newestBuild(env);
	const head = await ask(url, { offset: 0, length: HEAD }, signal);
	const header = readHeader(head);
	if (!header) throw new Problem('The free map service sent something that is not a map. Nothing was changed.');
	const found = await locate(url, header, head, areaFor(points)!.ids, signal);
	const chosen = choose(points, found);
	if (!chosen.pieces.length) throw new Problem('The map is empty around these places. Nothing was changed.');
	return { map, points, url, build, ...chosen, next: 0, parts: 0, done: 0 };
}

/**
 * Copies the map around a tour's or a collection's public places, and keeps it.
 * What was there before stays if anything goes wrong. A large one takes several
 * goes: `more` in the answer says to ask again.
 */
export async function fetchMap(
	env: Env,
	viewer: Viewer,
	map: MapOf,
	{ resume = null, say = () => {}, signal }: { resume?: string | null; say?: (progress: Progress) => void; signal?: AbortSignal } = {}
): Promise<Fetched> {
	const db = env.DB;
	const points = await publicPoints(db, map);
	if (!points.length) return { ok: false, reason: 'There is no place here that visitors can see on the map yet. Publish a place with its location shown first.' };
	const id = resume ?? newId();
	const part = (n: number) => `maps/${id}.part${n}`;
	let plan: Plan;
	let file: Uint8Array<ArrayBuffer>;
	try {
		if (resume) {
			const kept = /^[a-z0-9]{10,40}$/.test(resume) ? await env.FILES.get(`maps/${resume}.plan`) : null;
			plan = kept ? ((await kept.json()) as Plan) : fail('This took too long and was stopped. Nothing was changed. Try again.');
			// It is only good for the same map, and while the places are where they were.
			if (plan.map.collectionId !== map.collectionId || plan.map.tourId !== map.tourId || JSON.stringify(plan.points) !== JSON.stringify(points)) fail('A place was changed while the map was on its way. Nothing was changed. Try again.');
		} else plan = await makePlan(env, map, points, signal);

		const now = plan.stretches.slice(plan.next, plan.next + (env.SELF_HOSTED === '1' ? MOST_ASKS : ASKS_IN_ONE_GO));
		const wanted = singles(plan.pieces);
		const inside = (stretch: Stretch) => wanted.filter(({ offset }) => offset >= stretch.offset && offset < stretch.offset + stretch.length);
		say(plan);
		const came = new Map<number, Uint8Array>();
		await inTurn(now, async (stretch) => {
			const bytes = await ask(plan.url, stretch, signal, (count) => {
				plan.done += count;
				say(plan);
			});
			// Copied, so that what lies between the squares can be let go.
			for (const piece of inside(stretch)) came.set(piece.offset, within(bytes, stretch.offset, piece).slice());
		});
		plan.next += now.length;
		if (signal?.aborted) fail('Stopped. Nothing was changed.');

		if (plan.next < plan.stretches.length) {
			await env.FILES.put(part(plan.parts), await new Blob(now.flatMap(inside).map(({ offset }) => came.get(offset)! as Uint8Array<ArrayBuffer>)).arrayBuffer());
			plan.parts++;
			await env.FILES.put(`maps/${id}.plan`, JSON.stringify(plan));
			return { ok: true, more: id };
		}
		// The parts hold the squares end to end, in order.
		let at = 0;
		for (let n = 0; n < plan.parts; n++) {
			const bytes = new Uint8Array((await (await env.FILES.get(part(n)))?.arrayBuffer()) ?? fail(BUSY));
			for (let from = 0; from < bytes.length; at++) {
				came.set(wanted[at].offset, within(bytes, 0, { offset: from, length: wanted[at].length }));
				from += wanted[at].length;
			}
		}
		file = writeArchive(
			plan.pieces.map(([id, offset]) => ({ id, key: offset, bytes: came.get(offset) ?? fail(BUSY) })),
			{ box: plan.box, zooms: [0, plan.deepest], metadata: { name: 'Storywell', attribution: '© OpenStreetMap', license: 'ODbL 1.0, https://www.openstreetmap.org/copyright', type: 'baselayer', build: plan.build } }
		);
	} catch (problem) {
		if (problem instanceof RangeError) return { ok: false, reason: 'These places are too many and too far apart for one map. Nothing was changed.' };
		return { ok: false, reason: problem instanceof Problem ? problem.message : BUSY };
	}

	const before = await oldKeys(db, map);
	await env.FILES.put(mapKey(id), file, { httpMetadata: { contentType: 'application/octet-stream' } });
	await db.batch([
		stmt(db, 'DELETE FROM base_map WHERE collection_id = ? AND tour_id IS ?', [map.collectionId, map.tourId]),
		stmt(db, 'INSERT INTO base_map (id, collection_id, tour_id, points, box, size, tiles, deepest, build, fetched_by, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
			id,
			map.collectionId,
			map.tourId,
			JSON.stringify(points),
			JSON.stringify(plan.box),
			file.length,
			plan.pieces.length,
			plan.deepest,
			plan.build,
			viewer.memberId,
			Date.now()
		])
	]);
	const done = [...before, ...(plan.parts ? [`maps/${id}.plan`, ...Array.from({ length: plan.parts }, (_, n) => part(n))] : [])];
	if (done.length) await env.FILES.delete(done);
	await note(db, viewer, map, 'map.fetched');
	return { ok: true, bytes: file.length, map: { url: `/map/${id}`, box: plan.box } };
}

/** Takes away a map and the plain drawing of it. */
export async function removeMap(env: Env, viewer: Viewer, map: MapOf) {
	const keys = await oldKeys(env.DB, map);
	await env.DB.batch(['base_map', 'street_map'].map((table) => stmt(env.DB, `DELETE FROM ${table} WHERE collection_id = ? AND tour_id IS ?`, [map.collectionId, map.tourId])));
	if (keys.length) await env.FILES.delete(keys);
	await note(env.DB, viewer, map, 'map.removed');
}

const oldKeys = async (db: D1Database, { collectionId, tourId }: MapOf) =>
	(await all<{ id: string }>(db, 'SELECT id FROM base_map WHERE collection_id = ? AND tour_id IS ?', [collectionId, tourId])).map(({ id }) => mapKey(id));

/** Deleting a tour deletes its line in the database. This takes the file away too, once a day. */
export async function clearLostMaps(env: Env) {
	const { objects } = await env.FILES.list({ prefix: 'maps/', limit: 1000 });
	const kept = new Set((await all<{ id: string }>(env.DB, 'SELECT id FROM base_map')).map(({ id }) => mapKey(id)));
	for (const { key } of objects) {
		if (kept.has(key)) continue;
		// One that has only just arrived may still be waiting for its line.
		const uploaded = (await env.FILES.head(key))?.uploaded;
		if (uploaded && Date.now() - uploaded.getTime() > 3600_000) await env.FILES.delete(key);
	}
}

const note = (db: D1Database, viewer: Viewer, { collectionId, tourId }: MapOf, action: string) =>
	record(db, { actor: viewer, action, targetType: tourId ? 'tour' : 'collection', targetId: tourId ?? collectionId, collectionId });
