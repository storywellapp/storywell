// A walk with voices, pictures, directions and sources: what a visitor gets, what
// a steward may save, and what is never in either.

import assert from 'node:assert/strict';
import { test } from 'node:test';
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

test('tours: for somebody who listens to the page, each stop has a name of its own, and so does each recording', async () => {
	const { body } = await visitor.text(WALK);
	const names = [...body.matchAll(/<section class="stop[^>]*aria-label="(Stop \d+, [^"]+)"/g)].map(([, name]) => name);
	assert.ok(names.length > 2 && new Set(names).size === names.length, names.join(' | '));
	const heads = [...body.matchAll(/<h([1-6])[ >]/g)].map(([, level]) => Number(level));
	assert.equal(heads.filter((level) => level === 1).length, 1);
	assert.ok(heads.every((level, i) => !i || level - heads[i - 1] < 2), `no level is left out: ${heads.join('')}`);
});

test('tours: no private stretch, hidden point or inner id is in any version of the walk', async () => {
	for (const path of [WALK, `${WALK}/walk`, `${WALK}/walk/__data.json`, `${WALK}/paper`, `${WALK}/paper/__data.json`, ...[1, 2, 3, 4, 5].map((n) => `${WALK}/${n}`)]) {
		const { status, body } = await visitor.text(path);
		assert.equal(status, 200, path);
		assert.doesNotMatch(body, /Pruitt|took names for the company|0\.0049|0\.0033|0\.0023|SENTINEL|voice_item_id|demotour0+1-|demostop/, path);
	}
});

test('tours: a walk that was started opens again without a signal, for a day, and only when it is open to everyone', async () => {
	// The page keeps a copy of itself unless the archive marks the answer as not to be stored.
	const stored = (response) => !/no-store/.test(response.headers.get('cache-control') ?? '');
	assert.ok(stored(await visitor.get(`${WALK}/walk`)));
	assert.ok(!stored(await (await member('Wanda Walker', { roles: [{ collectionId: HARBOR, role: 'steward' }] })).get(`${WALK}/walk`)));

	// The worker the archive sends, with a phone made of plain objects around it.
	const sent = await visitor.get('/walk-worker.js');
	assert.match(sent.headers.get('content-type'), /javascript/);
	const code = await sent.text();
	assert.ok(!/^\s*(import|export) /m.test(code));
	const page = `${ORIGIN}${WALK}/walk`;
	const boxes = new Map([[`storywell walk ${WALK}/walk`, new Map([[`${WALK}/walk`, 'the walk'], ['/file/one/thumb', 'a picture'], ['/kept-at', String(Date.now())]])]]);
	const pathOf = (asked, bare) => { const { pathname, search } = new URL(asked.url ?? asked, ORIGIN); return bare ? pathname : pathname + search; };
	const box = (held) => ({ match: async (asked, { ignoreSearch } = {}) => (held.has(pathOf(asked, ignoreSearch)) ? new Response(held.get(pathOf(asked, ignoreSearch))) : undefined) });
	let signal = () => Promise.reject(new TypeError('no signal'));
	const heard = {};
	const self = { registration: { scope: page }, location: new URL(ORIGIN), addEventListener: (name, does) => (heard[name] = does), skipWaiting() {} };
	const phone = { has: async (name) => boxes.has(name), open: async (name) => box(boxes.get(name)), delete: async (name) => boxes.delete(name) };
	new Function('self', 'caches', 'fetch', code)(self, phone, (request) => signal(request));
	const ask = async (path, mode = 'cors') => {
		let answer = null;
		heard.fetch({ request: { url: `${ORIGIN}${path}`, method: 'GET', mode }, respondWith: (promise) => (answer = promise) });
		return (await answer).text();
	};
	assert.equal(await ask(`${WALK}/walk?lang=es`, 'navigate'), 'the walk');
	assert.equal(await ask('/file/one/thumb'), 'a picture');
	await assert.rejects(ask('/file/never-kept/thumb'));
	// With a signal the archive itself answers, always.
	signal = async () => new Response('from the archive');
	assert.equal(await ask(`${WALK}/walk`, 'navigate'), 'from the archive');
	// A day later it is gone, and so it is when the tour was taken down.
	signal = () => Promise.reject(new TypeError('no signal'));
	const [held] = boxes.values();
	held.set('/kept-at', String(Date.now() - 25 * 60 * 60 * 1000));
	await assert.rejects(ask(`${WALK}/walk`, 'navigate'));
	assert.equal(boxes.size, 0);
	boxes.set(`storywell walk ${WALK}/walk`, held.set('/kept-at', String(Date.now())));
	signal = async () => new Response('gone', { status: 404 });
	assert.equal(await ask(`${WALK}/walk`, 'navigate'), 'gone');
	assert.equal(boxes.size, 0);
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
	for (const words of ['id="stop-3"', 'Choose by the words', 'Line up then and now']) assert.ok(editor.includes(words), words);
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
