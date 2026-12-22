// Describing things fully: standard fields, links between items, the guide to a
// collection, the files other archives read, and terms that libraries share.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anonymous, ORIGIN } from '../support/client.mjs';
import { HARBOR, member, sql, steward } from '../support/helpers.mjs';
import { rowId } from '../../src/lib/shared/import.ts';
import { newId } from '../../src/lib/server/db.ts';

const visitor = anonymous();
const site = '/c/harbor-street-mill';
let ana;
let ben;
let cal;
let owner;
let open;
let other;
let closed;
let before;

const quote = (value) => String(value).replaceAll("'", "''");
const status = (id) => sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status;
const guideStatus = () => sql(`SELECT status FROM finding_aid WHERE collection_id = '${HARBOR}'`)[0]?.status;

function editorForm(id, changes = {}) {
	const [item] = sql(`SELECT * FROM item WHERE id = '${id}'`);
	const subjects = sql(`SELECT subject FROM item_subject WHERE item_id = '${id}' ORDER BY subject`).map((row) => row.subject);
	const boxes = ['title', 'title_as_found', 'kind', 'summary', 'description', 'creator', 'publisher', 'date_text', 'language', 'place', 'source', 'source_url', 'rights', 'rights_holder', 'rights_note', 'content_note', 'series', 'local_id'];
	return { ...Object.fromEntries(boxes.map((key) => [key, item[key]])), subjects: subjects.join('; ') + ';', ...changes };
}

test('people, and three items: two open and one closed', async () => {
	ana = await steward('Ana Catalog');
	ben = await steward('Ben Catalog');
	cal = await member('Cal Catalog', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
	owner = await member('Oona Catalog', { circles: [] });
	sql("UPDATE member SET is_owner = 1 WHERE name = 'Oona Catalog'");
	const items = sql(`SELECT id, accession FROM item WHERE collection_id = '${HARBOR}' AND status = 'published' AND record_access = 'public' ORDER BY accession LIMIT 3`);
	assert.equal(items.length, 3);
	[open, other, closed] = items;
	before = { open: editorForm(open.id), closed: sql(`SELECT title, series, record_access, file_access FROM item WHERE id = '${closed.id}'`)[0], review: sql(`SELECT second_review FROM collection WHERE id = '${HARBOR}'`)[0].second_review, fields: sql(`SELECT id FROM field WHERE collection_id = '${HARBOR}'`).map((row) => row.id) };
	sql(`UPDATE item SET record_access = 'stewards', file_access = 'stewards', title = 'SENTINELTITLE ledger', series = 'SENTINELSERIES' WHERE id = '${closed.id}'`);
	sql(`UPDATE collection SET second_review = 1 WHERE id = '${HARBOR}'`);
});

test('standard fields: ticked ones arrive in one go, remember what they are, and private ones stay private', async () => {
	const page = await ana.text('/desk/settings');
	assert.match(page.body, /Add standard fields/);
	assert.match(page.body, /Who had it before/);
	const added = await ana.form('/desk/settings?/standardFields', { collection: HARBOR, standard: ['signature', 'provenance', 'description_note', 'exhibited', 'made up'] });
	assert.equal(added.type, 'success', JSON.stringify(added.result));
	const rows = sql(`SELECT standard, shown FROM field WHERE collection_id = '${HARBOR}' AND standard IN ('signature', 'provenance', 'description_note', 'exhibited') ORDER BY standard`);
	assert.deepEqual(rows.map((row) => [row.standard, row.shown]), [['description_note', 1], ['exhibited', 1], ['provenance', 0], ['signature', 1]]);
	assert.equal((await cal.form('/desk/settings?/standardFields', { collection: HARBOR, standard: ['price'] })).status, 404, 'a contributor may not');
	assert.equal((await owner.form('/desk/settings?/standardFields', { collection: HARBOR, standard: ['price'] })).status, 404, 'nor may the owner of the installation');
	const editor = await ana.text(`/desk/items/${open.id}`);
	assert.match(editor.body, /More details/);
	assert.match(editor.body, /Stewards only/);
});

test('the limit on fields counts only the ones a collection makes up', async () => {
	const have = sql(`SELECT COUNT(*) AS n FROM field WHERE collection_id = '${HARBOR}' AND standard = ''`)[0].n;
	for (let n = have; n < 40; n++) sql(`INSERT INTO field (id, collection_id, key, label, sort) VALUES ('fill${n}', '${HARBOR}', 'fill_${n}', 'Fill ${n}', 900)`);
	assert.equal((await ana.form('/desk/settings?/addField', { collection: HARBOR, label: 'One more', shown: '0' })).type, 'failure');
	assert.equal((await ana.form('/desk/settings?/standardFields', { collection: HARBOR, standard: ['years_covered'] })).type, 'success');
	sql(`DELETE FROM field WHERE collection_id = '${HARBOR}' AND key LIKE 'fill_%'`);
});

test('an item: a license, a note on the description, and a chosen term, read by a second steward', async () => {
	const own = Object.fromEntries(sql(`SELECT id, standard FROM field WHERE collection_id = '${HARBOR}' AND standard != ''`).map((row) => [row.standard, `own_${row.id}`]));
	const uri = 'http://id.loc.gov/authorities/subjects/sh85134293';
	const saved = await ana.form(`/desk/items/${open.id}?/save`, editorForm(open.id, {
		rights: 'CC-BY-NC', language: '', kind: 'sculpture', subjects: 'Textile workers; Mills;', term: [`Textile workers\t${uri}`, `Mills\thttps://evil.example/x`],
		[own.signature]: 'Lower left', [own.provenance]: 'SENTINELOWNER to 1988', [own.description_note]: 'Title written by the stewards.', [own.years_covered]: '1890-1901'
	}));
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	assert.equal(status(open.id), 'review');
	assert.equal((await ben.approve(`/desk/items/${open.id}`)).type, 'success');
	assert.deepEqual(sql(`SELECT subject, uri FROM item_subject WHERE item_id = '${open.id}' ORDER BY subject`), [{ subject: 'Mills', uri: '' }, { subject: 'Textile workers', uri }]);
	const { body } = await visitor.text(`/i/${open.accession}`);
	assert.match(body, /About this description/);
	assert.match(body, /Title written by the stewards/);
	assert.match(body, /creativecommons\.org\/licenses\/by-nc\/4\.0/);
	assert.match(body, /"license":"http:\/\/creativecommons\.org\/licenses\/by-nc\/4\.0\/"/);
	assert.ok(body.includes(uri), 'search engines get the address of the term');
	assert.doesNotMatch(body, /SENTINELOWNER|Who had it before/);
	const feed = await visitor.text(`/oai?verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:${new URL(ORIGIN).hostname}:${open.accession}`);
	assert.match(feed.body, /<dc:type>PhysicalObject<\/dc:type>/);
	assert.match(feed.body, /<dc:coverage>1890-1901<\/dc:coverage>/);
	assert.doesNotMatch(feed.body, /dc:language|SENTINEL/);
	// A subject that stays keeps its address when the item is saved again.
	await ana.form(`/desk/items/${open.id}?/save`, editorForm(open.id));
	assert.equal(sql(`SELECT uri FROM item_subject WHERE item_id = '${open.id}' AND subject = 'Textile workers'`)[0].uri, uri);
	assert.equal((await ana.form(`/desk/items/${open.id}?/save`, editorForm(open.id, { rights: 'anything' }))).type, 'success');
	assert.equal(sql(`SELECT rights FROM item WHERE id = '${open.id}'`)[0].rights, 'CC-BY-NC', 'a code that means nothing is not kept');
	if (status(open.id) === 'review') await ben.approve(`/desk/items/${open.id}`);
});

test('links: both pages show one after review, and a closed item is never named', async () => {
	const link = (fields) => ana.form(`/desk/items/${open.id}?/link`, fields);
	const part = await link({ how: 'part', other: other.accession.toLowerCase() });
	assert.equal(part.type, 'success', JSON.stringify(part.result));
	assert.equal(status(open.id), 'review', 'visitors would see the link, so it is read first');
	assert.equal((await visitor.text(`/i/${other.accession}`)).body.includes(`/i/${open.accession}"`), false);
	const words = await link({ how: 'with', other: 'SENTINELTITLE' });
	assert.equal(words.type, 'success');
	assert.ok(JSON.stringify(words.result).includes(closed.id), 'words from a title give a choice');
	assert.equal((await link({ how: 'with', other_id: closed.id })).type, 'success');
	assert.equal((await link({ how: 'with', other_id: closed.id })).type, 'failure', 'not twice');
	assert.equal((await link({ how: 'with', other: 'no such thing at all' })).type, 'failure');
	assert.equal((await cal.form(`/desk/items/${open.id}?/link`, { how: 'with', other: 'a' })).status, 404);
	assert.equal((await ben.approve(`/desk/items/${open.id}`)).type, 'success');

	const here = await visitor.text(`/i/${open.accession}`);
	assert.match(here.body, /Part of/);
	assert.ok(here.body.includes(`/i/${other.accession}"`));
	const there = await visitor.text(`/i/${other.accession}`);
	assert.match(there.body, /Has part/);
	for (const who of [visitor, owner, cal]) {
		for (const path of [`/i/${open.accession}`, `/i/${open.accession}/__data.json`, `/i/${other.accession}`]) {
			const { body } = await who.text(path);
			assert.doesNotMatch(body, /SENTINEL/, `${who.name} at ${path}`);
			assert.ok(!body.includes(closed.accession), `${who.name} at ${path} learns the number of a closed item`);
		}
	}
	assert.match((await ana.text(`/i/${open.accession}`)).body, /SENTINELTITLE/, 'a steward may see both');
	const feed = await visitor.text('/oai?verb=ListRecords&metadataPrefix=oai_qdc');
	assert.ok(feed.body.includes(`<dcterms:isPartOf>${ORIGIN}/i/${other.accession}</dcterms:isPartOf>`));
	// A record that was public and closed again is announced as deleted, by its number and nothing else.
	const live = feed.body.replaceAll(/<header status="deleted">.*?<\/header>/gs, '');
	assert.ok(!live.includes(closed.accession));
	assert.doesNotMatch(feed.body, /SENTINEL/);

	const [row] = sql(`SELECT id FROM item_link WHERE kind = 'with' AND '${closed.id}' IN (item_id, other_id)`);
	assert.equal((await ana.form(`/desk/items/${open.id}?/unlink`, { link: row.id })).type, 'success');
	assert.equal(status(open.id), 'review');
	await ben.approve(`/desk/items/${open.id}`);
});

const seen = async (who) => (await who.text('/desk/finding-aid')).body.match(/name="seen" value="(\d+)"/)?.[1] ?? '';

test('guide: private until a second steward reads it, and says what is missing', async () => {
	assert.equal((await visitor.text(`${site}/guide`)).status, 404);
	assert.equal((await visitor.text(`${site}/guide.xml`)).status, 404);
	assert.equal((await cal.form('/desk/finding-aid?/save', { collection: HARBOR, scope: 'x' })).status, 404);
	const empty = await ana.text('/desk/finding-aid');
	assert.match(empty.body, /Still missing for a complete guide/);
	const saved = await ana.form('/desk/finding-aid?/save', { collection: HARBOR, extent: 'a few boxes', scope: 'Wage books and letters.\n\nFrom the mill.', creator: 'Harbor Street Mill', creator_kind: 'group', languages: 'English' });
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	assert.equal(guideStatus(), 'draft');
	assert.equal((await visitor.text(`${site}/guide`)).status, 404);
	assert.equal((await ana.text(`${site}/guide`)).status, 200, 'a steward can read it first');
	assert.equal((await owner.text(`${site}/guide`)).status, 404, 'owning the installation is not a way in');
	assert.equal((await ana.form('/desk/finding-aid?/submit', { collection: HARBOR })).type, 'success');
	assert.equal(guideStatus(), 'review');
	assert.match((await ben.text('/desk?tab=review')).body, /Guide to this collection/);
	assert.equal((await ana.form('/desk/finding-aid?/approve', { collection: HARBOR, seen: '1' })).type, 'failure', 'not by whoever sent it');
	const read = await seen(ben);
	await ana.form('/desk/finding-aid?/series', { collection: HARBOR, name: 'SENTINELSERIES', description: 'SENTINELWORDS' });
	assert.equal((await ben.form('/desk/finding-aid?/approve', { collection: HARBOR, seen: read })).type, 'failure', 'it changed after it was opened');
	assert.equal((await ben.form('/desk/finding-aid?/approve', { collection: HARBOR, seen: await seen(ben) })).type, 'success');
	assert.equal(guideStatus(), 'published');
});

test('guide: the page and the file hold only what everyone may see', async () => {
	const page = await visitor.text(`${site}/guide`);
	assert.equal(page.status, 200);
	assert.match(page.body, /Wage books and letters/);
	assert.ok(page.body.includes(open.accession));
	assert.match(page.body, /undated/);
	assert.match((await visitor.text(site)).body, /Guide to this collection/);
	assert.match((await visitor.text(`${site}/about`)).body, /dublin-core\.csv/);
	for (const who of [visitor, ana]) {
		const { body, response } = await who.text(`${site}/guide.xml`);
		assert.match(response.headers.get('content-type'), /application\/xml/);
		assert.match(body, /<unitdate>undated<\/unitdate>/);
		assert.match(body, /<extent>\d+ items described online<\/extent>/);
		assert.match(body, /<corpname>Harbor Street Mill<\/corpname>/);
		assert.ok(body.includes(`xlink:href="${ORIGIN}/i/${open.accession}"`));
		assert.doesNotMatch(body, /SENTINEL/, `${who.name} gets the same public file`);
	}
	for (const path of [`${site}/guide`, `${site}/guide/__data.json`]) assert.doesNotMatch((await visitor.text(path)).body, /SENTINEL/, path);
	const changed = await ana.form('/desk/finding-aid?/save', { collection: HARBOR, scope: 'New words' });
	assert.equal(changed.type, 'success');
	assert.equal(guideStatus(), 'review');
	assert.equal((await visitor.text(`${site}/guide`)).status, 404, 'new words are not shown before they are read');
});

test('Dublin Core spreadsheet: public records, public facts, public links', async () => {
	const { body, status: code } = await visitor.text(`${site}/dublin-core.csv`);
	assert.equal(code, 200);
	assert.match(body.split('\r\n')[0], /^dcterms:identifier,dcterms:title,.*dcterms:license/);
	assert.ok(body.includes(`${ORIGIN}/i/${open.accession} | ${open.accession}`));
	assert.match(body, /Signed: Lower left/);
	assert.match(body, /PhysicalObject \| Sculpture/);
	assert.doesNotMatch(body, /SENTINEL/);
});

test('usual language: new items start with it, or with none', async () => {
	const [before] = sql(`SELECT title, summary, statement, language_note, usual_language FROM collection WHERE id = '${HARBOR}'`);
	const save = (usual) => ana.form('/desk/settings?/collection', { ...before, collection: HARBOR, listed: 'on', second_review: 'on', usual_language: usual });
	const add = async (title) => {
		const importId = newId();
		const ask = (body) => ana.json('/desk/api/import', { importId, ...body });
		assert.equal((await ask({ step: 'start', collectionId: HARBOR, name: 'one.csv', total: 1, sheet: '', mapping: {}, newFields: [] })).status, 200);
		const row = { n: 2, id: rowId(importId, 2), values: { title, kind: 'object' }, subjects: [], fields: {}, files: [] };
		const made = await ask({ step: 'rows', rows: [row] });
		assert.deepEqual(made.data, { added: 1 });
		return sql(`SELECT language FROM item WHERE id = '${row.id}'`)[0].language;
	};
	assert.equal((await save('Yoruba')).type, 'success');
	assert.equal(await add('Catalog drum'), 'yo');
	await save('');
	assert.equal(await add('Catalog stool'), '');
	await save(before.usual_language);
	sql("DELETE FROM item WHERE title IN ('Catalog drum', 'Catalog stool'); DELETE FROM search WHERE item_id NOT IN (SELECT id FROM item)");
});

test('looking up a term: stewards only, and only when there are words to send', async () => {
	const ask = (who, words) => who.json('/desk/api/terms', { collectionId: HARBOR, kind: 'subjects', words });
	const turnedAway = await ask(visitor, 'mills');
	assert.notEqual(turnedAway.status, 200, 'nobody signed out can use it');
	assert.ok(!turnedAway.data?.terms);
	assert.equal((await ask(cal, 'mills')).status, 404);
	assert.equal((await ask(owner, 'mills')).status, 404);
	assert.equal((await ask(ana, ' ')).status, 400);
	assert.match((await ana.text(`/desk/items/${open.id}`)).body, /This sends the words you typed to the Library of Congress\./);
});

test('afterwards: the sample archive is as it was, for the tests that follow', async () => {
	sql(`DELETE FROM item_link; DELETE FROM series_note; DELETE FROM finding_aid`);
	assert.equal((await ana.form(`/desk/items/${open.id}?/save`, before.open)).type, 'success');
	if (status(open.id) === 'review') assert.equal((await ben.approve(`/desk/items/${open.id}`)).type, 'success');
	const ours = sql(`SELECT id FROM field WHERE collection_id = '${HARBOR}'`).map((row) => row.id).filter((id) => !before.fields.includes(id));
	for (const id of ours) sql(`DELETE FROM item_field WHERE field_id = '${id}'; DELETE FROM field WHERE id = '${id}'`);
	const { title, series, record_access, file_access } = before.closed;
	sql(`UPDATE item SET title = '${quote(title)}', series = '${quote(series)}', record_access = '${record_access}', file_access = '${file_access}' WHERE id = '${closed.id}'`);
	sql(`UPDATE collection SET second_review = ${before.review} WHERE id = '${HARBOR}'`);
	assert.deepEqual(editorForm(open.id), before.open);
	assert.equal(status(open.id), 'published');
});
