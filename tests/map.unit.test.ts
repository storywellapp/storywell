// The map of today's streets: which squares are kept, who may have them, and how it looks.

import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, test } from 'node:test';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { PMTiles, zxyToTileId } from 'pmtiles';
import { arrange, groupText } from '../src/lib/map/arrange.ts';
import { Held } from '../src/lib/map/held.ts';
import { along, isDark, mapStyle, mix, readColor, type Looks } from '../src/lib/map/style.ts';
import { ANONYMOUS } from '../src/lib/server/access.ts';
import { clearLostMaps, fetchMap, mapFor, mapKept, removeMap, serveMap } from '../src/lib/server/basemap.ts';
import { areaFor, joinStretches, readDirectory, tileAt, writeArchive, writeDirectory } from '../src/lib/shared/tiles.ts';
// @ts-expect-error plain JavaScript
import { openStorage } from '../server/storage.mjs';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';
// @ts-expect-error plain JavaScript
import { partOf, square, world } from './support/world.mjs';

const GATE = { lat: 33.7541, lng: -84.3916 };
const MARKET = { lat: 33.7535, lng: -84.38 };

test('tiles: a point is in the square every web map says it is in', () => {
	assert.deepEqual(tileAt(GATE, 0), [0, 0, 0]);
	assert.deepEqual(tileAt(GATE, 15), [15, 8702, 13116]);
	assert.deepEqual(tileAt({ lat: 51.5074, lng: -0.1278 }, 10), [10, 511, 340]);
	assert.deepEqual(tileAt({ lat: 90, lng: 180 }, 3), [3, 7, 0], 'the pole and the date line stay on the map');
	assert.deepEqual(tileAt({ lat: -90, lng: -180 }, 3), [3, 0, 7]);
});

test('tiles: a town gets every zoom, and places far apart get detail close around each', () => {
	const town = areaFor([GATE, MARKET])!;
	assert.equal(town.deepest, 15);
	assert.ok(town.ids.length < 120, `${town.ids.length} squares`);
	assert.deepEqual(town.ids, [...new Set(town.ids)].sort((a, b) => a - b));
	const far = [GATE, { lat: 6.5244, lng: 3.3792 }, { lat: -33.92, lng: 18.42 }, { lat: 53.42, lng: -7.94 }];
	const spread = areaFor(far)!;
	assert.equal(spread.deepest, 15);
	for (const point of far) for (let z = 0; z <= 15; z++) assert.ok(spread.ids.includes(zxyToTileId(...tileAt(point, z))), `${JSON.stringify(point)} at ${z}`);
	assert.ok(!spread.ids.includes(zxyToTileId(...tileAt({ lat: 40, lng: -40 }, 12))), 'nothing close up between them');
	const many = Array.from({ length: 3000 }, (_, i) => ({ lat: ((i * 7919) % 1200) / 10 - 60, lng: ((i * 104729) % 3400) / 10 - 170 }));
	const capped = areaFor(many)!;
	assert.ok(capped.ids.length <= 1400 && capped.deepest < 15 && capped.deepest >= 3, `${capped.ids.length} squares to zoom ${capped.deepest}`);
	assert.equal(areaFor([]), null);
});

test('tiles: lists and files can be read back, by our own reader and by the usual one', async () => {
	const entries = [
		{ tileId: 5, offset: 0, length: 300, runLength: 1 },
		{ tileId: 9, offset: 300, length: 70000, runLength: 3 },
		{ tileId: 1e9, offset: 5e9, length: 1, runLength: 0 }
	];
	assert.deepEqual(readDirectory(writeDirectory(entries)), entries);
	const { ids, box } = areaFor([GATE])!;
	const sea = new Uint8Array([1, 2, 3]);
	const file = writeArchive(ids.map((id, i) => ({ id, key: i % 3 ? id : 'sea', bytes: i % 3 ? new Uint8Array([id % 256, i % 256]) : sea })), { box, metadata: { name: 'x' }, zooms: [0, 15] });
	const reader = new PMTiles({ getKey: () => 'k', getBytes: async (offset, length) => ({ data: file.slice(offset, offset + length).buffer }) }, undefined, async (buffer, how) => (how === 2 && new Uint8Array(buffer)[0] === 31 ? new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buffer));
	const header = await reader.getHeader();
	assert.deepEqual([header.maxZoom, header.clustered, header.numAddressedTiles], [15, true, ids.length]);
	assert.ok(Math.abs(header.minLat - box[0]) < 1e-6 && Math.abs(header.maxLon - box[3]) < 1e-6);
	const [z, x, y] = tileAt(GATE, 15);
	const at = ids.indexOf(zxyToTileId(z, x, y));
	assert.deepEqual([...new Uint8Array((await reader.getZxy(z, x, y))!.data)], at % 3 ? [ids[at] % 256, at % 256] : [...sea]);
	assert.equal(await reader.getZxy(15, 0, 0), undefined);
	assert.ok(file.length < 16384, 'open sea is kept once');
});

test('tiles: pieces are joined until there are few enough, and the widest gaps are left out', () => {
	const pieces = [0, 1000, 2000, 900_000, 5_000_000, 5_000_500].map((offset) => ({ offset, length: 400 }));
	assert.deepEqual(joinStretches(pieces, 10, 1000), [{ offset: 0, length: 2400 }, { offset: 900_000, length: 400 }, { offset: 5_000_000, length: 900 }]);
	assert.deepEqual(joinStretches(pieces.toReversed(), 2, 1000), [{ offset: 0, length: 900_400 }, { offset: 5_000_000, length: 900 }]);
	assert.equal(joinStretches(pieces, 1).length, 1);
});

const real = globalThis.fetch;
const folder = mkdtempSync(join(tmpdir(), 'storywell-map-'));
afterEach(() => {
	globalThis.fetch = real;
});
after(() => rmSync(folder, { recursive: true, force: true }));

const steward = { ...ANONYMOUS, steward: ['c'] };
const TOUR = { collectionId: 'c', tourId: 't' };
let made = 0;
function archive(more: [string, number, number][] = []) {
	const { db, add, sqlite } = database();
	add('collection', { id: 'c', slug: 'c', title: 'C', prefix: 'C', features: '{"places":true}' });
	const place = (id: string, lat: number, lng: number, precision = 'exact', access = 'public') => add('place', { id, collection_id: 'c', name: id, lat, lng, precision, status: 'published', access });
	place('gate', GATE.lat, GATE.lng);
	place('market', MARKET.lat, MARKET.lng);
	place('grave', 33.9888, -84.1444, 'hidden');
	place('house', 34.0654, -84.5654, 'approximate');
	place('private', 33.5222, -84.7222, 'exact', 'stewards');
	for (const [id, lat, lng] of more) place(id, lat, lng);
	add('tour', { id: 't', collection_id: 'c', slug: 'walk', title: 'Walk', status: 'draft', access: 'public' });
	['private', 'gate', 'grave', 'house', 'market', ...more.map(([id]) => id)].forEach((id, sort) => add('tour_stop', { id: `s${sort}`, tour_id: 't', sort, place_id: id }));
	const root = join(folder, String(++made));
	return { sqlite, root, env: { DB: db as D1Database, FILES: openStorage(root), BASEMAP_URL: 'http://maps.test/world.pmtiles' } as unknown as Env };
}
/** Stands in for the map of the world, and remembers what it was asked. */
function serve(file: Buffer) {
	const asked: { url: string; range: string; agent: string }[] = [];
	globalThis.fetch = (async (url: string, options: RequestInit) => {
		const headers = new Headers(options?.headers);
		asked.push({ url: String(url), range: headers.get('range') ?? '', agent: headers.get('user-agent') ?? '' });
		const [status, more, bytes] = partOf(file, headers.get('range'));
		return new Response(bytes, { status, headers: more });
	}) as typeof fetch;
	return asked;
}
const whole = () => null;

test('map: only what is around public places is asked for, and the squares come back as they were', async () => {
	const { env, root } = archive();
	const everything = [GATE, MARKET, { lat: 33.9888, lng: -84.1444 }, { lat: 34.0654, lng: -84.5654 }, { lat: 33.5222, lng: -84.7222 }];
	const asked = serve(world(everything, { gap: 300 }));
	const said: number[] = [];
	const result = await fetchMap(env, steward, TOUR, { say: ({ done, of }) => said.push(done / of) });
	assert.ok(result.ok && 'bytes' in result, JSON.stringify(result));
	assert.ok(asked.length < 48 && asked.every(({ url, agent, range }) => url === 'http://maps.test/world.pmtiles' && agent === 'Storywell' && /^bytes=\d+-\d+$/.test(range)));
	assert.equal(said.at(-1), 1);
	const source = (await mapFor(env.DB, steward, 'c', 't'))!;
	const file = new Uint8Array(await (await serveMap(env, steward, source.url.split('/').pop()!, whole))!.arrayBuffer());
	assert.equal(file.length, source.bytes);
	const reader = new PMTiles({ getKey: () => source.url, getBytes: async (offset, length) => ({ data: file.slice(offset, offset + length).buffer }) });
	for (const z of [0, 9, 13, 15]) {
		const tile = await reader.getZxy(...tileAt(MARKET, z));
		assert.deepEqual(Buffer.from(tile!.data), square(zxyToTileId(...tileAt(MARKET, z))), `zoom ${z}`);
	}
	// Nothing in it gives away the places a visitor cannot see.
	assert.deepEqual(areaFor([GATE, MARKET])!.box, source.box);
	for (const secret of everything.slice(2)) assert.equal(await reader.getZxy(...tileAt(secret, 15)), undefined, JSON.stringify(secret));
	assert.deepEqual(readdirSync(join(root, 'maps')).filter((name) => !name.endsWith('.type')).length, 1);
});

test('map: a visitor gets it only while the tour and every place it was made around are public', async () => {
	const { env, sqlite } = archive();
	serve(world([GATE, MARKET]));
	await fetchMap(env, steward, TOUR);
	const id = (await mapFor(env.DB, steward, 'c', 't'))!.url.split('/').pop()!;
	const open = async (viewer = ANONYMOUS) => Boolean(await serveMap(env, viewer, id, whole)) && Boolean(await mapFor(env.DB, viewer, 'c', 't'));
	assert.equal(await open(), false, 'the tour is a draft');
	assert.equal(await open(steward), true);
	sqlite.exec("UPDATE tour SET status = 'published'");
	assert.equal(await open(), true);
	sqlite.exec("UPDATE tour SET access = 'stewards'");
	assert.equal(await open(), false);
	sqlite.exec("UPDATE tour SET access = 'public'");
	for (const [change, back] of [["precision = 'hidden'", "precision = 'exact'"], ["precision = 'approximate'", "precision = 'exact'"], ["access = 'stewards'", "access = 'public'"], ["status = 'draft'", "status = 'published'"], ['lat = 33.7544', `lat = ${GATE.lat}`]]) {
		sqlite.exec(`UPDATE place SET ${change} WHERE id = 'gate'`);
		assert.equal(await open(), false, change);
		assert.equal(await open(steward), false, `${change}, for a steward too`);
		assert.equal((await mapKept(env.DB, steward, TOUR))!.shown, false);
		sqlite.exec(`UPDATE place SET ${back} WHERE id = 'gate'`);
		assert.equal(await open(), true, back);
	}
	sqlite.exec(`UPDATE collection SET features = '{"places":false}'`);
	assert.equal(await serveMap(env, ANONYMOUS, id, whole), null, 'places are switched off');
	assert.equal(await serveMap(env, ANONYMOUS, 'nothing', whole), null);
});

test('map: part of it can be asked for, and a new one has a new address', async () => {
	const { env, root } = archive();
	serve(world([GATE, MARKET]));
	await fetchMap(env, steward, TOUR);
	const first = (await mapFor(env.DB, steward, 'c', 't'))!;
	const id = first.url.split('/').pop()!;
	const part = (await serveMap(env, steward, id, () => ({ offset: 0, length: 7 })))!;
	assert.equal(part.status, 206);
	assert.equal(await part.text(), 'PMTiles');
	assert.equal(part.headers.get('content-range'), `bytes 0-6/${first.bytes}`);
	assert.match(part.headers.get('cache-control')!, /private.*immutable.*no-transform/);
	assert.equal(part.headers.get('content-encoding'), null);
	await fetchMap(env, steward, TOUR);
	assert.notEqual((await mapFor(env.DB, steward, 'c', 't'))!.url, first.url);
	assert.equal(await serveMap(env, steward, id, whole), null, 'the old one is gone');
	await removeMap(env, steward, TOUR);
	assert.equal(await mapFor(env.DB, steward, 'c', 't'), null);
	assert.deepEqual(readdirSync(join(root, 'maps')), []);
});

test('map: places far apart take several goes, and nobody can finish what was started for another map', async () => {
	const far: [string, number, number][] = [['lagos', 6.5244, 3.3792], ['cape', -33.92, 18.42], ['athlone', 53.42, -7.94], ['lima', -12.05, -77.04], ['sydney', -33.86, 151.2]];
	const { env, sqlite } = archive(far);
	const asked = serve(world([GATE, MARKET, ...far.map(([, lat, lng]) => ({ lat, lng }))], { gap: 300_000 }));
	let result = await fetchMap(env, steward, TOUR);
	let goes = 1;
	assert.ok(result.ok && 'more' in result, 'not in one go');
	const other = await fetchMap(env, steward, { collectionId: 'c', tourId: null }, { resume: result.more });
	assert.equal(other.ok, false);
	for (let before = 0; result.ok && 'more' in result; goes++) {
		before = asked.length;
		result = await fetchMap(env, steward, TOUR, { resume: result.more });
		assert.ok(asked.length - before <= 34, 'a Worker may ask 50 times in one go');
	}
	assert.ok(result.ok && goes > 1 && goes < 8, `${goes} goes: ${JSON.stringify(result)}`);
	const source = (await mapFor(env.DB, steward, 'c', 't'))!;
	assert.equal(source.deepest, 15);
	const file = new Uint8Array(await (await serveMap(env, steward, source.url.split('/').pop()!, whole))!.arrayBuffer());
	const reader = new PMTiles({ getKey: () => source.url, getBytes: async (offset, length) => ({ data: file.slice(offset, offset + length).buffer }) });
	for (const [name, lat, lng] of far) for (const z of [6, 12, 15]) assert.deepEqual(Buffer.from((await reader.getZxy(...tileAt({ lat, lng }, z)))!.data), square(zxyToTileId(...tileAt({ lat, lng }, z))), `${name} at ${z}`);
	assert.equal((await env.FILES.list({ prefix: 'maps/' })).objects.length, 1, 'the parts are gone');
	// A tour that is deleted leaves a file behind, and the nightly job takes it.
	sqlite.exec("DELETE FROM tour WHERE id = 't'");
	const later = Date.now;
	Date.now = () => later() + 7200_000;
	await clearLostMaps(env);
	Date.now = later;
	assert.equal((await env.FILES.list({ prefix: 'maps/' })).objects.length, 0);
});

test('map: when the service is down, busy or silly, what was there stays', async () => {
	const { env, sqlite } = archive();
	serve(world([GATE, MARKET]));
	await fetchMap(env, steward, TOUR);
	const before = (await mapFor(env.DB, steward, 'c', 't'))!.url;
	for (const answer of [
		async () => new Response('busy', { status: 503 }),
		async () => { throw new TypeError('fetch failed'); },
		// A server that ignores the range would send the whole world.
		async () => new Response(new Uint8Array(20000), { status: 200 }),
		async () => new Response(new Uint8Array(16384), { status: 206 }),
		async () => new Response(new Uint8Array(99999), { status: 206 })
	]) {
		globalThis.fetch = answer as typeof fetch;
		const result = await fetchMap(env, steward, TOUR);
		assert.match(result.ok ? '' : result.reason, /Nothing was changed/);
	}
	assert.equal((await mapFor(env.DB, steward, 'c', 't'))!.url, before);
	globalThis.fetch = (async () => assert.fail('nothing should be asked')) as typeof fetch;
	sqlite.exec("UPDATE place SET precision = 'hidden'");
	assert.match(JSON.stringify(await fetchMap(env, steward, TOUR)), /no place here that visitors can see/);
});

test('pins: those on top of each other stand together, and the current one stands alone', () => {
	assert.deepEqual([[1], [3, 4], [5, 3, 4], [2, 7], [1, 2, 9], [undefined, undefined]].map(groupText), ['1', '3, 4', '3–5', '2, 7', '3', '2']);
	const pin = (id: string, x: number, y = 0, n?: number) => ({ id, name: `Place ${id}`, x, y, n });
	const pins = [pin('a', 0), pin('b', 10), pin('c', 400), pin('d', 405)];
	assert.deepEqual(arrange(pins).map(({ ids }) => ids), [['a', 'b'], ['c', 'd']]);
	assert.deepEqual(arrange(pins, { current: 'b' }).map(({ ids }) => ids), [['a'], ['b'], ['c', 'd']]);
	const ring = arrange([pin('a', 0), pin('b', 0), pin('c', 0)], { open: true });
	assert.equal(ring.length, 3);
	for (const [i, one] of ring.entries()) for (const other of ring.slice(i + 1)) assert.ok(Math.hypot(one.x - other.x, one.y - other.y) > 24, 'on one spot, they are laid out so that each can be pressed');
	assert.deepEqual(arrange([pin('a', 0), pin('b', 60)]).map(({ side }) => side), ['left', 'right'], 'names never cover each other');
	assert.deepEqual(arrange([pin('a', 0, 0, 1), pin('b', 300, 0, 2)], { current: 'b' }).map(({ side }) => side), [null, 'right'], 'with numbers, only the current one has its name');
});

const colors = { ground: '#f1ede4', water: '#b5d0dc', park: '#d5e2c4', street: '#ffffff', building: '#e2d9c8', ink: '#1b1d1f', label: '#5b5c5d', accent: '#8a3b2a' };
const night = { ground: '#17191c', water: '#17394a', park: '#22342a', street: '#3a3e44', building: '#2c3036', ink: '#ecebe6', label: '#bdbdb8', accent: '#d08a78' };
const looks: Looks = { colors, tiles: 'archive://x/{z}/{x}/{y}', deepest: 15, glyphs: 'https://a.test/glyphs/{fontstack}/{range}.pbf', tilt: false, route: [[-84.39, 33.75], [-84.38, 33.76]], drawn: 1, walked: 0.4, areas: [{ ...GATE, meters: 600 }], you: { ...GATE, accuracy: 20 }, overlay: null };

test('style: it is a sound style in light and dark, flat and tilted, and with an old map on it', () => {
	const overlay: Looks['overlay'] = { src: 'https://a.test/x.jpg', corners: [[-84.39, 33.76], [-84.38, 33.76], [-84.38, 33.75], [-84.39, 33.75]], opacity: 0.7 };
	for (const one of [looks, { ...looks, tilt: true }, { ...looks, colors: night }, { ...looks, colors: night, tilt: true }, { ...looks, overlay }, { ...looks, route: null, you: null, areas: [], walked: 0, drawn: 0 }]) {
		const style = mapStyle(one);
		assert.deepEqual(validateStyleMin(style as never).map(({ message }) => message), []);
		assert.equal(new Set(style.layers.map(({ id }) => id)).size, style.layers.length);
		const addresses = JSON.stringify(style).match(/https?:\/\/[^"]+/g)!;
		assert.ok(addresses.every((address) => address.startsWith('https://a.test/')), 'nobody else is asked');
	}
	const ids = mapStyle({ ...looks, overlay }).layers.map(({ id }) => id);
	assert.ok(ids.indexOf('old') > ids.indexOf('highway') && ids.indexOf('old') < ids.indexOf('route') && ids.indexOf('route') < ids.indexOf('name-major'), 'the old map covers the streets, and not the route or the names');
	const fonts = new Set(JSON.stringify(mapStyle(looks)).match(/"(regular|medium|italic|bold)"/g)!.map((name) => name.slice(1, -1)));
	for (const font of fonts) assert.ok(readdirSync(new URL('../static/glyphs', import.meta.url)).includes(font), `${font} is in static/glyphs`);
});

test('style: colors are read the way browsers write them', () => {
	assert.deepEqual(readColor('rgb(138, 59, 42)'), [138, 59, 42]);
	assert.deepEqual(readColor('rgba(138, 59, 42, 0.5)'), [138, 59, 42]);
	assert.deepEqual(readColor('color(srgb 0.5 0 1)'), [128, 0, 255]);
	assert.deepEqual(readColor('color(srgb 0.5 none 1 / 0.4)'), [128, 0, 255]);
	assert.deepEqual(readColor('oklab(1 0 0)'), [255, 255, 255]);
	assert.deepEqual(readColor('oklch(0.627955 0.257683 29.2339)'), [255, 0, 0]);
	for (const odd of ['', 'red', 'color(display-p3 1 0 0)', 'rgb(1)']) assert.equal(readColor(odd), null, odd);
	assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
	assert.deepEqual([isDark('#17191c'), isDark('#f1ede4')], [true, false]);
});

test('style: the route is strong as far as it was walked, and clear where it is not drawn yet', () => {
	const stops = (drawn: number, done: number) => (along('strong', 'soft', drawn, done) as unknown[]).slice(2);
	assert.deepEqual(stops(1, 0.4), ['strong', 0.4, 'soft']);
	assert.deepEqual(stops(0.7, 0.4), ['strong', 0.4, 'soft', 0.7, 'rgba(0,0,0,0)']);
	assert.deepEqual(stops(0.3, 0.4), ['strong', 0.3, 'rgba(0,0,0,0)']);
	assert.deepEqual(stops(1, 0), ['soft', 1, 'soft']);
	assert.deepEqual(stops(1, 1), ['strong', 1, 'strong']);
	assert.deepEqual(stops(0, 0), ['rgba(0,0,0,0)', 1, 'rgba(0,0,0,0)']);
	assert.deepEqual(stops(9, -3), ['soft', 1, 'soft']);
});

test('held: a map file that does not come is told apart from one that did, and can be asked for again', async (t) => {
	let signal = false;
	t.mock.method(globalThis, 'fetch', async () => {
		if (!signal) throw new TypeError('Failed to fetch');
		return new Response(new Uint8Array([1, 2, 3, 4]));
	});
	await assert.rejects(new Held('/map/one').whole, 'nothing is drawn from a file that is not here');
	signal = true;
	const held = new Held('/map/one');
	assert.equal((await held.whole).byteLength, 4);
	signal = false;
	assert.deepEqual([...new Uint8Array((await held.getBytes(1, 2)).data)], [2, 3], 'no signal is needed any more');
});
