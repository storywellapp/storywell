// What a phone decides on a walk, and what is asked for and kept when a steward
// draws the streets.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { ANONYMOUS } from '../src/lib/server/access.ts';
import { placeForPage } from '../src/lib/server/places.ts';
import { drawStreets, publicPoints, removeStreets, streetsFor } from '../src/lib/server/streets.ts';
import { boxAround, fromOverpass, KINDS, layStreets, overpassQuery, type Box } from '../src/lib/shared/streets.ts';
import { guessView, lineAt, nearness, numbersIn, readProgress, sourceLines } from '../src/lib/shared/walk.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';

const answer = readFileSync(new URL('./fixtures/streets/downtown-atlanta.json', import.meta.url), 'utf8');
const DOWNTOWN = [
	{ lat: 33.7541, lng: -84.3916 },
	{ lat: 33.7553, lng: -84.3882 },
	{ lat: 33.7535, lng: -84.38 }
];
const gate = { lat: 33.7541, lng: -84.3916, approximate: false };
/** So many meters north of the gate. */
const north = (meters: number, accuracy: number) => ({ lat: gate.lat + meters / 111320, lng: gate.lng, accuracy });

test('walk: a phone says "here" only when it can be sure', () => {
	assert.equal(nearness(null, gate), 'unknown');
	assert.equal(nearness(north(0, 10), null), 'unknown', 'a place that is not on the map');
	assert.equal(nearness(north(30, 10), gate), 'here');
	assert.equal(nearness(north(60, 10), gate), 'away');
	assert.equal(nearness(north(60, 10), gate, 80), 'here', 'a stop can be larger');
	assert.equal(nearness(north(30, 10), gate, 20), 'away', 'or smaller');
	assert.equal(nearness(north(10, 160), gate), 'near', 'a weak signal asks instead of telling');
	assert.equal(nearness(north(900, 160), gate), 'away');
	assert.equal(nearness(north(0, 2000), gate), 'lost');
	assert.equal(nearness(north(0, 5), { ...gate, approximate: true }), 'near', 'never "here" for an approximate place');
});

test('walk: a refresh comes back to the same stop, and nonsense starts over', () => {
	const now = 1_800_000_000_000;
	const kept = { mode: 'walk', at: 2, phase: 'going', auto: true, awake: false, saved: now - 60_000 };
	assert.deepEqual(readProgress(JSON.stringify(kept), 5, now), kept);
	assert.equal(readProgress(JSON.stringify({ ...kept, mode: 'home' }), 5, now)?.phase, 'here', 'at home there is nowhere to go');
	for (const wrong of [null, '', '{', '[]', JSON.stringify({ ...kept, at: 5 }), JSON.stringify({ ...kept, at: -1 }), JSON.stringify({ ...kept, saved: now - 13 * 3600_000 }), JSON.stringify({ ...kept, mode: 'fly' })]) {
		assert.equal(readProgress(wrong, 5, now), null, String(wrong));
	}
});

test('walk: the words shown are the ones being said', () => {
	const lines = [{ at: 24, end: 27 }, { at: 28, end: 35 }, { at: 60, end: 62 }];
	assert.equal(lineAt(lines, 20), -1);
	assert.equal(lineAt(lines, 25), 0);
	assert.equal(lineAt(lines, 27.6), 0, 'a short breath');
	assert.equal(lineAt(lines, 28), 1);
	assert.equal(lineAt(lines, 50), -1, 'a long silence');
	assert.equal(lineAt([], 5), -1);
});

test('walk: item numbers in sources become links for a reader who may see the item', () => {
	const typed = 'HS-0004\n- City directory, 1908, page 212\n2. HS-0009, a letter\nHS-0011 and HS-0004';
	assert.deepEqual(numbersIn(typed), ['HS-0004', 'HS-0009', 'HS-0011']);
	assert.deepEqual(sourceLines(typed, new Map([['HS-0004', 'Minutes [1912]'], ['HS-0011', 'Interview']])), [
		'[Minutes 1912](/i/HS-0004), HS-0004',
		'City directory, 1908, page 212',
		'HS-0009, a letter',
		'[HS-0011](/i/HS-0011) and [HS-0004](/i/HS-0004)'
	]);
	assert.deepEqual(sourceLines('HS-0004\nHS-0009\nABC-0001', new Map([['HS-0004', 'Minutes']]), new Set(['HS-0009'])), ['[Minutes](/i/HS-0004), HS-0004', 'ABC-0001'], 'a bare number of an item kept from this reader says nothing');
	assert.deepEqual(sourceLines('', new Map()), []);
});

test('walk: a first guess at how much a wide picture covers', () => {
	assert.deepEqual(guessView(8000, 4000), { h: 360, v: 180, facing: 0 });
	assert.deepEqual(guessView(16000, 3900), { h: 238, v: 58, facing: 0 });
});

test('streets: the box holds the points with room around them, and has a limit', () => {
	const [south, west, up, east] = boxAround(DOWNTOWN)!;
	for (const { lat, lng } of DOWNTOWN) assert.ok(lat > south && lat < up && lng > west && lng < east);
	assert.equal(boxAround([]), null);
	assert.ok(boxAround([DOWNTOWN[0]]), 'one place is enough');
	assert.equal(boxAround([DOWNTOWN[0], { lat: 34.2, lng: -84.1 }]), null, 'too far apart');
});

test('streets: a real answer becomes small, stays inside its box and keeps its names', () => {
	const box = boxAround(DOWNTOWN)!;
	const streets = fromOverpass(JSON.parse(answer), box)!;
	const size = JSON.stringify(streets).length;
	assert.ok(size < answer.length / 8, `${size} of ${answer.length}`);
	assert.ok(streets.names.some((name) => name.startsWith('Peachtree Street')), streets.names.slice(0, 20).join(', '));
	const [width, height] = [Math.round((box[3] - box[1]) * 1e5), Math.round((box[2] - box[0]) * 1e5)];
	for (const [kind, name, steps] of streets.lines) {
		assert.ok(KINDS[kind] && (name === -1 || streets.names[name]) && steps.length >= 4 && steps.length % 2 === 0);
		let [x, y] = [0, 0];
		for (let i = 0; i < steps.length; i += 2) {
			x += steps[i];
			y += steps[i + 1];
			assert.ok(x >= -1 && y >= -1 && x <= width + 1 && y <= height + 1, `${x}, ${y}`);
		}
	}
	const less = fromOverpass(JSON.parse(answer), box, 12_000)!;
	assert.ok(JSON.stringify(less).length <= 12_000);
	assert.ok(less.lines.some(([kind]) => KINDS[kind] === 'road'), 'main streets are the last to go');
	assert.equal(fromOverpass(JSON.parse(answer), box, 100), null);
	for (const wrong of [null, {}, { elements: 'x' }, { elements: [] }, { elements: [null, { type: 'way' }, { type: 'way', tags: { highway: 'primary' }, geometry: [null, { lat: 'x' }] }] }]) assert.equal(fromOverpass(wrong, box), null);
});

test('streets: each name is written once, on the map, and never over a stop', () => {
	const box = boxAround(DOWNTOWN)!;
	const streets = fromOverpass(JSON.parse(answer), box)!;
	const [W, H] = [800, 460];
	const project = ({ lat, lng }: { lat: number; lng: number }) => ({ x: ((lng - box[1]) / (box[3] - box[1])) * W, y: H - ((lat - box[0]) / (box[2] - box[0])) * H });
	const stop = { x: 400, y: 230, r: 60 };
	const { paths, labels } = layStreets(streets, project, W, H, [stop]);
	assert.ok(paths.length >= 3 && paths.every(({ d }) => d.startsWith('M') && !d.includes('NaN')));
	assert.ok(labels.length >= 5, `${labels.length} names`);
	assert.equal(new Set(labels.map(({ text }) => text)).size, labels.length);
	for (const { x, y, angle } of labels) {
		assert.ok(x > 0 && y > 0 && x < W && y < H && Math.abs(angle) <= 90);
		assert.ok(Math.hypot(x - stop.x, y - stop.y) > stop.r);
	}
});

const real = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = real;
});

function archive() {
	const { db, add, sqlite } = database();
	add('collection', { id: 'c', slug: 'c', title: 'C', prefix: 'C', features: '{"places":true}' });
	const place = (id: string, lat: number, lng: number, precision: string, status = 'published', access = 'public') => add('place', { id, collection_id: 'c', name: id, lat, lng, precision, status, access });
	place('gate', 33.7541, -84.3916, 'exact');
	place('grave', 33.7888, -84.3444, 'hidden');
	place('house', 33.7654, -84.3654, 'approximate');
	place('private', 33.7222, -84.3222, 'exact', 'published', 'stewards');
	place('market', 33.7535, -84.38, 'exact');
	add('tour', { id: 't', collection_id: 'c', slug: 'walk', title: 'Walk', status: 'published', access: 'public' });
	['private', 'gate', 'grave', 'house', 'market'].forEach((id, sort) => add('tour_stop', { id: `s${sort}`, tour_id: 't', sort, place_id: id }));
	return { db: db as D1Database, sqlite };
}
const steward = { ...ANONYMOUS, memberId: null, steward: ['c'] };
const map = { collectionId: 'c', tourId: 't' };
const env = { OVERPASS_URL: 'http://maps.test/' } as unknown as Env;

test('places: the link to a tour opens the stop this reader will find there', async () => {
	const { db, sqlite } = archive();
	const n = async (viewer: typeof ANONYMOUS, id: string) => (await placeForPage(db, viewer, id))?.tours[0]?.n;
	assert.equal(await n(ANONYMOUS, 'gate'), 1, 'the first stop is hidden from this reader');
	assert.equal(await n(ANONYMOUS, 'market'), 4);
	assert.equal(await n(steward, 'gate'), 2);
	sqlite.exec("DELETE FROM tour_stop WHERE place_id = 'gate'");
	assert.deepEqual((await placeForPage(db, ANONYMOUS, 'gate'))?.tours, []);
});

test('streets: nothing hidden, private or approximate is sent, and nothing about the archive', async () => {
	const { db } = archive();
	assert.deepEqual((await publicPoints(db, map)).map(({ id }) => id), ['gate', 'market']);
	let sent: { url: string; body: string; headers: Record<string, string> } | undefined;
	globalThis.fetch = (async (url: string, options: RequestInit) => {
		sent = { url: String(url), body: String(options.body), headers: options.headers as Record<string, string> };
		return new Response(answer);
	}) as typeof fetch;
	assert.deepEqual(await drawStreets(env, db, steward, map), { ok: true });
	assert.equal(sent!.url, 'http://maps.test/');
	assert.equal(sent!.headers['User-Agent'], 'Storywell');
	const query = new URLSearchParams(sent!.body).get('data')!;
	const box = boxAround([{ lat: 33.7541, lng: -84.3916 }, { lat: 33.7535, lng: -84.38 }]) as Box;
	assert.equal(query, overpassQuery(box), 'the box around the two public places, and nothing else');
	for (const secret of ['33.788', '84.344', '33.765', '84.365', '33.722', 'gate', 'Walk']) assert.ok(!sent!.body.includes(secret), secret);
	assert.ok((await streetsFor(db, 'c', 't'))!.lines.length > 50);
	assert.equal(await streetsFor(db, 'c'), null, 'the collection’s own map has none');
	await removeStreets(db, steward, map);
	assert.equal(await streetsFor(db, 'c', 't'), null);
});

test('streets: a place that is hidden or moved later takes the drawing off the map', async () => {
	for (const change of ["precision = 'hidden'", "precision = 'approximate'", "access = 'stewards'", "status = 'draft'", 'lat = 33.7544']) {
		const { db, sqlite } = archive();
		globalThis.fetch = (async () => new Response(answer)) as typeof fetch;
		await drawStreets(env, db, steward, map);
		assert.ok(await streetsFor(db, 'c', 't'));
		sqlite.exec(`UPDATE place SET ${change} WHERE id = 'gate'`);
		assert.equal(await streetsFor(db, 'c', 't'), null, change);
	}
});

test('streets: when the service is down, busy or silly, what was there stays', async () => {
	const { db, sqlite } = archive();
	globalThis.fetch = (async () => new Response(answer)) as typeof fetch;
	await drawStreets(env, db, steward, map);
	const before = JSON.stringify(await streetsFor(db, 'c', 't'));
	const failures: (() => Promise<Response>)[] = [
		async () => new Response('busy', { status: 429 }),
		async () => new Response('gateway', { status: 504 }),
		async () => { throw new TypeError('fetch failed'); },
		async () => new Response('<html>'),
		async () => new Response('{"elements":[]}'),
		async () => new Response(new ReadableStream({ pull: (stream) => stream.enqueue(new Uint8Array(1024 * 1024)) }))
	];
	for (const fail of failures) {
		globalThis.fetch = fail as typeof fetch;
		const result = await drawStreets(env, db, steward, map);
		assert.equal(result.ok, false);
		assert.match(result.ok ? '' : result.reason, /Nothing was changed/);
	}
	assert.equal(JSON.stringify(await streetsFor(db, 'c', 't')), before);
	globalThis.fetch = (async () => assert.fail('nothing should be asked')) as typeof fetch;
	sqlite.exec("UPDATE place SET precision = 'hidden'");
	assert.match(JSON.stringify(await drawStreets(env, db, steward, map)), /no place here that visitors can see/);
});
