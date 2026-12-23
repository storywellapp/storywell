// Showing public material on other websites. The promises: only websites the
// stewards chose, only what any visitor can see, whoever is signed in, and gone
// at once when it is taken down.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anonymous, ORIGIN } from '../support/client.mjs';
import { HARBOR, sql, steward } from '../support/helpers.mjs';

const SITE = 'https://www.alderfallsmuseum.example';
const STORY = '/c/harbor-street-mill/stories/the-second-kitchen';
const TOUR = '/c/harbor-street-mill/tours/canal-row-walk';
const SECRETS = /SENTINEL|appears only for|is not published yet|must not reach search|never forgave the Pruitts|12\.3456|45\.6789|0\.0049|0\.0023/;

const visitor = anonymous();
const lena = await steward('Lena Steward');

/** Reading the database blocks this process long enough for the server to close a waiting connection. This lets the client notice. */
const read = async (command) => {
	const rows = sql(command);
	await new Promise((resolve) => setTimeout(resolve, 50));
	return rows;
};

const showPath = (path, extra = '') => `/embed/v1/show?path=${encodeURIComponent(path)}${extra}`;
const from = (origin, headers = {}) => ({ origin, ...headers });
const allow = (person, fields) => person.form('/desk/settings?/showElsewhere', { collection: HARBOR, ...fields });
/** What a browser would have to go on, without the parts that change every time. */
const answer = async (response) => {
	const headers = Object.fromEntries([...response.headers].filter(([name]) => !['date', 'cf-ray', 'connection', 'keep-alive'].includes(name)));
	return { status: response.status, body: await response.text(), headers };
};

let missing;

test('embed: until a steward chooses, no other website may show anything', async () => {
	missing = await answer(await visitor.get(showPath('/c/harbor-street-mill/stories/there-is-no-such-story'), from(SITE)));
	assert.equal(missing.status, 404);
	assert.deepEqual(await answer(await visitor.get(showPath(STORY), from(SITE))), missing, 'refused looks exactly like missing');
	const page = await visitor.text(STORY);
	assert.equal(page.status, 200);
	assert.doesNotMatch(page.body, /json\+oembed/);
});

test('embed: a steward lists the websites, and the history says so', async () => {
	assert.equal((await allow(visitor, { show_on: 'any' })).type, 'redirect');
	const bad = await allow(lena, { show_on: 'these', sites: 'our website' });
	assert.equal(bad.type, 'failure');
	assert.match(bad.value.problem, /not a website address/);
	assert.equal((await allow(lena, { show_on: 'these', sites: '' })).type, 'failure');

	const saved = await allow(lena, { show_on: 'these', sites: 'https://alderfallsmuseum.example/visit\n' });
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	assert.equal((await read(`SELECT embed_sites FROM collection WHERE id = '${HARBOR}'`))[0].embed_sites, '["alderfallsmuseum.example"]');
	const [event] = await read("SELECT actor_name, detail FROM event WHERE action = 'collection.other_websites_changed' ORDER BY seq DESC LIMIT 1");
	assert.equal(event.actor_name, 'Lena Steward');
	assert.deepEqual(JSON.parse(event.detail), { before: [], after: ['alderfallsmuseum.example'] });

	const settings = await lena.text('/desk/settings');
	assert.match(settings.body, /alderfallsmuseum\.example/);
});

test('embed: a listed website gets the story, and others get what missing looks like', async () => {
	const response = await visitor.get(showPath(STORY), from(SITE));
	assert.equal(response.status, 200);
	assert.equal(response.headers.get('access-control-allow-origin'), SITE);
	assert.match(response.headers.get('vary'), /Origin/);
	assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
	assert.equal(response.headers.get('access-control-allow-credentials'), null);
	assert.equal(response.headers.get('set-cookie'), null);
	assert.equal(response.headers.get('cache-control'), 'private, no-cache');
	const shown = await response.json();
	assert.equal(shown.title, 'The second kitchen');
	assert.match(shown.html, /spinning room walked out/);
	assert.match(shown.html, /i\/HS-0011\?t=27"/);
	assert.doesNotMatch(shown.html, /<!--| (src|href)="\/(?!\/)| style="/, 'every address is a full one, and styles are carried apart');
	for (const tag of shown.html.match(/<img[^>]*>/g) ?? []) assert.match(tag, /src="[^"]+\/embed\/v1\/file\/[^"]+".*crossorigin="anonymous"/);

	for (const origin of ['https://evil.example', 'https://visit.alderfallsmuseum.example', 'https://alderfallsmuseum.example.evil.example', 'null', 'http://localhost:3000']) {
		assert.deepEqual(await answer(await visitor.get(showPath(STORY), from(origin))), missing, origin);
	}
	assert.deepEqual(await answer(await visitor.get(showPath(STORY))), missing, 'no origin');
	assert.equal((await visitor.get(showPath(STORY), { 'sec-fetch-site': 'same-origin' })).status, 200, 'the archive itself');
});

test('embed: every kind of public page can be shown, and nothing private is in any of them', async () => {
	const [{ id: place }] = await read("SELECT id FROM place WHERE name = 'Harbor Street Mill'");
	for (const path of [STORY, TOUR, '/i/HS-0011', '/i/HS-0011?t=27', '/i/HS-0004', `/p/${place}`, '/c/harbor-street-mill/places']) {
		for (const extra of ['', '&format=json']) {
			const response = await visitor.get(showPath(path, extra), from(SITE));
			assert.equal(response.status, 200, path);
			assert.doesNotMatch(await response.text(), SECRETS, path);
		}
	}
	for (const path of ['', '/', '/desk', '/c/harbor-street-mill', '/account', '//evil.example/i/HS-0011', 'https://evil.example/i/HS-0011', '/i/%E0%A4%A', '/i/HS-9999', '/i/HS-0011/text', '/c/none/places']) {
		assert.deepEqual(await answer(await visitor.get(showPath(path), from(SITE))), missing, path);
	}
});

test('embed: being signed in changes nothing, so a steward’s view cannot leak', async () => {
	assert.equal((await lena.get('/i/HS-0090')).status, 200, 'the steward can see it in the archive');
	for (const path of ['/i/HS-0090', '/i/HS-0091', '/i/HS-0093']) {
		assert.deepEqual(await answer(await lena.get(showPath(path), from(SITE))), missing, path);
		const framed = await lena.text(`/embed/frame?path=${encodeURIComponent(path)}`);
		assert.equal(framed.status, 404);
		assert.doesNotMatch(framed.body, SECRETS);
	}
	for (const path of [STORY, TOUR, '/i/HS-0011', '/c/harbor-street-mill/places']) {
		const [seen, plain] = await Promise.all([lena, visitor].map(async (who) => (await who.get(showPath(path), from(SITE))).text()));
		assert.equal(seen, plain, path);
	}
	// The steward's own browser on the museum's website, asking for a file only stewards may open.
	const hidden = (await read("SELECT file.id FROM file JOIN item ON item.id = file.item_id WHERE item.accession = 'HS-0090' LIMIT 1"))[0].id;
	assert.equal((await lena.get(`/file/${hidden}/x`)).status, 200);
	assert.deepEqual(await answer(await lena.get(`/embed/v1/file/${hidden}/x`, from(SITE))), missing);
});

test('embed: a draft story stays home, even with its address', async () => {
	await read(`UPDATE story SET status = 'draft' WHERE slug = 'the-second-kitchen'`);
	try {
		assert.equal((await lena.get(STORY)).status, 200);
		assert.deepEqual(await answer(await lena.get(showPath(STORY), from(SITE))), missing);
		await read(`UPDATE story SET status = 'published', access = 'circle' WHERE slug = 'the-second-kitchen'`);
		assert.deepEqual(await answer(await lena.get(showPath(STORY), from(SITE))), missing);
	} finally {
		await read(`UPDATE story SET status = 'published', access = 'public' WHERE slug = 'the-second-kitchen'`);
	}
});

test('embed: a tour is its stops, the way between them and a link to the whole of it', async () => {
	const shown = await (await visitor.get(showPath(TOUR), from(SITE))).json();
	assert.equal(shown.url, ORIGIN + TOUR);
	const stops = [...shown.html.matchAll(/<section class="sw-room" id="stop-(\d+)"/g)].map(([, n]) => Number(n));
	const page = await visitor.text(TOUR);
	const own = [...page.body.matchAll(/id="stop-(\d+)"/g)].map(([, n]) => Number(n));
	assert.ok(stops.length > 1);
	assert.deepEqual(stops, own, 'the same stops as a visitor meets in the archive');
	for (const n of stops) assert.match(shown.html, new RegExp(`<a href="#stop-${n}"`), 'each one is in the list');
	assert.ok(shown.html.includes(`href="${ORIGIN}${TOUR}"><span>Open the full tour</span>`));
	assert.match(shown.html, /class="sw-player"/, 'something to hear');
	assert.match(shown.html, /class="sw-map sw-way-map"/);
	assert.match(shown.html, /This tour is kept by/);
	assert.doesNotMatch(shown.html, /<!--| (src|href)="\/(?!\/)| style="/);

	const data = await (await visitor.get(showPath(TOUR, '&format=json'), from(SITE))).json();
	assert.equal(data.tour.stops.length, stops.length);
	assert.equal(data.tour.streets, undefined);
	// A place that is kept off the map has no point here, and an approximate one has only its rounded one.
	const places = await read("SELECT place.name, place.precision, place.lat, place.lng FROM tour JOIN tour_stop ON tour_stop.tour_id = tour.id JOIN place ON place.id = tour_stop.place_id WHERE tour.slug = 'canal-row-walk' AND place.precision != 'exact'");
	assert.ok(places.length > 0);
	const all = JSON.stringify(data) + shown.html;
	for (const { lat, lng } of places) for (const exact of [lat, lng]) if (exact !== null && String(exact).split('.')[1]?.length > 2) assert.ok(!all.includes(String(exact)), 'no exact point of a place that is not shown exactly');
	assert.match((await visitor.text(TOUR)).body, /json\+oembed/);
	assert.equal((await visitor.get(`/embed/oembed?url=${encodeURIComponent(ORIGIN + TOUR)}`)).status, 200);
	const framed = await visitor.text(`/embed/frame?path=${encodeURIComponent(TOUR)}`);
	assert.equal(framed.status, 200);
	assert.doesNotMatch(framed.body, SECRETS);
	assert.deepEqual(await answer(await visitor.get(showPath(TOUR), from('https://evil.example'))), missing);
});

test('embed: a tour that is a draft, for a circle, or in a collection without places stays home', async () => {
	const back = async () => {
		await read("UPDATE tour SET status = 'published', access = 'public' WHERE slug = 'canal-row-walk'");
	};
	try {
		for (const change of ["status = 'draft'", "status = 'review'", "status = 'published', access = 'stewards'"]) {
			await read(`UPDATE tour SET ${change} WHERE slug = 'canal-row-walk'`);
			assert.equal((await lena.get(TOUR)).status, 200, change);
			assert.deepEqual(await answer(await lena.get(showPath(TOUR), from(SITE))), missing, change);
			assert.equal((await lena.get(`/embed/frame?path=${encodeURIComponent(TOUR)}`)).status, 404, change);
			assert.doesNotMatch((await lena.text(TOUR)).body, /json\+oembed/, change);
			await back();
		}
		const [{ features }] = await read(`SELECT features FROM collection WHERE id = '${HARBOR}'`);
		await read(`UPDATE collection SET features = json_set(COALESCE(NULLIF(features, ''), '{}'), '$.places', json('false')) WHERE id = '${HARBOR}'`);
		try {
			assert.deepEqual(await answer(await visitor.get(showPath(TOUR), from(SITE))), missing);
		} finally {
			await read(`UPDATE collection SET features = '${features.replaceAll("'", "''")}' WHERE id = '${HARBOR}'`);
		}
	} finally {
		await back();
	}
	assert.equal((await visitor.get(showPath(TOUR), from(SITE))).status, 200);
});

test('embed: a stop loses its recording or its place elsewhere as soon as it does here', async () => {
	const before = await (await visitor.get(showPath(TOUR), from(SITE))).json();
	const [voice] = await read("SELECT item.id, item.accession FROM tour_stop JOIN tour ON tour.id = tour_stop.tour_id JOIN item ON item.id = COALESCE(tour_stop.voice_item_id, tour_stop.item_id) WHERE tour.slug = 'canal-row-walk' AND item.status = 'published' AND item.record_access = 'public' ORDER BY tour_stop.voice_item_id IS NULL, tour_stop.sort LIMIT 1");
	assert.ok(before.html.includes(voice.accession));
	await read(`UPDATE item SET status = 'withdrawn', withdrawn_at = 1 WHERE id = '${voice.id}'`);
	try {
		assert.ok(!(await (await visitor.get(showPath(TOUR), from(SITE))).text()).includes(voice.accession));
	} finally {
		await read(`UPDATE item SET status = 'published', withdrawn_at = NULL WHERE id = '${voice.id}'`);
	}
	const [place] = await read("SELECT place.id, place.name FROM tour_stop JOIN tour ON tour.id = tour_stop.tour_id JOIN place ON place.id = tour_stop.place_id WHERE tour.slug = 'canal-row-walk' ORDER BY tour_stop.sort LIMIT 1");
	await read(`UPDATE place SET status = 'draft' WHERE id = '${place.id}'`);
	try {
		const after = await (await visitor.get(showPath(TOUR), from(SITE))).json();
		assert.ok(!after.html.includes(place.id));
		assert.equal(after.html.match(/class="sw-stop-n"/g).length, before.html.match(/class="sw-stop-n"/g).length - 1);
	} finally {
		await read(`UPDATE place SET status = 'published' WHERE id = '${place.id}'`);
	}
});

test('embed: pictures and sound go only to listed websites, a part at a time if asked', async () => {
	// Other files in this suite change what is public, so take something that is.
	const [open] = await read(`SELECT item.id, item.thumb_file_id AS picture, file.id AS pdf FROM item JOIN file ON file.item_id = item.id JOIN blob ON blob.sha256 = file.sha256
		WHERE item.collection_id = '${HARBOR}' AND item.status = 'published' AND item.record_access = 'public' AND item.file_access = 'public'
			AND COALESCE(item.sealed_until, 0) = 0 AND item.thumb_file_id IS NOT NULL AND blob.mime = 'application/pdf' ORDER BY item.accession LIMIT 1`);
	const url = `/embed/v1/file/${open.picture}?size=web`;
	const got = await visitor.get(url, from(SITE));
	assert.equal(got.status, 200);
	assert.match(got.headers.get('content-type'), /^image\//);
	assert.equal(got.headers.get('access-control-allow-origin'), SITE);
	assert.equal(got.headers.get('cross-origin-resource-policy'), 'cross-origin');
	assert.equal(got.headers.get('cache-control'), 'private, no-cache');
	assert.equal((await visitor.get(url, from(SITE, { 'if-none-match': got.headers.get('etag') }))).status, 304);
	assert.deepEqual(await answer(await visitor.get(url, from('https://evil.example'))), missing);
	assert.deepEqual(await answer(await visitor.get(url)), missing, 'a plain hotlink says nothing about where it is, so it gets nothing');
	assert.deepEqual(await answer(await visitor.get('/embed/v1/file/nosuchfile', from(SITE))), missing);

	const sound = await visitor.get('/embed/v1/file/demofileinterview001', from(SITE, { range: 'bytes=0-99' }));
	assert.equal(sound.status, 206);
	assert.equal((await sound.arrayBuffer()).byteLength, 100);
	const [copy] = await read("SELECT blob.size FROM access_copy JOIN blob ON blob.sha256 = access_copy.sha256 WHERE file_id = 'demofileinterview001'");
	assert.equal(sound.headers.get('content-range'), `bytes 0-99/${copy.size}`, 'the copy with the private parts taken out, never the original');

	const captions = await visitor.get('/embed/v1/file/demofileinterview001/captions.vtt', from(SITE));
	assert.equal(captions.status, 200);
	const words = await captions.text();
	assert.match(words, /^WEBVTT/);
	assert.doesNotMatch(words, SECRETS);

	assert.equal((await visitor.get(`/file/${open.pdf}/x`)).status, 200);
	assert.deepEqual(await answer(await visitor.get(`/embed/v1/file/${open.pdf}`, from(SITE))), missing, 'documents are read in the archive');
});

test('embed: a browser that asks first is answered', async () => {
	const ask = (path, origin) => fetch(ORIGIN + path, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-headers': 'range' } });
	for (const path of [showPath(STORY), '/embed/v1/file/demofileinterview001']) {
		const yes = await ask(path, SITE);
		assert.equal(yes.status, 204);
		assert.equal(yes.headers.get('access-control-allow-origin'), SITE);
		assert.match(yes.headers.get('access-control-allow-headers'), /Range/);
		assert.equal((await ask(path, 'https://evil.example')).status, 404);
	}
	// Asking first must not tell a hidden item from one that was never there, even from the archive's own address.
	const [{ accession }] = await read("SELECT accession FROM item WHERE status = 'draft' ORDER BY accession LIMIT 1");
	const [closed] = await read("SELECT file.id FROM file JOIN item ON item.id = file.item_id WHERE item.file_access = 'stewards' LIMIT 1");
	for (const origin of [SITE, ORIGIN]) {
		assert.equal((await ask(showPath(`/i/${accession}`), origin)).status, 404);
		assert.equal((await ask(showPath('/i/HS-9999'), origin)).status, 404);
		assert.equal((await ask(`/embed/v1/file/${closed.id}`, origin)).status, 404);
	}
});

test('embed: a withdrawn item is gone from other websites at the next look', async () => {
	const picture = (await read("SELECT thumb_file_id AS id FROM item WHERE accession = 'HS-0004'"))[0].id;
	const [{ accession, title }] = await read("SELECT accession, title FROM item JOIN story_block ON story_block.item_id = item.id WHERE story_block.kind = 'item' ORDER BY story_block.sort LIMIT 1");
	const story = await visitor.get(showPath(STORY), from(SITE));
	const kept = story.headers.get('etag');
	assert.ok((await story.text()).includes(title));
	assert.equal((await visitor.get(showPath(STORY), from(SITE, { 'if-none-match': kept }))).status, 304);
	const file = await visitor.get(`/embed/v1/file/${picture}`, from(SITE));
	await read(`UPDATE item SET status = 'withdrawn', withdrawn_at = 1 WHERE accession IN ('${accession}', 'HS-0004')`);
	try {
		const after = await visitor.get(showPath(STORY), from(SITE, { 'if-none-match': kept }));
		assert.equal(after.status, 200, 'the copy the browser kept is no longer good');
		assert.ok(!(await after.text()).includes(title));
		assert.deepEqual(await answer(await visitor.get(showPath('/i/HS-0004'), from(SITE))), missing);
		assert.deepEqual(await answer(await visitor.get(`/embed/v1/file/${picture}`, from(SITE, { 'if-none-match': file.headers.get('etag') }))), missing);
	} finally {
		await read(`UPDATE item SET status = 'published', withdrawn_at = NULL WHERE accession IN ('${accession}', 'HS-0004')`);
	}
});

test('embed: the framed version is held to the same websites', async () => {
	const framed = await visitor.text(`/embed/frame?path=${encodeURIComponent('/i/HS-0011')}`);
	assert.equal(framed.status, 200);
	const policy = framed.response.headers.get('content-security-policy');
	assert.match(policy, /frame-ancestors http:\/\/alderfallsmuseum\.example https:\/\/alderfallsmuseum\.example http:\/\/www\.alderfallsmuseum\.example https:\/\/www\.alderfallsmuseum\.example$/);
	assert.equal(framed.response.headers.get('x-frame-options'), null);
	assert.doesNotMatch(framed.body, SECRETS);

	// Google Sites refuses every page that carries this rule, even one that allows everybody.
	const [{ id: collection, embed_sites: listed }] = await read("SELECT collection.id, collection.embed_sites FROM collection JOIN item ON item.collection_id = collection.id WHERE item.accession = 'HS-0011'");
	await read(`UPDATE collection SET embed_sites = '["*"]' WHERE id = '${collection}'`);
	const open = await visitor.get(`/embed/frame?path=${encodeURIComponent('/i/HS-0011')}`, { referer: 'https://sites.google.com/' });
	await read(`UPDATE collection SET embed_sites = '${listed}' WHERE id = '${collection}'`);
	assert.equal(open.status, 200);
	assert.doesNotMatch(open.headers.get('content-security-policy'), /frame-ancestors/);

	// Its files come through the pass, with no word of which website it is on.
	const file = framed.body.match(/src="([^"]+\/embed\/v1\/pass\/[^"]+demofileinterview001[^"]*)"/)[1].replace(ORIGIN, '');
	const sound = await visitor.get(file, { range: 'bytes=0-9' });
	assert.equal(sound.status, 206);
	assert.equal(sound.headers.get('access-control-allow-origin'), '*');
	const [, pass] = file.match(/\/pass\/([^/]+)\//);
	const hidden = (await read("SELECT file.id FROM file JOIN item ON item.id = file.item_id WHERE item.accession = 'HS-0090' LIMIT 1"))[0].id;
	assert.equal((await lena.get(`/embed/v1/pass/${pass}/${hidden}`)).status, 404, 'a pass opens nothing that is not public');
	assert.equal((await visitor.get(file.replace(pass, pass.replace(/.$/, (c) => (c === '0' ? '1' : '0'))))).status, 404);
	const [id, until, seal] = pass.split('.');
	assert.equal((await visitor.get(file.replace(pass, `${id}.${Number(until) + 1}.${seal}`))).status, 404);

	const refused = await visitor.get(`/embed/frame?path=${encodeURIComponent(STORY)}`, { referer: 'https://evil.example/' });
	assert.equal(refused.status, 404);
	const words = await refused.text();
	assert.match(words, /Open this at The Test Archive/);
	assert.doesNotMatch(words, /second kitchen|walked out/i);

	for (const path of ['/', STORY, '/file/demofileinterview001/x', '/signin', '/embed/oembed?url=x', '/embed/v1/show']) {
		const page = await visitor.get(path);
		assert.equal(page.headers.get('x-frame-options'), 'DENY', path);
		assert.equal(page.headers.get('cross-origin-resource-policy'), 'same-origin', path);
		assert.equal(page.headers.get('access-control-allow-origin') ?? '*', '*', path);
	}
	assert.equal((await visitor.get(STORY, from(SITE))).headers.get('access-control-allow-origin'), null, 'ordinary pages stay closed');
});

test('embed: a pasted address turns into a frame, and the answer names no item', async () => {
	const page = await visitor.text(STORY);
	const link = page.body.match(/<link rel="alternate" type="application\/json\+oembed" href="([^"]+)"/)[1].replaceAll('&amp;', '&');
	const response = await visitor.get(link.replace(ORIGIN, '') + '&maxwidth=500&format=json');
	assert.equal(response.status, 200);
	const data = await response.json();
	assert.equal(data.type, 'rich');
	assert.equal(data.version, '1.0');
	assert.equal(data.width, 500);
	assert.match(data.html, /^<blockquote><a href="[^"]+">[^<]+<\/a><\/blockquote><iframe src="[^"]+\/embed\/frame\?path=[^"]+"[^>]*><\/iframe>$/);
	assert.doesNotMatch(JSON.stringify(data), /The second kitchen/, 'a title kept by another site would outlive a withdrawal');
	for (const url of ['https://evil.example/i/HS-0011', `${ORIGIN}/i/HS-0090`, `${ORIGIN}/desk`, 'nonsense']) {
		assert.equal((await lena.get(`/embed/oembed?url=${encodeURIComponent(url)}`)).status, 404, url);
	}
	for (const path of ['/i/HS-0090', '/i/HS-0091']) assert.doesNotMatch((await lena.text(path)).body, /json\+oembed/);
});

test('embed: a developer can have the same facts as data', async () => {
	const data = await (await visitor.get(showPath(STORY, '&format=json'), from(SITE))).json();
	assert.equal(data.url, ORIGIN + STORY);
	assert.equal(data.collection.slug, 'harbor-street-mill');
	const item = data.blocks.find((block) => block.kind === 'item').item.thing;
	assert.match(item.url, new RegExp(`^${ORIGIN}/i/HS-`));
	if (item.image) assert.match(item.image.url, new RegExp(`^${ORIGIN}/embed/v1/file/`));
	const talk = await (await visitor.get(showPath('/i/HS-0011', '&format=json'), from(SITE))).json();
	const media = talk.blocks[0].item.thing.media;
	assert.ok(media.lines.length > 0);
	assert.equal((await visitor.get(media.captions_url.replace(ORIGIN, ''), from(SITE))).status, 200);
});

test('embed: the script holds nothing from the archive and sets no cookie', async () => {
	const response = await visitor.get('/embed/v1.js');
	assert.equal(response.status, 200);
	assert.match(response.headers.get('content-type'), /javascript/);
	assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
	assert.equal(response.headers.get('set-cookie'), null);
	assert.equal((await visitor.get('/embed/v1.js', { 'if-none-match': response.headers.get('etag') })).status, 304);
	const script = await response.text();
	assert.match(script, /customElements\.define/);
	assert.doesNotMatch(script, /^\s*(import|export)\s/m);
});

test('embed: taking a website off the list works at once', async () => {
	const framed = await visitor.text('/embed/frame?path=/i/HS-0011');
	const file = framed.body.match(/src="([^"]+\/embed\/v1\/pass\/[^"]+demofileinterview001[^"]*)"/)[1].replace(ORIGIN, '');
	assert.equal((await allow(lena, { show_on: 'any' })).type, 'success');
	assert.equal((await visitor.get(showPath(STORY), from('https://anyone.example'))).status, 200);
	assert.equal((await allow(lena, { show_on: 'none' })).type, 'success');
	for (const path of [showPath(STORY), '/embed/v1/file/demofileinterview001', file]) {
		assert.deepEqual(await answer(await visitor.get(path, from(SITE))), missing, path);
	}
	assert.equal((await visitor.get('/embed/frame?path=/i/HS-0011')).status, 404);
	assert.equal((await visitor.get(`/embed/oembed?url=${encodeURIComponent(ORIGIN + STORY)}`)).status, 404);
	assert.equal((await read("SELECT COUNT(*) AS n FROM event WHERE action = 'collection.other_websites_changed'"))[0].n, 3);
});
