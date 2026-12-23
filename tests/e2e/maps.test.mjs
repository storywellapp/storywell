// Today's streets, from the button in the Desk to the squares a visitor's browser reads.

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { PMTiles, zxyToTileId } from 'pmtiles';
import { thingsOn } from '../../src/lib/map/squares.ts';
import { network, streetLeg, waysFrom } from '../../src/lib/shared/route.ts';
import { boxAround, drawStreets } from '../../src/lib/shared/streets.ts';
import { tileAt } from '../../src/lib/shared/tiles.ts';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, member, sql } from '../support/helpers.mjs';
import { partOf, square, world } from '../support/world.mjs';

const visitor = anonymous();
const MINE = '/c/harbor-street-mill/tours/map-test-walk';
const YES = { harm: 'on', accuracy: 'on' };
const PLACES = { church: ['mapplacechurch0000001', 33.7535, -84.3762], hall: ['mapplacehall000000001', 33.7556, -84.3789], grave: ['mapplacegrave00000001', 33.7888, -84.3444] };
const point = ([, lat, lng]) => ({ lat, lng });
let ada;
let bo;
let desk;
let tourId;

// Stands in for the map of the world. The archive under test is started with this address.
const asked = [];
let file;
let down = false;
const maps = createServer((request, response) => {
	asked.push({ url: request.url, range: request.headers.range, agent: request.headers['user-agent'] });
	const [status, headers, bytes] = down ? [503, {}, Buffer.from('busy')] : partOf(file, request.headers.range);
	response.writeHead(status, { 'content-type': 'application/octet-stream', ...headers }).end(bytes);
});

/** Presses the button, and gives back every line of the answer. */
async function get(person, what) {
	const lines = [];
	for (let more = null; ; ) {
		const response = await fetch(`${ORIGIN}/desk/api/map`, { method: 'POST', headers: person.headers({ 'content-type': 'application/json', origin: ORIGIN }), body: JSON.stringify({ ...what, more }), redirect: 'manual' });
		if (response.status !== 200) return [{ ok: false, status: response.status }];
		lines.push(...(await response.text()).trim().split('\n').map((line) => JSON.parse(line)));
		more = lines.at(-1).more;
		if (!more) return lines;
	}
}
/** The address of the map on a page, for one reader. */
const sourceOn = async (person, path) => (await person.text(`${path}/__data.json`)).body.match(/\/map\/[a-z0-9]+/)?.[0] ?? null;

before(async () => {
	await new Promise((resolve) => maps.listen(Number(new URL(ORIGIN).port) + 1000, '127.0.0.1', resolve));
	const role = { roles: [{ collectionId: HARBOR, role: 'steward' }] };
	ada = await member('Ada Mapper', role);
	bo = await member('Bo Mapper', role);
	const row = ([id, lat, lng], name, precision) => `('${id}', '${HARBOR}', '${name}', '', ${lat}, ${lng}, '${precision}', 'public', 'published', 1, 1)`;
	sql(`INSERT INTO place (id, collection_id, name, summary, lat, lng, precision, access, status, created_at, updated_at) VALUES
		${row(PLACES.church, 'Map church', 'exact')}, ${row(PLACES.hall, 'Map hall', 'exact')}, ${row(PLACES.grave, 'Map grave', 'hidden')}`);
	const open = sql(`SELECT lat, lng FROM place WHERE collection_id = '${HARBOR}' AND lat IS NOT NULL`);
	file = world([...open, ...Object.values(PLACES).map(point)], { gap: 200 });
	const made = await ada.form('/desk/places?/tour', { collection: HARBOR, title: 'Map test walk' });
	tourId = made.result.location.split('/').pop();
	desk = `/desk/places/tours/${tourId}`;
	const stops = [PLACES.church, PLACES.grave, PLACES.hall].map(([place_id]) => ({ place_id, title: '', body: '', accession: '', at: null }));
	assert.equal((await ada.form(`${desk}?/save`, { title: 'Map test walk', slug: 'map-test-walk', access: 'public', stops: JSON.stringify(stops) })).type, 'success');
});
after(() => {
	maps.close();
	sql(`DELETE FROM tour WHERE id = '${tourId}'; DELETE FROM base_map; DELETE FROM place WHERE id LIKE 'mapplace%'`);
});

test('map: only a steward can ask for one, and it comes with its progress', async () => {
	assert.equal((await get(visitor, { tour: tourId }))[0].ok, false);
	assert.equal((await get(visitor, { collection: HARBOR }))[0].ok, false);
	assert.equal(asked.length, 0);
	const lines = await get(ada, { tour: tourId });
	assert.equal(lines.at(-1).ok, true, JSON.stringify(lines.at(-1)));
	assert.ok(lines.at(-1).bytes > 1000);
	const progress = lines.filter((line) => line.of);
	assert.ok(progress.length && progress.at(-1).done === progress.at(-1).of);
	assert.ok(asked.length > 2 && asked.length < 49 && asked.every(({ url, agent, range }) => url === '/world.pmtiles' && agent === 'Storywell' && /^bytes=\d+-\d+$/.test(range)));
	assert.match((await ada.text(desk)).body, /Take the map away/);
});

test('map: a draft’s map is for stewards, and a published one is for everybody', async () => {
	const url = await sourceOn(ada, `${MINE}/walk`);
	assert.ok(url);
	assert.equal((await ada.get(url)).status, 200);
	assert.equal((await visitor.get(url)).status, 404);
	assert.equal((await ada.form(`${desk}?/submit`, YES)).type, 'success');
	assert.equal((await visitor.get(url)).status, 404);
	assert.equal((await bo.approve(desk)).type, 'success');
	for (const path of [MINE, `${MINE}/walk`]) assert.equal(await sourceOn(visitor, path), url, path);
	const response = await visitor.get(url, { range: 'bytes=0-6' });
	assert.equal(response.status, 206);
	assert.equal(await response.text(), 'PMTiles');
	assert.match(response.headers.get('cache-control'), /private.*immutable/);
	assert.equal(response.headers.get('content-encoding'), null);
	const before = asked.length;
	const reader = new PMTiles(ORIGIN + url);
	for (const z of [0, 11, 15]) {
		const at = tileAt(point(PLACES.hall), z);
		assert.deepEqual(Buffer.from((await reader.getZxy(...at)).data), square(zxyToTileId(...at)), `zoom ${z}`);
	}
	assert.equal(await reader.getZxy(...tileAt(point(PLACES.grave), 15)), undefined, 'the hidden place is not on it');
	assert.equal(asked.length, before, 'looking at the map asks nobody');
	assert.doesNotMatch((await visitor.text(`${MINE}/walk/__data.json`)).body, /33\.7888|84\.3444/);
	assert.equal((await visitor.get('/map/nothing')).status, 404);
	assert.equal((await visitor.get('/map/..%2Fblobs')).status, 404);
});

test('the plain map: made from the kept one, shown on every page without a map to move in, and gone when a place is hidden', async () => {
	const url = await sourceOn(ada, MINE);
	const [{ box }] = sql('SELECT box FROM base_map').map((row) => ({ box: JSON.parse(row.box) }));
	const drawing = drawStreets(await thingsOn(new PMTiles(ORIGIN + url), box), box);
	const address = `/desk/api${url}/plain`;
	assert.equal((await visitor.json(address, drawing)).data?.ok === true, false);
	assert.equal((await ada.json('/desk/api/map/nothing/plain', drawing)).status, 404);
	assert.equal((await ada.json(address, { ...drawing, box: [0, 0, 1, 1] })).status, 400);
	assert.doesNotMatch((await visitor.text(MINE)).body, /OpenStreetMap contributors/);
	const before = asked.length;
	assert.deepEqual((await ada.json(address, drawing)).data, { ok: true });
	for (const path of [MINE, `${MINE}/1`, `${MINE}/paper`]) {
		const { body } = await visitor.text(path);
		assert.match(body, /openstreetmap\.org\/copyright[^>]*>Streets © OpenStreetMap contributors/, path);
		assert.match(body, /Test Street 15/, path);
		assert.doesNotMatch(body, /33\.7888|84\.3444/, path);
	}
	assert.equal(asked.length, before, 'looking at the map asks nobody');
	sql(`UPDATE place SET precision = 'hidden' WHERE id = '${PLACES.hall[0]}'`);
	assert.doesNotMatch((await visitor.text(MINE)).body, /OpenStreetMap contributors|Test Street/);
	sql(`UPDATE place SET precision = 'exact' WHERE id = '${PLACES.hall[0]}'`);
	assert.match((await visitor.text(MINE)).body, /OpenStreetMap contributors/);
});

test('map: a service that is down changes nothing, and hiding a place takes the map away', async () => {
	const url = await sourceOn(visitor, MINE);
	down = true;
	const [failed] = (await get(ada, { tour: tourId })).slice(-1);
	down = false;
	assert.match(failed.reason, /could not be reached. Nothing was changed/);
	assert.equal(await sourceOn(visitor, MINE), url);
	sql(`UPDATE place SET precision = 'hidden' WHERE id = '${PLACES.hall[0]}'`);
	assert.equal((await visitor.get(url)).status, 404);
	assert.equal(await sourceOn(visitor, MINE), null);
	assert.match((await ada.text(desk)).body, /hidden or moved after this map was made/);
	sql(`UPDATE place SET precision = 'exact' WHERE id = '${PLACES.hall[0]}'`);
	assert.equal((await visitor.get(url)).status, 200);
});

test('map: the whole collection can have one, and it can be taken away', async () => {
	assert.equal((await get(ada, { collection: HARBOR })).at(-1).ok, true);
	const url = await sourceOn(visitor, '/c/harbor-street-mill/places');
	assert.ok(url);
	assert.equal(await sourceOn(visitor, `/p/${PLACES.church[0]}`), url);
	assert.equal((await visitor.form('/desk/places?/unmap', { collection: HARBOR })).type === 'success', false);
	assert.equal((await visitor.get(url)).status, 200);
	assert.equal((await ada.form('/desk/places?/unmap', { collection: HARBOR })).type, 'success');
	assert.equal((await visitor.get(url)).status, 404);
	assert.equal(await sourceOn(visitor, '/c/harbor-street-mill/places'), null);
});

test('the way: found along the streets, kept, and read by a second steward before visitors get it', async () => {
	const address = `/desk/api/route/${tourId}`;
	const ends = [PLACES.church, PLACES.hall].map((place) => ({ id: place[0], ...point(place) }));
	// What the button does in the steward's browser.
	const box = boxAround(ends);
	const leg = streetLeg(network(waysFrom(await thingsOn(new PMTiles(ORIGIN + (await sourceOn(visitor, MINE))), box), box)), ...ends);
	assert.ok(leg.line.length > 2 && !leg.straight, JSON.stringify(leg));
	assert.equal((await visitor.json(address, { legs: [leg] })).status === 200, false);
	assert.equal((await ada.json(address, { legs: [] })).status, 400);
	const bend = { ...leg, via: [[-84.3445, 33.7889]] };
	assert.match(JSON.stringify((await ada.json(address, { legs: [bend] })).data), /would point at it/);
	assert.deepEqual((await ada.json(address, { legs: [leg] })).data, { ok: true, movedToReview: true });
	assert.equal((await visitor.text(`${MINE}/walk`)).status, 404, 'waiting for a second reader');
	assert.equal((await bo.approve(desk)).type, 'success');
	const page = (await visitor.text(`${MINE}/walk/__data.json`)).body;
	const [lng, lat] = leg.line[1];
	assert.ok(page.includes(String(lng)) && page.includes(String(lat)), 'the way is on the page');
	assert.doesNotMatch(page, /33\.788|84\.344/);
});

test('old maps: laid by a steward, seen by those who may see the item, and gone with it', async () => {
	const address = `/desk/api/old-map/${HARBOR}`;
	const corners = [[-84.382, 33.758], [-84.374, 33.758], [-84.374, 33.753], [-84.382, 33.753]];
	const [{ title }] = sql("SELECT title FROM item WHERE accession = 'HS-0002'");
	assert.notEqual((await visitor.get(`${address}?q=`)).status, 200);
	assert.notEqual((await visitor.json(address, { tour: tourId, item: 'HS-0002', corners })).status, 200);
	const picture = await (await ada.get(`${address}?item=HS-0002`)).json();
	assert.ok(picture.id);
	const found = await (await ada.get(`${address}?q=HS-0002`)).json();
	assert.ok(JSON.stringify(found).includes('HS-0002'));
	assert.equal((await ada.json(address, { tour: tourId, item: 'HS-0002', corners: [corners[0], corners[2], corners[1], corners[3]] })).status, 400);
	const made = await ada.json(address, { tour: tourId, item: 'HS-0002', corners, opacity: 0.7 });
	assert.equal(made.data.ok, true, JSON.stringify(made.data));
	assert.equal((await bo.approve(desk)).type, 'success');
	const src = `/file/${picture.id}/picture?size=web`;
	const laid = async (person) => (await person.text(`${MINE}/walk/__data.json`)).body.includes(src);
	assert.equal(await laid(visitor), true);
	assert.equal((await visitor.get(src)).status, 200);
	try {
		sql("UPDATE item SET file_access = 'stewards' WHERE accession = 'HS-0002'");
		assert.deepEqual([await laid(visitor), await laid(ada)], [false, true]);
		sql("UPDATE item SET file_access = 'public', status = 'withdrawn' WHERE accession = 'HS-0002'");
		assert.deepEqual([await laid(visitor), await laid(ada)], [false, false]);
		assert.ok(!(await visitor.text(`${MINE}/walk/__data.json`)).body.includes(title), 'not even its name');
	} finally {
		sql("UPDATE item SET file_access = 'public', status = 'published' WHERE accession = 'HS-0002'");
	}
	assert.equal((await ada.json(address, { tour: tourId, remove: made.data.id })).status, 200);
	assert.equal(await laid(visitor), false);
	assert.equal((await visitor.text('/i/HS-0002')).status, 200, 'the item stays');
});

test('map: the letters and the licences come from this site', async () => {
	assert.equal((await fetch(`${ORIGIN}/glyphs/regular/0-255.pbf`)).status, 200);
	for (const name of ['maplibre', 'pmtiles', 'noto-sans']) assert.equal((await fetch(`${ORIGIN}/licenses/${name}.txt`)).status, 200, name);
});
