// Exhibits: what visitors see, what they never see, and how one is made.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { anonymous, ORIGIN } from '../support/client.mjs';
import { FAMILIES, HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';

const visitor = anonymous();
const SENTINELS = /SENTINEL-(TITLE|SUMMARY)|SENTINELQUOTE|appears only for|is not published yet|never forgave the Pruitts|12\.3456|45\.6789|0\.0049|0\.0023|HS-009[0134]|demoplacesecret/;
const YES = { rights: 'on', people: 'on', harm: 'on', accuracy: 'on' };
const OPEN = '/c/harbor-street-mill/exhibits/fed-by-the-second-kitchen';

test('leaks: hidden items, places, private words and hidden exhibits never reach a public page', async () => {
	for (const path of [
		'/',
		'/__data.json',
		'/c/harbor-street-mill',
		'/c/harbor-street-mill/__data.json',
		'/c/harbor-street-mill/exhibits',
		'/c/harbor-street-mill/exhibits/__data.json',
		OPEN,
		`${OPEN}/__data.json`,
		`${OPEN}/room`,
		`${OPEN}/room/__data.json`,
		'/sitemap.xml'
	]) {
		const { status, body } = await visitor.text(path);
		assert.equal(status, 200, path);
		assert.doesNotMatch(body, SENTINELS, `leak at ${path}`);
	}
});

test('visitors: the open parts of an exhibit are all there, without JavaScript', async () => {
	const { body } = await visitor.text(OPEN);
	for (const words of ['Fed by the second kitchen', 'The walkout', 'Printed by the spinning room workers', 'The one open picture', 'The open one of the pair', 'Harbor Street Families Association']) assert.match(body, new RegExp(words));
	// The part of the interview that was chosen, and nothing from before or after it.
	assert.match(body, /That it was Ruth Odom’s idea/);
	assert.match(body, /What happened to Canal Row/);
	assert.doesNotMatch(body, /do you agree to this interview/);
	assert.match((await visitor.text('/c/harbor-street-mill')).body, /exhibits\/fed-by-the-second-kitchen/);
	assert.match((await visitor.text('/')).body, /exhibits\/fed-by-the-second-kitchen/);
	assert.match((await visitor.text('/sitemap.xml')).body, /exhibits\/fed-by-the-second-kitchen/);
});

test('visitors: every picture and recording named in an exhibit can be opened, and is the public copy', async () => {
	const { body } = await visitor.text(OPEN);
	const files = [...new Set([...body.matchAll(/\/file\/([a-z0-9]+)/g)].map((match) => match[1]))];
	assert.ok(files.length >= 6, `${files.length} files`);
	for (const id of files) assert.equal((await visitor.get(`/file/${id}/x`)).status, 200, id);
	const audio = Buffer.from(await (await visitor.get('/file/demofileinterview001/x')).arrayBuffer());
	const [{ sha256: silenced }] = sql("SELECT sha256 FROM access_copy WHERE file_id = 'demofileinterview001'");
	assert.equal(sha256(audio), silenced);
});

test('hidden exhibits look exactly like ones that do not exist', async () => {
	const missing = await visitor.text('/c/harbor-street-mill/exhibits/nothing-here');
	assert.equal(missing.status, 404);
	const same = (body) => body.replace(/nonce="[^"]*"|\/exhibits\/[a-z-]+/g, '');
	for (const slug of ['sentinel-draft', 'sentinel-stewards', 'sentinel-circle', 'demoexhibit0000draft']) {
		const { status, body } = await visitor.text(`/c/harbor-street-mill/exhibits/${slug}`);
		assert.equal(status, 404, slug);
		assert.equal(same(body), same(missing.body), slug);
		assert.match((await visitor.text(`/c/harbor-street-mill/exhibits/${slug}/__data.json`)).body, /"status":404/);
	}
	for (const path of ['', '/pick', '/preview', '/preview/room', '/preview/file/demofile000000000090/x']) {
		const { status, body } = await visitor.text(`/desk/exhibits/demoexhibit000000001${path}`);
		assert.ok([303, 404].includes(status), `${path} gave ${status}`);
		assert.doesNotMatch(body, SENTINELS);
	}
});

test('circles: a member sees their circle’s exhibit and its items, and nothing more', async () => {
	const cousin = await member('Exhibit Cousin', { circles: [FAMILIES] });
	const page = await cousin.text('/c/harbor-street-mill/exhibits/sentinel-circle');
	assert.equal(page.status, 200);
	assert.equal((await cousin.text('/c/harbor-street-mill/exhibits/sentinel-stewards')).status, 404);
	const open = await cousin.text(OPEN);
	assert.match(open.body, /SENTINEL-TITLE-CIRCLE/);
	assert.doesNotMatch(open.body, /SENTINEL-TITLE-(STEWARDS|DRAFT|WITHDRAWN|PLACE|ITEMBLOCK)|SENTINELQUOTE|never forgave/);
});

test('markers: a QR code opens an exhibit only while visitors may see it', async () => {
	const open = await visitor.get('/m/exopen');
	assert.equal(open.status, 302);
	assert.equal(open.headers.get('location'), OPEN);
	for (const code of ['exdraft', 'exstewards', 'excircle']) {
		const { status, body } = await visitor.text(`/m/${code}`);
		assert.equal(status, 200);
		assert.match(body, /not available right now/);
		assert.doesNotMatch(body, SENTINELS);
	}
});

let amara, ben, id;
const HERE = () => `/desk/exhibits/${id}`;
const save = (person, blocks, fields = {}) =>
	person.form(`${HERE()}?/save`, { title: 'Two Pictures', slug: 'two-pictures', look: 'dark', access: 'public', blocks: JSON.stringify(blocks), ...fields });
const good = [
	{ kind: 'section', title: 'One room' },
	{ kind: 'gallery', layout: 'grid', title: '', body: '', entries: [{ accession: 'HS-0001', caption: 'First' }, { accession: 'HS-0093', caption: 'Not yet public' }] },
	{ kind: 'recording', start: '0:24', end: '0:36', entries: [{ accession: 'HS-0011' }] }
];

test('making: a new exhibit starts as a draft that only stewards can see', async () => {
	amara = await steward('Exhibit Amara');
	ben = await steward('Exhibit Ben');
	const made = await amara.form('/desk/exhibits?/create', { collection: HARBOR, title: 'Two Pictures' });
	assert.equal(made.type, 'redirect');
	id = made.result.location.split('/').pop();
	const saved = await save(amara, good, { summary: 'A small one.', credits: 'Made by Amara.', cover: 'HS-0001' });
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	assert.equal((await visitor.text('/c/harbor-street-mill/exhibits/two-pictures')).status, 404);
	assert.equal((await amara.text('/c/harbor-street-mill/exhibits/two-pictures')).status, 200);
	assert.equal((await amara.text(HERE())).status, 200);
	const twin = await amara.form('/desk/exhibits?/create', { collection: HARBOR, title: 'Two Pictures' });
	assert.equal(sql(`SELECT slug FROM exhibit WHERE id = '${twin.result.location.split('/').pop()}'`)[0].slug, 'two-pictures-2');
});

test('making: what does not belong is refused, and the last good version stays', async () => {
	const tries = [
		[[{ kind: 'item', entries: [{ accession: 'HS-7777' }] }], /no item HS-7777/],
		[[{ kind: 'script' }], /not a kind/],
		[[{ kind: 'recording', entries: [{ accession: 'HS-0001' }] }], /no sound or video/],
		[[{ kind: 'recording', start: '0:36', end: '0:24', entries: [{ accession: 'HS-0011' }] }], /end after it starts/],
		[[{ kind: 'map', entries: [{ place_id: 'nowhere' }] }], /not in this collection/]
	];
	for (const [blocks, reason] of tries) {
		const result = await save(amara, blocks);
		assert.equal(result.type, 'failure');
		assert.match(result.value.problem, reason);
	}
	assert.equal(sql(`SELECT COUNT(*) AS n FROM exhibit_block WHERE exhibit_id = '${id}'`)[0].n, 3);
	const outsider = await member('Exhibit Outsider', { roles: [{ collectionId: sql("SELECT id FROM collection WHERE slug = 'family-papers'")[0].id, role: 'steward' }] });
	assert.equal((await outsider.text(HERE())).status, 404);
	assert.equal((await outsider.form(`${HERE()}?/save`, { title: 'Mine now', blocks: '[]' })).result.error?.message ?? 'none', 'We could not find that.');
	assert.equal(sql(`SELECT title FROM exhibit WHERE id = '${id}'`)[0].title, 'Two Pictures');
});

test('making: the preview shows and plays what a visitor would get, even to a steward', async () => {
	const preview = await amara.text(`${HERE()}/preview`);
	assert.equal(preview.status, 200);
	assert.match(preview.body, /First/);
	assert.doesNotMatch(preview.body, /Not yet public|SENTINEL/);
	assert.match((await amara.text('/c/harbor-street-mill/exhibits/two-pictures')).body, /Not yet public/, 'the page itself shows a steward everything');
	assert.equal((await amara.get(`${HERE()}/preview/file/demofile000000000093/x`)).status, 404);
	const heard = Buffer.from(await (await amara.get(`${HERE()}/preview/file/demofileinterview001/x`)).arrayBuffer());
	assert.equal(sha256(heard), sql("SELECT sha256 FROM access_copy WHERE file_id = 'demofileinterview001'")[0].sha256);
});

test('making: the picker finds items and says what visitors would not see', async () => {
	const look = async (query) => JSON.parse((await amara.text(`${HERE()}/pick?${query}`)).body).items;
	assert.deepEqual((await look('q=wage+book')).map((item) => item.accession), ['HS-0001']);
	assert.deepEqual((await look('only=recordings')).map((item) => item.accession), ['HS-0011']);
	assert.ok((await look('only=pictures')).some((item) => item.accession === 'HS-0003'), 'a scanned PDF counts as something to look at');
	const [draft] = await look('q=HS-0093');
	assert.equal(draft.shows, 'nothing');
	assert.match(draft.note, /not public yet/);
	assert.equal((await look('q=HS-0094')).length, 0, 'withdrawn items are not offered');
});

test('publishing: half-finished parts wait, two stewards agree, and a change goes back for review', async () => {
	await save(amara, [...good, { kind: 'compare', entries: [{ accession: 'HS-0001' }] }]);
	assert.match((await amara.form(`${HERE()}?/submit`, YES)).value.problem, /One part is not finished/);
	await save(amara, good);
	assert.match((await amara.form(`${HERE()}?/submit`, { rights: 'on' })).value.problem, /four questions/);
	assert.equal((await amara.form(`${HERE()}?/submit`, YES)).type, 'success');
	assert.match((await ben.text('/desk')).body, new RegExp(`/desk/exhibits/${id}`), 'it is on the Queue');
	assert.match((await amara.approve(HERE())).value.problem, /second steward/);
	assert.equal((await visitor.text('/c/harbor-street-mill/exhibits/two-pictures')).status, 404);
	assert.equal((await ben.approve(HERE())).type, 'success');
	const page = await visitor.text('/c/harbor-street-mill/exhibits/two-pictures');
	assert.equal(page.status, 200);
	assert.doesNotMatch(page.body, /Not yet public/);

	const changed = await save(ben, good, { title: 'Two Pictures, changed' });
	assert.equal(changed.value.movedToReview, true);
	assert.equal((await visitor.text('/c/harbor-street-mill/exhibits/two-pictures')).status, 404);
	assert.match((await ben.approve(HERE())).value.problem, /second steward/, 'nobody approves their own change');
	assert.equal((await amara.approve(HERE())).type, 'success');
});

test('withdrawing: an item leaves every exhibit at once', async () => {
	const path = '/c/harbor-street-mill/exhibits/two-pictures';
	assert.match((await visitor.text(path)).body, /First/);
	sql("UPDATE item SET status = 'withdrawn' WHERE accession = 'HS-0001'");
	try {
		assert.doesNotMatch((await visitor.text(`${path}/__data.json`)).body, /First|HS-0001/);
		assert.doesNotMatch((await amara.text(path)).body, /First/, 'for stewards too');
	} finally {
		sql("UPDATE item SET status = 'published' WHERE accession = 'HS-0001'");
	}
});

test('settings: with exhibits turned off, their pages are gone', async () => {
	sql(`UPDATE collection SET features = '{"exhibits":false}' WHERE id = '${HARBOR}'`);
	try {
		for (const path of ['/c/harbor-street-mill/exhibits', OPEN]) assert.equal((await visitor.text(path)).status, 404);
		assert.equal((await visitor.text('/m/exopen')).status, 200);
		for (const path of ['/', '/c/harbor-street-mill', '/sitemap.xml']) assert.doesNotMatch((await visitor.text(path)).body, /\/exhibits/);
	} finally {
		sql(`UPDATE collection SET features = '{}' WHERE id = '${HARBOR}'`);
	}
});

test('leaving: exhibits are in the export, as data and as a page to read', async () => {
	const key = 'exhibit-export-key';
	sql(`INSERT INTO export_token (token_hash, id, collection_id, created_at, expires_at) VALUES ('${sha256(key)}', 'exhibitexport', '${HARBOR}', 0, ${Date.now() + 3600000})`);
	const folder = mkdtempSync(join(tmpdir(), 'storywell-exhibits-'));
	try {
		execFileSync('node', ['bin/storywell.mjs', 'export', '--from', ORIGIN, '--key', key, '--to', folder], { stdio: 'ignore' });
		const names = readdirSync(join(folder, 'data/exhibits'));
		assert.ok(names.includes('fed-by-the-second-kitchen.json') && names.includes('fed-by-the-second-kitchen.html'), names.join());
		const data = JSON.parse(readFileSync(join(folder, 'data/exhibits/fed-by-the-second-kitchen.json'), 'utf8'));
		const beside = data.blocks[1].entries[0];
		assert.equal(beside.item, 'HS-0003');
		assert.ok(existsSync(join(folder, 'data/exhibits', beside.file.path)), 'the page’s files are beside it');
		assert.match(readFileSync(join(folder, 'data/exhibits/sentinel-draft.html'), 'utf8'), /not open to everyone/);
		execFileSync('node', ['bin/storywell.mjs', 'verify', folder], { stdio: 'ignore' });
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

test('taking down: one steward, at once, and deleting retires its QR codes', async () => {
	const code = (await amara.form('/desk/places?/marker', { collection: HARBOR, target: `exhibit:${id}` })).value.made;
	assert.equal((await visitor.get(`/m/${code}`)).status, 302);
	assert.match((await amara.text('/desk/places/markers/print')).body, /Two Pictures, changed/);
	assert.match((await amara.form(`${HERE()}?/remove`)).value.problem, /Take it down/);
	assert.equal((await ben.form(`${HERE()}?/unpublish`)).type, 'success');
	assert.equal((await visitor.text('/c/harbor-street-mill/exhibits/two-pictures')).status, 404);
	assert.equal((await ben.form(`${HERE()}?/remove`)).type, 'redirect');
	assert.match((await visitor.text(`/m/${code}`)).body, /out of date/);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM exhibit_block WHERE exhibit_id = '${id}'`)[0].n, 0);
	const written = sql(`SELECT action FROM event WHERE target_id = '${id}' ORDER BY seq`).map((row) => row.action);
	for (const action of ['created', 'edited', 'submitted', 'published', 'unpublished', 'deleted']) assert.ok(written.includes(`exhibit.${action}`), action);
});
