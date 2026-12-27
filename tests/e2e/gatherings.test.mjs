// A group keeps what it does now: a page for a meeting, what people who were there
// send, who may see which part of it, and another organization that is let in.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { FAMILIES, HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';
import { jpeg, withPlace } from '../support/photos.mjs';

const YES = { rights: 'on', people: 'on', harm: 'on', accuracy: 'on' };
const visitor = anonymous();
const ok = (result) => {
	assert.equal(result.type, 'success', JSON.stringify(result.result).slice(0, 400));
	return result.value;
};
let ada;
let bo;
let desk;
let id;
let link;
const PAGE = '/c/harbor-street-mill/gatherings/first-study-night';
const details = (more = {}) => ({ title: 'First study night', kind: 'study', date_text: '2026-11-05', place: 'The library basement', series: 'Study nights', people_count: '14', summary: 'We read the mill’s pay books together.', body: '', access: 'public', circle: FAMILIES, ...more });

async function send(path, bytes, mime) {
	const hash = sha256(bytes);
	const response = await fetch(`${ORIGIN}${path}?sha256=${hash}&mime=${encodeURIComponent(mime)}&step=single`, { method: 'PUT', headers: { origin: ORIGIN, 'content-type': mime }, body: bytes });
	return { status: response.status, hash };
}

test('gatherings: a steward writes one down, and nobody else sees it yet', async () => {
	ada = await steward('Ada Gathers');
	bo = await steward('Bo Gathers');
	const made = await ada.form('/desk/gatherings?/create', { collection: HARBOR, title: 'First study night', kind: 'study', date_text: '2026-11-05', series: 'Study nights' });
	assert.equal(made.type, 'redirect', JSON.stringify(made.result));
	desk = made.result.location.split('?')[0];
	id = desk.split('/').pop();
	ok(await ada.form(`${desk}?/save`, details()));
	ok(await ada.form(`${desk}?/note`, { kind: 'learned', body: 'OPEN-LESSON Weavers were paid by the yard.', access: 'open' }));
	ok(await ada.form(`${desk}?/note`, { kind: 'next', body: 'GROUP-STEP Ask the county for the 1912 books.', access: 'group', who: 'GROUP-WHO Ruth', due_on: 'by March' }));
	ok(await ada.form(`${desk}?/note`, { kind: 'plan', body: 'STEWARD-PLAN Speak to the owner first.', access: 'stewards' }));
	for (const path of [PAGE, `${PAGE}/__data.json`, '/c/harbor-street-mill/gatherings', '/c/harbor-street-mill/learning']) assert.doesNotMatch((await visitor.text(path)).body, /OPEN-LESSON|GROUP-STEP|STEWARD-PLAN|pay books together/, path);
	assert.equal((await visitor.text(PAGE)).status, 404);
});

test('gatherings: people who were there send words and a picture, and choose how far they go', async () => {
	const made = ok(await ada.form(`${desk}?/link`, { words: 'Thank you for coming.', allow_files: 'on', days: '7' }));
	link = made.link.address.replace(ORIGIN, '');
	assert.match(link, /^\/take-part\//);
	const page = await visitor.text(link);
	assert.equal(page.status, 200);
	assert.match(page.body, /Thank you for coming/);
	assert.match(page.body, /noindex/);
	const file = jpeg();
	const sent = await send(`${link}/upload`, file, 'image/jpeg');
	assert.equal(sent.status, 200);
	const items = [{ title: 'The long table', kind: 'photograph', file: { sha256: sent.hash, name: 'picture-1.jpg', width: 40, height: 30 } }];
	assert.equal((await visitor.json(`${link}/submit`, { notes: [{ kind: 'hope', body: 'x' }] })).status, 400, 'somebody has to say who may see it');
	const answer = await visitor.json(`${link}/submit`, { name: 'Neighbor N', widest: 'group', notes: [{ kind: 'hope', body: 'SENT-HOPE That my grandchildren read this.' }], items });
	assert.equal(answer.status, 200, JSON.stringify(answer.data));
	link = { page: link, mine: answer.data.mine };
	const mine = await visitor.text(link.mine);
	assert.match(mine.body, /SENT-HOPE/);
	assert.match(mine.body, /noindex/);
	assert.equal((await visitor.text(PAGE)).status, 404);
	assert.match((await ada.text(desk)).body, /SENT-HOPE/);
});

test('gatherings: a picture that still carries the place it was taken is refused', async () => {
	const file = withPlace(jpeg());
	const sent = await send(`${link.page}/upload`, file, 'image/jpeg');
	const answer = await visitor.json(`${link.page}/submit`, { widest: 'open', notes: [], items: [{ title: 'x', kind: 'photograph', file: { sha256: sent.hash, name: 'x.jpg' } }] });
	assert.equal(answer.status, 422, JSON.stringify(answer.data));
});

test('gatherings: nobody can let a thing go further than its sender did', async () => {
	const [contribution] = sql(`SELECT id FROM contribution WHERE gathering_id = '${id}'`);
	const wide = await ada.form(`${desk}?/keep`, { contribution: contribution.id, audience: 'open', ...YES });
	assert.equal(wide.type, 'failure', JSON.stringify(wide.result));
	ok(await ada.form(`${desk}?/keep`, { contribution: contribution.id, audience: 'group', ...YES }));
	const again = await ada.form(`${desk}?/keep`, { contribution: contribution.id, audience: 'group', ...YES });
	assert.equal(again.type, 'failure');
	const [item] = sql(`SELECT item.record_access, item.file_access, item.status, item.ai_allowed FROM item JOIN gathering_item ON gathering_item.item_id = item.id WHERE gathering_item.contribution_id = '${contribution.id}'`);
	assert.deepEqual([item.record_access, item.file_access, item.ai_allowed], ['circle', 'circle', 0]);
	const rows = sql(`SELECT access, status FROM gathering_note WHERE contribution_id = '${contribution.id}'`);
	assert.deepEqual(rows, [{ access: 'group', status: 'kept' }]);
});

test('gatherings: a second steward publishes the page, and each reader sees their part', async () => {
	assert.equal((await ada.form(`${desk}?/submit`, {})).type, 'failure', 'the four questions first');
	ok(await ada.form(`${desk}?/submit`, YES));
	assert.equal((await ada.form(`${desk}?/approve`, { seen: '0' })).type, 'failure');
	assert.equal((await visitor.text(PAGE)).status, 404);
	const approved = await bo.approve(desk);
	assert.equal(approved.type, 'success', JSON.stringify(approved.result));

	const seen = (await visitor.text(PAGE)).body + (await visitor.text(`${PAGE}/__data.json`)).body + (await visitor.text('/c/harbor-street-mill/learning')).body;
	assert.match(seen, /OPEN-LESSON/);
	assert.doesNotMatch(seen, /GROUP-STEP|GROUP-WHO|STEWARD-PLAN|SENT-HOPE|The long table/);
	for (const path of ['/search?q=grandchildren', '/search?q=1912+books', '/sitemap.xml', '/c/harbor-street-mill/catalog.csv', '/oai?verb=ListRecords&metadataPrefix=oai_dc']) {
		const answer = await visitor.text(path);
		assert.equal(answer.status, 200, path);
		assert.doesNotMatch(answer.body, /SENT-HOPE|GROUP-WHO|GROUP-STEP|STEWARD-PLAN|The long table/, path);
	}

	const relative = await member('Rel Ative', { circles: [FAMILIES] });
	const theirs = (await relative.text(PAGE)).body;
	assert.match(theirs, /GROUP-STEP/);
	assert.match(theirs, /GROUP-WHO/);
	assert.match(theirs, /SENT-HOPE/);
	assert.doesNotMatch(theirs, /STEWARD-PLAN/);
});

test('gatherings: a note added to a public page waits for the second steward', async () => {
	const added = ok(await ada.form(`${desk}?/note`, { kind: 'question', body: 'LATE-QUESTION Who kept the keys?', access: 'open' }));
	assert.equal(added.waiting, true, JSON.stringify(added));
	assert.doesNotMatch((await visitor.text(PAGE)).body, /LATE-QUESTION/);
	const [note] = sql(`SELECT id, updated_at FROM gathering_note WHERE body LIKE 'LATE-QUESTION%'`);
	assert.equal((await ada.form(`${desk}?/approveNote`, { id: note.id, seen: String(note.updated_at) })).type, 'failure', 'not by the person who wrote it');
	ok(await bo.form(`${desk}?/approveNote`, { id: note.id, seen: String(note.updated_at) }));
	assert.match((await visitor.text(PAGE)).body, /LATE-QUESTION/);
});

test('guests: another organization opens a link, sees what one circle sees, and changes nothing', async () => {
	const asked = await ada.form('/desk/people?/letIn', { collection: HARBOR, circle: FAMILIES, label: 'Eastside Readers', days: '30' });
	const made = ok(asked);
	const path = made.guestLink.replace(ORIGIN, '');
	const guest = anonymous();
	assert.equal((await guest.text('/shared')).status, 404);
	const page = await guest.text(path);
	assert.match(page.body, /Eastside Readers/);
	assert.doesNotMatch((await guest.text(PAGE)).body, /GROUP-STEP/, 'looking at the link opens nothing');
	const opened = await guest.form(path);
	assert.equal(opened.type, 'redirect', JSON.stringify(opened.result));
	const shared = await guest.text('/shared');
	assert.equal(shared.status, 200);
	assert.match(shared.response.headers.get('cache-control'), /no-store/);
	assert.match(shared.body, /First study night/, 'an open page with notes for the group is on the list');
	const theirs = (await guest.text(PAGE)).body;
	assert.match(theirs, /GROUP-STEP/);
	assert.match(theirs, /You are here as a guest/);
	assert.doesNotMatch(theirs, /STEWARD-PLAN/);
	for (const closed of ['/desk', desk, '/desk/people', '/account']) assert.notEqual((await guest.text(closed)).status, 200, closed);
	assert.notEqual((await guest.form(`${desk}?/note`, { kind: 'learned', body: 'x', access: 'open' })).type, 'success');
	// What is embedded on another website stays a stranger's view, whoever's browser it is in.
	assert.doesNotMatch((await guest.text('/embed/v1/harbor-street-mill')).body, /The long table/);

	const [row] = sql(`SELECT id, opened FROM guest_link WHERE label = 'Eastside Readers'`);
	assert.equal(row.opened, 1);
	ok(await bo.form('/desk/people?/endGuest', { collection: HARBOR, id: row.id }));
	assert.doesNotMatch((await guest.text(PAGE)).body, /GROUP-STEP/);
	assert.equal((await guest.text('/shared')).status, 404);
	assert.match((await anonymous().text(path)).body, /This link has ended/);
});

test('report: a reader outside gets what is public, and nothing more', async () => {
	const open = (await ada.text('/desk/gatherings/report?from=2026-11-01&to=2026-11-30')).body;
	assert.match(open, /OPEN-LESSON/);
	assert.doesNotMatch(open, /GROUP-STEP|GROUP-WHO|STEWARD-PLAN|SENT-HOPE/);
	const group = await ada.text(`/desk/gatherings/report/file?collection=${HARBOR}&for=${FAMILIES}`);
	assert.match(group.body, /GROUP-STEP/);
	assert.match(group.body, /GROUP-WHO/);
	assert.doesNotMatch(group.body, /STEWARD-PLAN/);
	assert.match((await ada.text(`/desk/gatherings/report/file?collection=${HARBOR}&for=stewards`)).body, /STEWARD-PLAN/);
	assert.doesNotMatch((await ada.text('/desk/gatherings/report?from=2025-01-01&to=2025-12-31')).body, /OPEN-LESSON/);
	assert.notEqual((await visitor.text(`/desk/gatherings/report/file?collection=${HARBOR}`)).status, 200);
});

test('gatherings: whoever sent something takes it back, and it is gone', async () => {
	ok(await visitor.form(`${link.mine}?/takeBack`));
	assert.deepEqual(sql(`SELECT id FROM gathering_note WHERE body LIKE 'SENT-HOPE%'`), []);
	assert.doesNotMatch((await ada.text(desk)).body, /SENT-HOPE/);
	const [left] = sql(`SELECT COUNT(*) AS n FROM item WHERE title = 'The long table' AND status = 'published'`);
	assert.equal(left.n, 0);
	assert.match((await visitor.text(link.mine)).body, /taken back|took this back/i);
});

test('gatherings: nothing goes public before the day a group chose', async () => {
	const made = await ada.form('/desk/gatherings?/create', { collection: HARBOR, title: 'Wait for the hearing', kind: 'action', date_text: '2026-12-01' });
	const page = made.result.location.split('?')[0];
	ok(await ada.form(`${page}?/save`, details({ title: 'Wait for the hearing', kind: 'action', wait_until: '2099-01-01' })));
	const blocked = await ada.form(`${page}?/submit`, YES);
	assert.equal(blocked.type, 'failure', JSON.stringify(blocked.result));
	assert.match(blocked.value.problem, /2099/);
});

test('gatherings: a link that was ended takes nothing more', async () => {
	const [row] = sql(`SELECT id FROM gathering_link WHERE gathering_id = '${id}'`);
	ok(await ada.form(`${desk}?/endLink`, { id: row.id }));
	assert.match((await visitor.text(link.page)).body, /ended/);
	assert.equal((await visitor.json(`${link.page}/submit`, { widest: 'open', notes: [{ kind: 'hope', body: 'late' }] })).status, 410);
});
