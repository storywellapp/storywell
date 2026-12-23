// The way from stop to stop, and old maps laid over today's streets.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { ANONYMOUS } from '../src/lib/server/access.ts';
import { deskOldMaps, oldMapsFor, saveOldMap } from '../src/lib/server/old-maps.ts';
import type { TourRow } from '../src/lib/server/places.ts';
import { routeFor, routeForDesk, saveRoute, waysFor } from '../src/lib/server/routes.ts';
import { cornersAround, cornersFrom, readCorners, readPairs, shift } from '../src/lib/shared/lay.ts';
import { apart, findWay, headingAt, layRoute, measure, network, readLegs, spotAt, straightLeg, streetLeg, toStreet, turn, walkMinutes, waysFrom, waysQuery, type Spot } from '../src/lib/shared/route.ts';
import { boxAround, type Box } from '../src/lib/shared/streets.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';

// A town of one block. North is up, and each side is about 111 meters.
//
//   D---C        E---F is a bridge over the middle of A---B, and touches nothing.
//   |   |        G---H is a yard joined to no street.
//   A---B---K
const at = (x: number, y: number): Spot => [x / 1000, y / 1000];
const street = (tags: object, ...points: [number, number][]) => ({ type: 'way', tags, geometry: points.map(([x, y]) => ({ lat: y / 1000, lon: x / 1000 })) });
const home = { highway: 'residential' };
const TOWN = { elements: [
	street(home, [0, 0], [1, 0], [2, 0]),
	street(home, [1, 0], [1, 1]),
	street(home, [0, 0], [0, 1], [1, 1]),
	street({ highway: 'primary' }, [0.5, -0.5], [0.5, 0.5]),
	street(home, [0.4, 0.4], [0.6, 0.4])
] };
const BOX: Box = [-0.01, -0.01, 0.01, 0.01];
const town = () => network(waysFrom(TOWN, BOX)!);

test('route: the shorter way round is found, and it turns at the corners', () => {
	const net = town();
	const way = findWay(net, at(0, 0.6), at(1, 0.9))!;
	assert.deepEqual(way, [at(0, 0.6), at(0, 1), at(1, 1), at(1, 0.9)]);
	const low = findWay(net, at(0, 0.1), at(1, 0.2))!;
	assert.deepEqual(low, [at(0, 0.1), at(0, 0), at(1, 0), at(1, 0.2)]);
	assert.deepEqual(findWay(net, at(0, 0.2), at(0, 0.7)), [at(0, 0.2), at(0, 0.7)], 'two spots on one street');
	assert.deepEqual(findWay(net, at(0, 0.7), at(0, 0.2)), [at(0, 0.7), at(0, 0.2)], 'and back');
});

test('route: a bridge is not a crossing, and a street that leads nowhere is never used', () => {
	const net = town();
	assert.deepEqual(findWay(net, at(0.3, 0), at(0.8, 0)), [at(0.3, 0), at(0.8, 0)]);
	assert.deepEqual(toStreet(net, at(0.5, 0.41))!.spot[1], 0, 'the yard and the bridge are cut off, so the stop is put on a street that goes on');
});

test('route: a stop beside a street is brought to it, and one far away gets its own line', () => {
	const net = town();
	assert.deepEqual(findWay(net, at(1.2, 0.2), at(1.8, 0.2)), [at(1, 0.2), at(1, 0), at(1.8, 0)]);
	assert.deepEqual(findWay(net, at(3, 0), at(1.5, 0)), [at(3, 0), at(2, 0), at(1.5, 0)]);
});

test('route: the way stays on the street when sidewalks and paths run beside it', () => {
	const beside = [0.1, -0.1].map((y) => street({ highway: 'footway', footway: 'sidewalk' }, [0, y], [2, y]));
	const across = [0, 1, 2].map((x) => street({ highway: 'footway', footway: 'crossing' }, [x, -0.1], [x, 0], [x, 0.1]));
	const net = network(waysFrom({ elements: [...TOWN.elements, ...beside, ...across] }, BOX)!);
	assert.deepEqual(findWay(net, at(0.4, 0.2), at(1.7, -0.2)), [at(0.4, 0), at(1, 0), at(1.7, 0)]);
	// A path in a park, with no street near it, is used.
	const park = network(waysFrom({ elements: [...TOWN.elements, street({ highway: 'path' }, [2, 0], [2, 2])] }, BOX)!);
	assert.deepEqual(findWay(park, at(2.1, 1.5), at(1.5, 0)), [at(2, 1.5), at(2, 0), at(1.5, 0)]);
});

test('route: a leg can be pulled another way, and let go again', () => {
	const net = town();
	const [a, b] = [{ id: 'a', lat: 0.0001, lng: 0 }, { id: 'b', lat: 0.0002, lng: 0.001 }];
	const plain = streetLeg(net, a, b);
	const pulled = streetLeg(net, a, b, [at(0.5, 1.05)]);
	assert.ok(pulled.line.some(([lng, lat]) => lng === 0 && lat === 0.001) && !pulled.straight);
	assert.ok(measure(pulled.line).at(-1)! > measure(plain.line).at(-1)! + 50);
	assert.deepEqual(streetLeg(net, a, b, []), plain);
});

test('route: ways on foot only, crossings kept, and sidewalks go first when there is too much', () => {
	const many = { elements: [...TOWN.elements, street({ highway: 'motorway' }, [0, 0], [1, 1]), street({ ...home, access: 'private' }, [0, 0], [1, 1]), street({ ...home, foot: 'no' }, [0, 0], [1, 1]), street({ highway: 'footway', footway: 'sidewalk' }, [0, 0], [1, 1])] };
	assert.equal(waysFrom(many, BOX)!.lines.length, TOWN.elements.length + 1);
	assert.equal(waysFrom(many, BOX, JSON.stringify(waysFrom(many, BOX)).length - 1)!.lines.length, TOWN.elements.length);
	assert.equal(waysFrom(many, BOX, 40), null);
	// The middle of A-B-K is no bend, but a street begins there.
	assert.equal(waysFrom(TOWN, BOX)!.lines[0][1].length, 6);
	for (const odd of [null, {}, { elements: 'x' }, { elements: [null, { tags: home }, { tags: home, geometry: [null, { lat: 'x' }] }] }]) assert.equal(waysFrom(odd, BOX), null);
	assert.match(waysQuery(BOX), /bbox:-0\.01,-0\.01,0\.01,0\.01/);
});

test('route: lengths and times are of the way that is walked', () => {
	assert.deepEqual([walkMinutes(75), walkMinutes(750), walkMinutes(4500), walkMinutes(3)], [1, 10, 60, 1]);
	const net = town();
	const [a, b, c] = [{ id: 'a', lat: 0, lng: 0 }, { id: 'b', lat: 0.001, lng: 0.001 }, { id: 'c', lat: 0, lng: 0.002 }];
	const { route, legs } = layRoute([streetLeg(net, a, b), straightLeg(b, c)]);
	assert.deepEqual(route!.at(-1), [0.002, 0]);
	assert.deepEqual(legs.map(({ from, to, straight }) => [from, to, straight]), [['a', 'b', false], ['b', 'c', true]]);
	assert.ok(Math.abs(legs[0].meters - 223) < 2 && legs[0].minutes === 3);
	assert.ok(legs[0].start === 0 && legs[0].end === legs[1].start && legs[1].end === 1);
	assert.deepEqual(layRoute([]), { route: null, legs: [] });
	const steps = measure(route!);
	assert.deepEqual([spotAt(route!, steps, -5), spotAt(route!, steps, 1e9)], [route![0], route!.at(-1)]);
	assert.ok(Math.abs(headingAt([at(0, 0), at(0, 5)], measure([at(0, 0), at(0, 5)]), 100)) < 1);
	assert.deepEqual([turn(350, 10), turn(10, 350), turn(0, 180)], [20, -20, -180]);
});

test('route: a way that does not fit the stops is refused', () => {
	const points = [{ id: 'a', lat: 0, lng: 0 }, { id: 'b', lat: 0, lng: 0.001 }];
	const good = { from: 'a', to: 'b', straight: false, via: [], line: [[0, 0], [0.001, 0]] };
	assert.equal(readLegs([good], points)!.length, 1);
	assert.deepEqual(readLegs([{ ...good, straight: true, line: 'x' }], points)![0].line, [[0, 0], [0.001, 0]], 'a straight line is made here, not taken');
	for (const bad of [null, [], [good, good], [{ ...good, to: 'c' }], [{ ...good, line: [[0, 0]] }], [{ ...good, line: [[0, 0], ['0', 0]] }], [{ ...good, line: [[0, 0], [0.5, 0]] }], [{ ...good, via: Array(13).fill([0, 0]) }], [{ ...good, line: [[0, 0], [999, 0], [0.001, 0]] }]]) assert.equal(readLegs(bad, points), null, JSON.stringify(bad));
});

const downtown = JSON.parse(readFileSync(new URL('fixtures/streets/downtown-atlanta.json', import.meta.url), 'utf8'));
const GATE = { id: 'gate', lat: 33.7541, lng: -84.3916 };
const MARKET = { id: 'market', lat: 33.7535, lng: -84.38 };

test('route: through the real streets of downtown Atlanta, joined up and not much longer than the crow flies', () => {
	const net = network(waysFrom(downtown, boxAround([GATE, MARKET])!)!);
	const { line, straight } = streetLeg(net, GATE, MARKET);
	const long = measure(line).at(-1)!;
	const crow = apart([GATE.lng, GATE.lat], [MARKET.lng, MARKET.lat]);
	assert.ok(!straight && line.length > 8 && long > crow && long < crow * 1.6, `${Math.round(long)} against ${Math.round(crow)} meters`);
	const corners = new Set(net.spots.map((spot) => spot.map((n) => n.toFixed(6)).join()));
	for (const spot of line.slice(1, -1)) assert.ok(corners.has(spot.map((n) => n.toFixed(6)).join()), 'every bend is a corner of a street');
});

const real = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = real;
});
const steward = { ...ANONYMOUS, memberId: 'm', steward: ['c'] };
function archive() {
	const { db, add, sqlite } = database();
	add('member', { id: 'm', name: 'M' });
	add('collection', { id: 'c', slug: 'c', title: 'C', prefix: 'C', features: '{"places":true}', second_review: 0 });
	const place = (id: string, lat: number, lng: number, precision = 'exact') => add('place', { id, collection_id: 'c', name: id, lat, lng, precision, status: 'published', access: 'public' });
	place('gate', GATE.lat, GATE.lng);
	place('grave', 33.7601, -84.3851, 'hidden');
	place('house', 33.7499, -84.3801, 'approximate');
	place('market', MARKET.lat, MARKET.lng);
	add('tour', { id: 't', collection_id: 'c', slug: 'walk', title: 'Walk', status: 'published', access: 'public' });
	['gate', 'grave', 'house', 'market'].forEach((id, sort) => add('tour_stop', { id: `s${sort}`, tour_id: 't', sort, place_id: id }));
	const tour = sqlite.prepare("SELECT * FROM tour WHERE id = 't'").get() as unknown as TourRow;
	return { db: db as D1Database, sqlite, add, tour, env: { DB: db, OVERPASS_URL: 'http://streets.test/' } as unknown as Env };
}

test('route: hidden and approximate stops have no part in it, and what is kept is only used while it is true', async () => {
	const { db, sqlite, tour, env } = archive();
	const asked: string[] = [];
	globalThis.fetch = (async (_: string, options: RequestInit) => (asked.push(String(options.body)), Response.json(downtown))) as typeof fetch;
	assert.deepEqual((await routeFor(db, 't')).legs.map(({ from, to, straight }) => [from, to, straight]), [['gate', 'market', true]], 'straight, until it is drawn');
	const found = await waysFor(env, db, steward, tour);
	assert.ok('ways' in found);
	assert.deepEqual(found.ways.box, boxAround([GATE, MARKET]), 'the box is around the public stops and nothing else');
	assert.equal(asked.length, 1);
	assert.ok('ways' in (await waysFor(env, db, steward, tour)));
	assert.equal(asked.length, 1, 'asked once, then kept');
	const net = network(found.ways);
	assert.deepEqual(await saveRoute(db, steward, tour, [streetLeg(net, GATE, MARKET)]), { ok: true, movedToReview: false });
	const shown = await routeFor(db, 't');
	assert.ok(shown.route!.length > 8 && !shown.legs[0].straight);
	const before = shown.route;
	assert.doesNotMatch(JSON.stringify(shown), /grave|house|ways/);
	sqlite.exec("UPDATE place SET lat = 33.7605 WHERE id = 'grave'");
	assert.deepEqual((await routeFor(db, 't')).route, before, 'moving a hidden place changes nothing');
	for (const [change, back] of [["precision = 'hidden'", "precision = 'exact'"], ["precision = 'approximate'", "precision = 'exact'"], ["access = 'stewards'", "access = 'public'"], ["status = 'draft'", "status = 'published'"]]) {
		sqlite.exec(`UPDATE place SET ${change} WHERE id = 'market'`);
		assert.deepEqual(await routeFor(db, 't'), { route: null, legs: [] }, change);
		sqlite.exec(`UPDATE place SET ${back} WHERE id = 'market'`);
	}
	sqlite.exec("UPDATE place SET lat = 33.7536 WHERE id = 'market'");
	const moved = await routeForDesk(db, 't');
	assert.deepEqual([moved.missing, moved.legs[0].straight], [1, true], 'a stop that moved is joined by a straight line until the way is drawn again');
});

test('route: a bend beside a place that visitors cannot see is refused', async () => {
	const { db, tour } = archive();
	const leg = (via: Spot) => [{ from: 'gate', to: 'market', straight: false, via: [via], line: [[GATE.lng, GATE.lat], via, [MARKET.lng, MARKET.lat]] }];
	for (const via of [[-84.385, 33.76], [-84.3802, 33.7498]] as Spot[]) assert.match(JSON.stringify(await saveRoute(db, steward, tour, leg(via))), /would point at it/);
	assert.equal((await saveRoute(db, steward, tour, leg([-84.386, 33.7545]))).ok, true);
	assert.match(JSON.stringify(await saveRoute(db, steward, tour, [])), /stops have changed/);
});

test('route: with two reviewers, a new way on a published tour is read before it is public', async () => {
	const { db, sqlite, tour } = archive();
	sqlite.exec('UPDATE collection SET second_review = 1');
	assert.deepEqual(await saveRoute(db, steward, tour, [straightLeg(GATE, MARKET)]), { ok: true, movedToReview: true });
	const revision = () => sqlite.prepare("SELECT status, revision FROM tour WHERE id = 't'").get() as { status: string; revision: number };
	assert.equal(revision().status, 'review');
	const before = revision().revision;
	await saveRoute(db, steward, tour, [straightLeg(GATE, MARKET)]);
	assert.ok(revision().revision > before, 'a reviewer cannot approve what they did not see');
});

const A4 = 1.4;
const FRAME = cornersAround([-84.38, 33.755], 0.01, A4);
/** Where a spot on the picture falls, for a flat frame. */
const on = (x: number, y: number): Spot => [FRAME[0][0] + (FRAME[1][0] - FRAME[0][0]) * x, FRAME[0][1] + (FRAME[3][1] - FRAME[0][1]) * y];
const close = (a: Spot[] | null, b: Spot[], meters: number, why: string) => {
	assert.ok(a, why);
	a.forEach((spot, i) => assert.ok(apart(spot, b[i]) < meters, `${why}: corner ${i} is ${apart(spot, b[i]).toFixed(2)} meters off`));
};

test('old maps: two, three or four matched spots put the picture back where it was', () => {
	const spots: [number, number][] = [[0.1, 0.15], [0.9, 0.2], [0.8, 0.85], [0.2, 0.7]];
	const pairs = spots.map(([x, y]) => ({ at: [x, y] as [number, number], spot: on(x, y) }));
	assert.equal(cornersFrom(pairs.slice(0, 1), A4), null);
	for (const count of [2, 3, 4]) close(cornersFrom(pairs.slice(0, count), A4), FRAME, 0.6, `${count} spots`);
	// A page photographed at a slant comes out straight with four.
	const slanted = [[0.05, 0.02], [0.97, 0.1], [0.9, 0.95], [0.12, 0.88]] as [number, number][];
	const corners: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
	close(cornersFrom(corners.map((at, i) => ({ at, spot: on(...slanted[i]) })), A4), slanted.map(([x, y]) => on(x, y)), 0.1, 'slanted');
	assert.equal(cornersFrom([0.1, 0.5, 0.9].map((x) => ({ at: [x, x], spot: on(x, x) })), A4), null, 'three on one line say nothing about its width');
	assert.equal(cornersFrom([pairs[0], pairs[0]], A4), null);
	assert.equal(cornersFrom([pairs[0], { ...pairs[1], spot: pairs[2].spot }, { ...pairs[2], spot: pairs[1].spot }, pairs[3]], A4), null, 'two mixed up');
});

test('old maps: corners that cross, or cover half the world, are refused', () => {
	assert.deepEqual(readCorners(FRAME), FRAME);
	assert.ok(readCorners(shift(FRAME, FRAME[0], [-84.3, 33.8])));
	assert.equal(readCorners([FRAME[0], FRAME[2], FRAME[1], FRAME[3]]), null);
	assert.equal(readCorners([FRAME[0], FRAME[0], FRAME[2], FRAME[3]]), null);
	assert.equal(readCorners([[-100, 40], [0, 40], [0, -40], [-100, -40]]), null);
	for (const odd of [null, 'x', [], [[0, 0], [1, 0], [1, 1], ['0', 1]], [[0, 0], [1, 0], [1, 1], [0, NaN]]]) assert.equal(readCorners(odd), null);
	assert.deepEqual(readPairs([{ at: [0.5, 0.5], spot: [1, 2] }, { at: [2, 0], spot: [1, 2] }, null, { at: [0, 0] }]), [{ at: [0.5, 0.5], spot: [1, 2] }]);
});

test('old maps: the item decides who gets it', async () => {
	const { db, add, sqlite } = archive();
	add('blob', { sha256: 'h1', size: 5, mime: 'image/jpeg' });
	add('item', { id: 'i', collection_id: 'c', accession: 'C-1', title: 'Fire map', kind: 'map', date_text: '1911', status: 'published', record_access: 'public', file_access: 'public' });
	add('file', { id: 'f', item_id: 'i', sha256: 'h1', name: 'a.jpg' });
	add('item', { id: 'plain', collection_id: 'c', accession: 'C-2', title: 'No picture', status: 'published', record_access: 'public', file_access: 'public' });
	const map = { collectionId: 'c', tourId: 't' };
	assert.match(JSON.stringify(await saveOldMap(db, steward, map, { item: 'C-2', corners: FRAME })), /no picture/);
	assert.match(JSON.stringify(await saveOldMap(db, steward, map, { item: 'C-1', corners: [] })), /corners cross/);
	const made = await saveOldMap(db, steward, map, { item: 'C-1', corners: FRAME, opacity: 0.6 });
	assert.ok(made.ok);
	const [shown] = await oldMapsFor(db, ANONYMOUS, map);
	assert.deepEqual([shown.title, shown.date, shown.opacity, shown.corners], ['Fire map', '1911', 0.6, FRAME]);
	assert.equal('pairs' in shown, false);
	assert.equal((await oldMapsFor(db, ANONYMOUS, { collectionId: 'c', tourId: null })).length, 0, 'a tour’s own map is not on the map of all places');
	for (const [change, back] of [["record_access = 'stewards'", "record_access = 'public'"], ["file_access = 'stewards'", "file_access = 'public'"], ["status = 'draft'", "status = 'published'"]]) {
		sqlite.exec(`UPDATE item SET ${change} WHERE id = 'i'`);
		assert.deepEqual(await oldMapsFor(db, ANONYMOUS, map), [], change);
		assert.equal((await deskOldMaps(db, steward, map)).length, 1);
		sqlite.exec(`UPDATE item SET ${back} WHERE id = 'i'`);
	}
	sqlite.exec("UPDATE item SET status = 'withdrawn' WHERE id = 'i'");
	assert.deepEqual([await oldMapsFor(db, ANONYMOUS, map), await deskOldMaps(db, steward, map)], [[], []], 'withdrawn is gone for everybody');
});
