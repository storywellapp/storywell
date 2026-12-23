// Bringing in what other programs export: the files in tests/fixtures/import go
// through the same readers as in the browser, and in through the same doors.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, sha256, sql, steward } from '../support/helpers.mjs';
import { readPhotoWords } from '../../src/lib/shared/bring/photo-words.ts';
import { groupPictures, picturesSheet } from '../../src/lib/shared/bring/pictures.ts';
import { PROGRAMS } from '../../src/lib/shared/bring/programs.ts';
import { readList } from '../../src/lib/shared/bring/read-list.ts';
import { asLastTime, buildPlan, DEFAULT_CHOICES, guessColumns, inBatches, rowId, toSent } from '../../src/lib/shared/import.ts';
import { matchFiles } from '../../src/lib/shared/match-files.ts';
import { readerFor } from '../../src/lib/shared/photo.ts';

const API = '/desk/api/import';
const visitor = anonymous();
const read = (name) => new Uint8Array(readFileSync(new URL(`../fixtures/import/${name}`, import.meta.url)));
const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
const newId = () => {
	let time = Date.now();
	let head = '';
	for (let i = 0; i < 10; i++) {
		head = alphabet[time % 32] + head;
		time = Math.floor(time / 32);
	}
	return head + Array.from({ length: 12 }, () => alphabet[Math.floor(Math.random() * 32)]).join('');
};
let ada;

async function bringIn(sheet, name, program, { choices = {}, columns, extra = {} } = {}) {
	const own = sql(`SELECT id, label, shown FROM field WHERE collection_id = '${HARBOR}'`);
	columns ??= guessColumns(sheet, own);
	const plan = buildPlan(sheet, columns, { ...DEFAULT_CHOICES, ...choices }, []);
	const importId = newId();
	const isNew = (column) => column.target === 'new' && !column.useStandard;
	const started = await ada.json(API, {
		step: 'start', importId, collectionId: HARBOR, name, total: plan.add.length, sheet: sha256(name + importId),
		mapping: { columns: columns.map(({ heading, target, newLabel, newShown, standard, useStandard }) => ({ heading, target, newLabel, newShown, standard, useStandard })), choices: { ...DEFAULT_CHOICES, ...choices }, program, ...extra },
		newFields: columns.filter((column) => column.target === 'new' && column.filled).map((column) => (isNew(column) ? { label: column.newLabel, shown: false } : { label: column.newLabel, standard: column.standard, shown: false }))
	});
	assert.equal(started.status, 200, JSON.stringify(started.data));
	const ids = {};
	columns.forEach((column, index) => {
		if (column.target.startsWith('field:')) ids[index] = column.target.slice(6);
		if (column.target === 'new') ids[index] = started.data.fields[column.newLabel] ?? started.data.fields[column.standard];
	});
	let added = 0;
	for (const rows of inBatches(toSent(plan.add, importId, ids))) {
		const answer = await ada.json(API, { step: 'rows', importId, rows });
		assert.equal(answer.status, 200, JSON.stringify(answer.data));
		added += answer.data.added;
	}
	assert.equal((await ada.json(API, { step: 'finish', importId, filled: 0 })).status, 200);
	return { importId, plan, added, columns };
}

test('bring: the first screen offers every program, and each has its steps on a page of its own', async () => {
	ada = await steward('Ada Chooser');
	const first = await ada.text('/desk/import');
	assert.equal(first.status, 200);
	for (const program of PROGRAMS) assert.ok(first.body.includes(`href="/desk/import?from=${program.key}"`), program.key);
	for (const program of PROGRAMS) {
		const { status, body } = await ada.text(`/desk/import?from=${program.key}`);
		assert.equal(status, 200, program.key);
		assert.match(body, /Choose something else/);
		for (const [, address] of program.key === 'pictures' ? [] : program.sources) assert.ok(body.includes(address.replaceAll('&', '&amp;')), `${program.key} links to ${address}`);
	}
	assert.match((await ada.text('/desk/import?from=nonsense')).body, /What do you have now/);
	const guide = await ada.text('/desk/import/guide');
	assert.match(guide.body, /<table/);
	assert.match(guide.body, /What happens to each kind of file/);
	assert.equal((await visitor.text('/desk/import?from=excel')).status, 303);
});

test('bring: every kind of list arrives as private drafts, with nothing private shown to visitors', async () => {
	const lists = {
		'pastperfect-5.htm': [3, 'pastperfect'], 'pastperfect-5.xml': [3, 'pastperfect'], 'catalogit.csv': [2, 'catalogit'], 'artwork-archive.csv': [2, 'artwork-archive'], 'airtable.csv': [2, 'airtable'],
		'contentdm.txt': [2, 'contentdm'], 'omeka-classic.csv': [1, 'omeka'], 'omeka-classic.xml': [2, 'omeka'], 'omeka-s.json': [2, 'omeka-s'], 'emuseum.json': [2, 'tms'], 'dublin-core.xml': [2, 'other'],
		'oai.xml': [2, 'other'], 'marc.xml': [2, 'other'], 'archivesspace-ead2002.xml': [3, 'archivesspace'], 'archivesspace-ead3.xml': [2, 'archivesspace'], 'word-table.docx': [2, 'paper']
	};
	for (const [name, [least, program]] of Object.entries(lists)) {
		const { tables } = await readList(name, read(name));
		const { added, importId, plan } = await bringIn(tables[0].sheet, name, program);
		assert.equal(added, plan.add.length, name);
		assert.ok(added >= least, `${name} gave ${added}`);
		const [state] = sql(`SELECT SUM(status = 'draft' AND record_access = 'stewards' AND file_access = 'stewards') AS hidden FROM item WHERE import_id = '${importId}'`);
		assert.equal(state.hidden, added, name);
		assert.equal((await ada.text(`/desk/import/${importId}`)).status, 200, name);
	}
	const [item] = sql("SELECT accession, title, description FROM item WHERE import_id IN (SELECT id FROM import_batch WHERE name = 'pastperfect-5.htm') AND local_id = '2003.2.2'");
	assert.ok(item.description.length > 500, 'the whole description is kept');
	assert.equal((await visitor.text(`/i/${item.accession}`)).status, 404);
	const shelf = sql("SELECT label, shown FROM field WHERE standard = 'location' OR label LIKE '%location%'");
	assert.ok(shelf.length && shelf.every((field) => field.shown === 0), 'where things are kept stays with the stewards');
});

test('bring: the next list from the same program is offered the choices of the last one', async () => {
	const page = await ada.text('/desk/import?from=catalogit');
	assert.match(page.body, /catalogit\.csv/, 'the last import from CatalogIt comes with the page');
	assert.match(page.body, /last:\{name:"catalogit\.csv"/);
	assert.match((await ada.text('/desk/import?from=filemaker')).body, /last:null/);
	const [batch] = sql("SELECT json_extract(mapping, '$.plan') AS plan FROM import_batch WHERE name = 'catalogit.csv'");
	const own = sql(`SELECT id, label, shown, standard FROM field WHERE collection_id = '${HARBOR}'`).map((field) => ({ ...field, standard: field.standard ?? undefined }));
	const { tables } = await readList('catalogit.csv', read('catalogit.csv'));
	const { columns, same } = asLastTime(guessColumns(tables[0].sheet, own), JSON.parse(batch.plan), own);
	assert.equal(same, columns.filter((column) => column.filled).length, 'an empty column is not counted');
	assert.deepEqual(columns.filter((column) => column.target === 'new' && column.filled).map((column) => column.heading), [], 'the fields made last time are used again');
});

test('bring: a folder of pictures becomes drafts with their files, and the place of a photograph never leaves the stewards', async () => {
	const paths = ['Tidewater/low-tide-morning.jpg', 'Tidewater/net-mender.jpg', 'Harbor/IMG_2231.jpg', 'Harbor/1994.12.3_front.jpg', 'Harbor/1994.12.3_back.jpg', 'Harbor/letter-1943-p1.tif', 'Harbor/letter-1943-p2.tif'];
	const files = paths.map((path) => ({ path, bytes: read(`pictures/${path}`) }));
	const words = await Promise.all(files.map((file) => readPhotoWords(readerFor(new Blob([file.bytes])), file.bytes.length)));
	const groups = groupPictures(files);
	const sheet = picturesSheet(files, groups, words, { folders: true, cameraDates: true });
	const { importId, plan, added } = await bringIn(sheet, 'Studio', 'pictures', { choices: { defaultKind: 'photograph' }, extra: { pictures: { groups: [], about: {} } } });
	assert.equal(added, 5);
	const { items } = await (await ada.get(`${API}?id=${importId}`)).json();
	assert.equal(items.length, 5);
	const matched = matchFiles(paths, items);
	assert.ok(matched.every((match) => match.state === 'matched'), 'a folder that is chosen again later finds its own items');
	for (const row of plan.add) for (const path of row.files) {
		const { bytes } = files.find((file) => file.path === path);
		const hash = sha256(bytes);
		const sent = await fetch(`${ORIGIN}/desk/api/blob?step=single&sha256=${hash}&mime=${path.endsWith('.tif') ? 'image/tiff' : 'image/jpeg'}`, { method: 'PUT', headers: ada.headers({ origin: ORIGIN }), body: bytes });
		assert.equal(sent.status, 200);
		const answer = await ada.json(API, { step: 'files', importId, itemId: rowId(importId, row.n), files: [{ sha256: hash, name: path.split('/').pop(), pages: null, textState: 'none', passages: [], thumbSha256: null }] });
		assert.equal(answer.status, 200, JSON.stringify(answer.data));
	}
	assert.equal(sql(`SELECT COUNT(*) AS n FROM file WHERE item_id IN (SELECT id FROM item WHERE import_id = '${importId}')`)[0].n, 7);
	const whole = JSON.stringify(sql(`SELECT item.*, (SELECT group_concat(subject) FROM item_subject WHERE item_id = item.id) AS subjects FROM item WHERE import_id = '${importId}'`));
	assert.doesNotMatch(whole, /SENTINELCITY|33\.75|84\.38/, 'no place in any record');
	assert.match(whole, /Low Tide, Morning/);
	// Even when the item is public, the photograph that holds a place is kept back until there is a copy without it. The one beside it is shown.
	const file = (name) => sql(`SELECT file.id, file.item_id FROM file JOIN item ON item.id = file.item_id WHERE item.import_id = '${importId}' AND file.name = '${name}'`)[0];
	const [placed, plain] = [file('low-tide-morning.jpg'), file('IMG_2231.jpg')];
	sql(`UPDATE item SET status = 'published', record_access = 'public', file_access = 'public' WHERE id IN ('${placed.item_id}', '${plain.item_id}')`);
	for (const query of ['', '?download', '?size=web']) assert.equal((await visitor.get(`/file/${placed.id}/x.jpg${query}`)).status, 404, query);
	assert.equal((await visitor.get(`/file/${plain.id}/x.jpg`)).status, 200);
	assert.match((await ada.text(`/desk/import/${importId}`)).body, /the same folder of pictures|Choose a folder/);
});
