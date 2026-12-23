// A walk with voices, pictures, directions and sources: what a visitor gets, what
// a steward may save, and what is never in either.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, member, sql } from '../support/helpers.mjs';

const visitor = anonymous();
const WALK = '/c/harbor-street-mill/tours/canal-row-walk';
const MINE = '/c/harbor-street-mill/tours/downtown-test-walk';
const YES = { harm: 'on', accuracy: 'on' };
const PLACES = { gate: 'testtourplacegate00001', market: 'testtourplacemarket001', hidden: 'testtourplacehidden001' };
let ada;
let bo;
let desk;

// Stands in for OpenStreetMap. The archive under test is started with this address.
const asked = [];
let reply = () => [200, readFileSync(new URL('../fixtures/streets/downtown-atlanta.json', import.meta.url), 'utf8')];
const maps = createServer((request, response) => {
	let body = '';
	request.on('data', (chunk) => (body += chunk));
	request.on('end', () => {
		asked.push({ body: new URLSearchParams(body).get('data'), agent: request.headers['user-agent'] });
		const [status, text] = reply();
		response.writeHead(status, { 'content-type': 'application/json' }).end(text);
	});
});
before(() => new Promise((resolve) => maps.listen(Number(new URL(ORIGIN).port) + 1000, '127.0.0.1', resolve)));
after(() => maps.close());

const stop = (place, more = {}) => ({ place_id: PLACES[place], title: '', body: '', accession: '', at: null, ...more });
const save = (person, stops, more = {}) => person.form(`${desk}?/save`, { title: 'Downtown test walk', slug: 'downtown-test-walk', access: 'public', stops: JSON.stringify(stops), ...more });
const version = async (person) => (await person.text(desk)).body.match(/name="seen" value="(\d+)"/)?.[1];

test('tours: the walk is one page with the voice, the way and the sources', async () => {
	const { status, body } = await visitor.text(`${WALK}/walk`);
	assert.equal(status, 200);
	for (const words of ['Start at stop 1', 'See the whole tour from where you are', 'It stays on your phone', 'one page at a time']) assert.ok(body.includes(words), words);
	const data = (await visitor.text(`${WALK}/walk/__data.json`)).body;
	for (const words of ['Follow the river path northeast', 'The walls of the picker house', 'The town fed itself', 'HS-0002']) assert.ok(data.includes(words), words);
});

test('tours: no private stretch, hidden point or inner id is in any version of the walk', async () => {
	for (const path of [WALK, `${WALK}/walk`, `${WALK}/walk/__data.json`, `${WALK}/paper`, `${WALK}/paper/__data.json`, ...[1, 2, 3, 4, 5].map((n) => `${WALK}/${n}`)]) {
		const { status, body } = await visitor.text(path);
		assert.equal(status, 200, path);
		assert.doesNotMatch(body, /Pruitt|took names for the company|0\.0049|0\.0033|0\.0023|SENTINEL|voice_item_id|demotour0+1-|demostop/, path);
	}
});

test('tours: the numbered pages carry the new parts without JavaScript', async () => {
	const { body } = await visitor.text(`${WALK}/3`);
	assert.match(body, /<audio[^>]+#t=26,38/);
	for (const words of ['There is nothing left to see', 'Go on northeast to Bethel Church', 'the church kitchen was too small', 'href="/i/HS-0007"']) assert.ok(body.includes(words), words);
	assert.equal((await visitor.text(`${WALK}/6`)).status, 404);
	const paper = (await visitor.text(`${WALK}/paper`)).body;
	assert.ok(paper.includes('To stop 2:') && paper.includes('QR code for'));
});

test('tours: a voice that is withdrawn leaves the stop with its text', async () => {
	await sql("UPDATE item SET status = 'withdrawn' WHERE accession = 'HS-0011'");
	try {
		const { body } = await visitor.text(`${WALK}/3`);
		assert.doesNotMatch(body, /<audio|too small for forty|HS-0011"/);
		assert.match(body, /so the cooking moved here/);
	} finally {
		await sql("UPDATE item SET status = 'published' WHERE accession = 'HS-0011'");
	}
	assert.match((await visitor.text(`${WALK}/3`)).body, /<audio/);
});

test('tours: people, places and a tour of downtown', async () => {
	const role = { roles: [{ collectionId: HARBOR, role: 'steward' }] };
	ada = await member('Ada Walker', role);
	bo = await member('Bo Walker', role);
	const row = (key, name, lat, lng, precision) => `('${PLACES[key]}', '${HARBOR}', '${name}', '', ${lat}, ${lng}, '${precision}', 'public', 'published', 1, 1)`;
	await sql(`INSERT INTO place (id, collection_id, name, summary, lat, lng, precision, access, status, created_at, updated_at) VALUES
		${row('gate', 'Test gate', 33.7541, -84.3916, 'exact')}, ${row('market', 'Test market', 33.7535, -84.38, 'exact')}, ${row('hidden', 'Test burial ground', 33.7888, -84.3444, 'hidden')}`);
	const made = await ada.form('/desk/places?/tour', { collection: HARBOR, title: 'Downtown test walk' });
	assert.equal(made.type, 'redirect', JSON.stringify(made.result));
	desk = `/desk/places/tours/${made.result.location.split('/').pop()}`;
});

test('tours: a stop with only a place is enough, and every part can be saved', async () => {
	assert.equal((await save(ada, [stop('gate')])).type, 'success');
	const full = stop('gate', {
		body: 'Words at the gate.',
		landmark: 'A tall iron gate',
		onward: 'Turn left at the corner.',
		sources: 'HS-0004\nCity directory, 1908',
		arrive_m: 80,
		voice: { accession: 'HS-0011', start: 24, end: '0:36' },
		pictures: [
			{ role: 'then', accession: 'HS-0002', caption: 'The older one' },
			{ role: 'now', accession: 'HS-0003', zoom: 1.2, shift_x: 0.05, shift_y: -9 },
			{ role: 'around', accession: 'HS-0005', view: { h: 240, v: 58, facing: 20 } }
		]
	});
	const saved = await save(ada, [full, stop('hidden', { title: 'The burial ground' }), stop('market')], { travel: 'drive', credits: 'Made for a test.' });
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	const { body } = await ada.text(`${MINE}/walk/__data.json`);
	for (const words of ['A tall iron gate', 'Turn left at the corner', 'The older one', '1.2', 'Made for a test.', 'City directory, 1908', 'drive']) assert.ok(body.includes(words), words);
	assert.doesNotMatch(body, /33\.7888|84\.3444/);
	const editor = (await ada.text(desk)).body;
	for (const words of ['id="stop-3"', 'Choose by the words', 'Line up then and now', 'Draw the streets']) assert.ok(editor.includes(words), words);
	const card = (await ada.text(`${desk}/card`)).body;
	assert.ok(card.includes('Field card') && card.includes('opens stop 3 for editing'));
	assert.ok(!card.includes('33.7888'), 'paper gets lost, so a hidden place is not written on it');
	assert.equal((await visitor.text(`${desk}/card`)).status === 200, false);
	assert.equal((await visitor.text(`${MINE}/walk`)).status, 404, 'a draft');
});

test('tours: what cannot be right is refused in plain words', async () => {
	const refused = async (stops, words) => {
		const { type, result } = await save(ada, stops);
		assert.equal(type, 'failure');
		assert.match(JSON.stringify(result), words);
	};
	await refused([stop('gate', { voice: { accession: 'HS-0004' } })], /HS-0004 has no sound to play/);
	await refused([stop('gate', { voice: { accession: 'HS-0011', start: 50, end: 20 } })], /has to end after it starts/);
	await refused([stop('gate', { voice: { accession: 'HS-0011', start: 'soon' } })], /minutes and seconds/);
	await refused([stop('gate', { pictures: [{ role: 'then', accession: 'HS-9999' }] })], /There is no item HS-9999/);
	await refused([stop('gate', { pictures: ['HS-0002', 'HS-0003'].map((accession) => ({ role: 'then', accession })) })], /one picture of each kind/);
	await refused([{ title: 'No place' }], /needs a place/);
	assert.ok((await ada.text(`${MINE}/walk/__data.json`)).body.includes('A tall iron gate'), 'the last good version is still there');
});

test('tours: a changed picture after a page was opened has to be read again', async () => {
	assert.equal((await ada.form(`${desk}?/submit`, YES)).type, 'success');
	const opened = await version(bo);
	assert.ok(opened);
	await sql(`UPDATE tour_picture SET caption = 'Changed' WHERE stop_id IN (SELECT id FROM tour_stop WHERE tour_id = '${desk.split('/').pop()}')`);
	assert.equal((await bo.form(`${desk}?/approve`, { seen: opened })).type, 'failure');
	const approved = await bo.form(`${desk}?/approve`, { seen: await version(bo) });
	assert.equal(approved.type, 'success', JSON.stringify(approved.result));
	assert.equal((await visitor.text(`${MINE}/walk`)).status, 200);
});

test('streets: one question from the server, about the public places only', async () => {
	assert.doesNotMatch((await visitor.text(MINE)).body, /OpenStreetMap contributors/);
	assert.equal((await visitor.form(`${desk}?/streets`, {})).type === 'success', false);
	assert.equal(asked.length, 0);
	const drew = await ada.form(`${desk}?/streets`, {});
	assert.equal(drew.type, 'success', JSON.stringify(drew.result));
	assert.equal(asked.length, 1);
	assert.equal(asked[0].agent, 'Storywell');
	assert.doesNotMatch(asked[0].body, /33\.788|84\.344|Test|burial/);
	for (const path of [MINE, `${MINE}/1`, `${MINE}/paper`]) {
		const { body } = await visitor.text(path);
		assert.match(body, /openstreetmap\.org\/copyright[^>]*>Streets © OpenStreetMap contributors/, path);
		assert.match(body, /Peachtree/, path);
	}
	assert.equal(asked.length, 1, 'looking at the map asks nobody');
});

test('streets: a service that is down changes nothing, and hiding a place takes the streets away', async () => {
	reply = () => [504, 'busy'];
	const { type, result } = await ada.form(`${desk}?/streets`, {});
	assert.equal(type, 'failure');
	assert.match(JSON.stringify(result), /busy or not answering. Nothing was changed/);
	assert.match((await visitor.text(MINE)).body, /OpenStreetMap contributors/);
	await sql(`UPDATE place SET precision = 'hidden' WHERE id = '${PLACES.market}'`);
	assert.doesNotMatch((await visitor.text(MINE)).body, /OpenStreetMap contributors|Peachtree/);
	await sql(`UPDATE place SET precision = 'exact' WHERE id = '${PLACES.market}'`);
	assert.match((await visitor.text(MINE)).body, /OpenStreetMap contributors/);
	assert.equal((await ada.form(`${desk}?/unstreets`, {})).type, 'success');
	assert.doesNotMatch((await visitor.text(MINE)).body, /OpenStreetMap contributors/);
});

test('places: the link to a tour opens the stop the reader will find there', async () => {
	await sql(`UPDATE place SET access = 'stewards' WHERE id = '${PLACES.gate}'`);
	const link = (await visitor.text(`/p/${PLACES.market}`)).body.match(/tours\/downtown-test-walk#stop-(\d+)/)?.[1];
	assert.equal(link, '2');
	const page = (await visitor.text(`${MINE}/${link}`)).body;
	assert.match(page, /<h1[^>]*>Test market/);
	assert.match((await ada.text(`/p/${PLACES.market}`)).body, /tours\/downtown-test-walk#stop-3/);
	await sql(`UPDATE place SET access = 'public' WHERE id = '${PLACES.gate}'`);
});

test('tours: the look-around program comes from this site, with its licence', async () => {
	assert.equal((await fetch(`${ORIGIN}/vendor/pannellum/pannellum.js`)).status, 200);
	assert.match(await (await fetch(`${ORIGIN}/vendor/pannellum/COPYING`)).text(), /Permission is hereby granted/);
});
