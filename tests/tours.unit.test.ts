// What a phone decides on a walk, and the streets that come out of a kept map: for
// the way on foot, and for the plain drawing.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PMTiles, zxyToTileId } from 'pmtiles';
import { ANONYMOUS } from '../src/lib/server/access.ts';
import { placeForPage } from '../src/lib/server/places.ts';
import { keepStreets, publicPoints, streetsDrawn, streetsFor } from '../src/lib/server/streets.ts';
import { thingsIn, thingsOn } from '../src/lib/map/squares.ts';
import { apart, measure, network, streetLeg, waysFrom } from '../src/lib/shared/route.ts';
import { boxAround, drawStreets, KINDS, layStreets, readStreets, type Streets } from '../src/lib/shared/streets.ts';
import { tileAt } from '../src/lib/shared/tiles.ts';
import { guessView, lineAt, nearness, numbersIn, readProgress, sourceLines } from '../src/lib/shared/walk.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';
// @ts-expect-error plain JavaScript
import { square } from './support/world.mjs';

const DOWNTOWN = [
	{ lat: 33.7541, lng: -84.3916 },
	{ lat: 33.7553, lng: -84.3882 },
	{ lat: 33.7535, lng: -84.38 }
];
/** The real streets there, © OpenStreetMap contributors. */
const file = new Uint8Array(readFileSync(new URL('./fixtures/streets/downtown-atlanta.pmtiles', import.meta.url)));
const BOX = boxAround(DOWNTOWN)!;
const downtown = await thingsOn(new PMTiles({ getKey: () => 'downtown', getBytes: async (offset, length) => ({ data: file.slice(offset, offset + length).buffer }) }), BOX);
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

test('streets: squares cut a street at their edges and leave out its corners, and both are put back', () => {
	const [, x, y] = tileAt(DOWNTOWN[0], 15);
	const four = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].map(([x, y]) => ({ x, y, bytes: square(zxyToTileId(15, x, y)) as Uint8Array }));
	const things = thingsIn(four);
	assert.equal(things.length, 8, 'two streets in each square');
	const net = network(waysFrom(things, BOX)!);
	assert.ok(net.main.every(Boolean), 'all joined into one');
	assert.equal(net.next.filter((next) => next.length === 4).length, 4, 'each square has one crossing');
	assert.deepEqual(thingsIn([]), []);
});

test('streets: the way through the real streets of downtown Atlanta is joined up, and not much longer than the crow flies', () => {
	const net = network(waysFrom(downtown, BOX)!);
	const [from, to] = [DOWNTOWN[0], DOWNTOWN[2]].map((point, i) => ({ id: String(i), ...point }));
	const { line, straight } = streetLeg(net, from, to);
	const long = measure(line).at(-1)!;
	const crow = apart([from.lng, from.lat], [to.lng, to.lat]);
	assert.ok(!straight && line.length > 8 && long > crow && long < crow * 1.6, `${Math.round(long)} against ${Math.round(crow)} meters`);
	const corners = new Set(net.spots.map((spot) => spot.map((n) => n.toFixed(6)).join()));
	for (const spot of line.slice(1, -1)) assert.ok(corners.has(spot.map((n) => n.toFixed(6)).join()), 'every bend is a corner of a street');
	assert.ok(downtown.some(({ drawn, walked }) => drawn === 'road' && !walked), 'nobody is sent along the motorway');
});

test('streets: the plain map is small, stays inside its box and keeps its names', () => {
	const streets = drawStreets(downtown, BOX)!;
	assert.ok(JSON.stringify(streets).length < 40_000, String(JSON.stringify(streets).length));
	assert.ok(streets.names.some((name) => name.startsWith('Peachtree Street')), streets.names.slice(0, 20).join(', '));
	const sent = JSON.parse(JSON.stringify(streets));
	assert.deepEqual(readStreets(sent, BOX), sent);
	const less = drawStreets(downtown, BOX, 12_000)!;
	assert.ok(JSON.stringify(less).length <= 12_000);
	assert.ok(less.lines.some(([kind]) => KINDS[kind] === 'road'), 'main streets are the last to go');
	assert.equal(drawStreets(downtown, BOX, 100), null);
	assert.equal(drawStreets([], BOX), null);
});

test('streets: only a drawing of the same box is kept', () => {
	const good: Streets = { box: BOX, names: ['Elm Street'], lines: [[7, 0, [0, 0, 100, 50]], [4, -1, [5, 5, -5, 10]]] };
	assert.deepEqual(readStreets(good, BOX), good);
	const line = (...one: unknown[]) => ({ ...good, lines: [one] });
	for (const bad of [null, 'x', [], {}, { ...good, box: [0, 0, 1, 1] }, { ...good, more: 1 }, { ...good, names: 'Elm' }, { ...good, names: [5] }, { ...good, names: ['x'.repeat(81)] }, { ...good, lines: [] }, line(8, 0, [0, 0, 1, 1]), line(7, 1, [0, 0, 1, 1]), line('length', 0, [0, 0, 1, 1]), line(7, 0, [0, 0]), line(7, 0, [0, 0, 1]), line(7, 0, [0, 0, 1, '1']), line(7, 0, [0, 0, 1, 0.5]), line(7, 0, [0, 0, 99999, 0]), line(7, 0, [0, 0, -9, 0]), { ...good, names: Array(3000).fill('x'.repeat(60)) }]) {
		assert.equal(readStreets(bad, BOX), null, JSON.stringify(bad)?.slice(0, 80));
	}
});

test('streets: each name is written once, on the map, and never over a stop', () => {
	const streets = drawStreets(downtown, BOX)!;
	const [W, H] = [800, 460];
	const project = ({ lat, lng }: { lat: number; lng: number }) => ({ x: ((lng - BOX[1]) / (BOX[3] - BOX[1])) * W, y: H - ((lat - BOX[0]) / (BOX[2] - BOX[0])) * H });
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
const POINTS = [{ id: 'gate', lat: 33.7541, lng: -84.3916 }, { id: 'market', lat: 33.7535, lng: -84.38 }];
const AROUND = boxAround(POINTS)!;
const kept = { collection_id: 'c', tour_id: 't', points: JSON.stringify(POINTS), box: JSON.stringify(AROUND) };

test('places: the link to a tour opens the stop this reader will find there', async () => {
	const { db, sqlite } = archive();
	const n = async (viewer: typeof ANONYMOUS, id: string) => (await placeForPage(db, viewer, id))?.tours[0]?.n;
	assert.equal(await n(ANONYMOUS, 'gate'), 1, 'the first stop is hidden from this reader');
	assert.equal(await n(ANONYMOUS, 'market'), 4);
	assert.equal(await n(steward, 'gate'), 2);
	sqlite.exec("DELETE FROM tour_stop WHERE place_id = 'gate'");
	assert.deepEqual((await placeForPage(db, ANONYMOUS, 'gate'))?.tours, []);
});

test('streets: the plain map is kept with the public points its map was made around', async () => {
	const { db } = archive();
	assert.deepEqual(await publicPoints(db, map), POINTS, 'nothing hidden, private or approximate');
	assert.equal(await streetsDrawn(db, map), false);
	const drawing = drawStreets(downtown, AROUND)!;
	assert.equal(await keepStreets(db, steward, kept, { ...drawing, box: BOX.map((side) => side + 1) }), false);
	assert.equal(await keepStreets(db, steward, kept, drawing), true);
	assert.equal(await streetsDrawn(db, map), true);
	assert.ok((await streetsFor(db, 'c', 't'))!.lines.length > 50);
	assert.equal(await streetsFor(db, 'c'), null, 'the collection’s own map has none');
	const small = { ...drawing, lines: drawing.lines.slice(0, 3) };
	await keepStreets(db, steward, kept, small);
	assert.deepEqual(await streetsFor(db, 'c', 't'), small, 'one for each map');
});

test('streets: a place that is hidden or moved later takes the plain map away', async () => {
	for (const change of ["precision = 'hidden'", "precision = 'approximate'", "access = 'stewards'", "status = 'draft'", 'lat = 33.7544']) {
		const { db, sqlite } = archive();
		await keepStreets(db, steward, kept, drawStreets(downtown, AROUND));
		assert.ok(await streetsFor(db, 'c', 't'));
		sqlite.exec(`UPDATE place SET ${change} WHERE id = 'gate'`);
		assert.equal(await streetsFor(db, 'c', 't'), null, change);
	}
});
