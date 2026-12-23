// Bringing in a catalogue: a made-up sheet of 2,344 rows, its scans, undoing it,
// sending the collection out and back, and publishing a group with two stewards.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { FAMILIES, HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';
import { readCsv } from '../../src/lib/shared/csv.ts';
import { buildPlan, DEFAULT_CHOICES, guessColumns, inBatches, rowId, toSent } from '../../src/lib/shared/import.ts';

const ROWS = 2344;
const API = '/desk/api/import';
const BULK = '/desk/api/items/bulk';
const visitor = anonymous();
let ada;
let ben;
let fields;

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

const cell = (value) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/** A catalogue with the awkward cells real ones have. */
function catalogue() {
	const lines = ['Inventory of the Moss Museum,,,,,,,,,', 'Object ID,Title,Object Name,Date,Photographer,Description,Subjects,Rights,Home Location,Medium'];
	for (let i = 1; i <= ROWS; i++) {
		const number = `1994.${Math.ceil(i / 50)}.${i}`;
		const row = [
			number,
			i % 500 === 0 ? '' : i % 7 === 0 ? `The "Big House", view ${i}` : `Mill yard, view ${i}`,
			['Photograph', 'Chair', 'Letter', 'Oral History'][i % 97 === 0 ? 3 : i % 3],
			['1893', 'about 1890', 'n.d.', 'March 14, 1893', '1890s'][i % 5],
			i % 4 ? 'Zoë Müller' : '',
			i % 11 === 0 ? `Line one of ${i}\nLine two, with a comma` : i % 13 === 0 ? '=SUM(A1:A9)' : `Found in box ${i}. SENTINELIMPORT`,
			'Mills; Moss, Ada | Atlanta (Ga.)',
			i % 2 ? 'In Copyright' : 'Ask the family',
			`SENTINELSHELF ${i % 40}`,
			'Gelatin silver'
		];
		lines.push(row.map(cell).join(','));
		if (i % 600 === 0) lines.push(',,,,,,,,,');
	}
	return lines.join('\r\n');
}

const post = (person, body) => person.json(API, body);

async function bringIn(person, text, { importId = newId(), choices = {}, known = [], published = false, before } = {}) {
	const sheet = readCsv(new TextEncoder().encode(text));
	const own = sql(`SELECT id, label, shown FROM field WHERE collection_id = '${HARBOR}'`);
	const columns = guessColumns(sheet, own);
	const plan = buildPlan(sheet, columns, { ...DEFAULT_CHOICES, ...choices }, known);
	const started = await post(person, {
		step: 'start', importId, collectionId: HARBOR, name: 'moss.csv', total: plan.add.length + plan.fill.length, sheet: sha256(text),
		mapping: { columns: columns.map(({ heading, target }) => ({ heading, target })), choices: {} },
		newFields: columns.filter((c) => c.target === 'new').map((c) => ({ label: c.newLabel, shown: c.newLabel === 'Medium' }))
	});
	assert.equal(started.status, 200, JSON.stringify(started.data));
	const ids = {};
	columns.forEach((c, index) => {
		if (c.target === 'new') ids[index] = started.data.fields[c.newLabel];
		if (c.target.startsWith('field:')) ids[index] = c.target.slice(6);
	});
	const batches = inBatches(toSent(plan.add, importId, ids));
	await before?.(batches, importId);
	let added = 0;
	let slowest = 0;
	for (const rows of batches) {
		const at = performance.now();
		const answer = await post(person, { step: 'rows', importId, rows });
		slowest = Math.max(slowest, performance.now() - at);
		assert.equal(answer.status, 200, JSON.stringify(answer.data));
		added += answer.data.added;
	}
	const totals = { filled: 0, sentBack: 0, leftPublished: 0 };
	for (const rows of inBatches(toSent(plan.fill, importId, ids))) {
		const answer = await post(person, { step: 'fill', importId, rows, published });
		assert.equal(answer.status, 200, JSON.stringify(answer.data));
		for (const key of Object.keys(totals)) totals[key] += answer.data[key];
	}
	assert.equal((await post(person, { step: 'finish', importId, filled: totals.filled })).status, 200);
	return { importId, plan, added, slowest, batches: batches.length, ...totals };
}

let first;

test('import: 2,344 awkward rows arrive once each, as private drafts, numbered in order', async () => {
	ada = await steward('Ada Registrar');
	ben = await steward('Ben Second');
	const start = sql(`SELECT next_number AS n FROM collection WHERE id = '${HARBOR}'`)[0].n;
	const events = sql('SELECT COUNT(*) AS n FROM event')[0].n;
	const at = performance.now();
	first = await bringIn(ada, catalogue(), {
		// The first group is sent twice at the same moment, as happens when a reply is lost.
		before: async (batches, importId) => {
			const both = await Promise.all([0, 1].map(() => post(ada, { step: 'rows', importId, rows: batches[0] })));
			assert.deepEqual(both.map((answer) => answer.data.added).sort((a, b) => a - b), [0, 100]);
		}
	});
	console.log(`# ${ROWS} rows in ${first.batches} requests took ${((performance.now() - at) / 1000).toFixed(1)} s; the slowest request took ${Math.round(first.slowest)} ms`);
	assert.equal(first.added, ROWS - 100, 'the first hundred were not added again');
	const [items] = sql(
		`SELECT COUNT(*) AS n, COUNT(DISTINCT accession) AS numbers, SUM(status = 'draft' AND record_access = 'stewards' AND file_access = 'stewards') AS hidden,
			MIN(accession) AS first, MAX(CAST(substr(accession, 4) AS INTEGER)) AS last FROM item WHERE import_id = '${first.importId}'`
	);
	assert.deepEqual([items.n, items.numbers, items.hidden, items.last], [ROWS, ROWS, ROWS, start + ROWS - 1]);
	assert.equal(sql(`SELECT next_number AS n FROM collection WHERE id = '${HARBOR}'`)[0].n, start + ROWS, 'no gaps in the numbers');
	assert.equal(sql(`SELECT accession AS a FROM item WHERE id = '${rowId(first.importId, 3)}'`)[0].a, `HS-${String(start).padStart(4, '0')}`, 'the first row of the sheet has the first number');
	assert.equal(sql('SELECT COUNT(*) AS n FROM event')[0].n - events, 2, 'started and finished, and nothing more');
	const [batch] = sql(`SELECT items FROM import_batch WHERE id = '${first.importId}'`);
	assert.equal(batch.items, ROWS);
});

test('import: every kind of cell arrives as it was meant', async () => {
	const row = (n) => sql(`SELECT * FROM item WHERE import_id = '${first.importId}' AND local_id = '1994.${Math.ceil(n / 50)}.${n}'`)[0];
	assert.equal(row(7).title, 'The "Big House", view 7');
	assert.equal(row(500).title, 'Untitled, 1994.10.500'.replace('Untitled', 'Letter'));
	assert.equal(row(11).description, 'Line one of 11\nLine two, with a comma');
	assert.equal(row(13).description, '=SUM(A1:A9)');
	assert.deepEqual([row(3).date_text, row(3).date_sort], ['March 14, 1893', 18930314]);
	assert.deepEqual([row(2).date_text, row(2).date_sort], ['n.d.', null]);
	assert.deepEqual([row(1).creator, row(1).rights, row(1).kind], ['Zoë Müller', 'InC', 'object']);
	assert.deepEqual([row(2).rights, row(2).rights_note], ['CNE', 'Ask the family']);
	assert.deepEqual(sql(`SELECT subject FROM item_subject WHERE item_id = '${row(1).id}' ORDER BY subject`).map((s) => s.subject).sort(), ['Atlanta (Ga.)', 'Mills', 'Moss, Ada', 'Chair'].sort());
	fields = Object.fromEntries(sql(`SELECT id, label, shown FROM field WHERE collection_id = '${HARBOR}'`).map((field) => [field.label, field]));
	assert.deepEqual([fields['Home Location'].shown, fields.Medium.shown], [0, 1]);
	assert.equal(sql(`SELECT value FROM item_field WHERE item_id = '${row(1).id}' AND field_id = '${fields['Home Location'].id}'`)[0].value, 'SENTINELSHELF 1');
});

test('import: an item is found in search as if it had been typed in, without its private fields', async () => {
	const [item] = sql(`SELECT id FROM item WHERE import_id = '${first.importId}' AND local_id = '1994.1.1'`);
	const words = () => sql(`SELECT title, body FROM search WHERE item_id = '${item.id}' AND scope = 'record'`);
	const before = words();
	assert.equal(before.length, 1);
	assert.doesNotMatch(before[0].body, /SENTINELSHELF/);
	assert.match(before[0].body, /Gelatin silver/);
	assert.match((await ada.text('/desk/items?q=SENTINELSHELF')).body, /Mill yard/, 'stewards can search their private fields');
	const page = await ada.text('/desk/items?q=1994.1.1');
	assert.match(page.body, /Mill yard, view 1</);
	// Saving the item rebuilds the same words one item at a time.
	const [row] = sql(`SELECT * FROM item WHERE id = '${item.id}'`);
	const subjects = sql(`SELECT subject FROM item_subject WHERE item_id = '${item.id}'`).map((s) => s.subject);
	const saved = await ada.form(`/desk/items/${item.id}?/save`, { ...Object.fromEntries(Object.entries(row).filter(([, v]) => typeof v === 'string')), subjects: `${subjects.join('; ')};` });
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	const sorted = (rows) => rows[0].body.split('\n').filter(Boolean).sort();
	assert.deepEqual(sorted(words()), sorted(before));
	assert.deepEqual(sql(`SELECT subject FROM item_subject WHERE item_id = '${item.id}'`).length, 4, 'a subject with a comma stays whole');
});

test('import: visitors and people without the role see nothing of it', async () => {
	const [item] = sql(`SELECT accession FROM item WHERE import_id = '${first.importId}' LIMIT 1`);
	assert.equal((await visitor.text(`/i/${item.accession}`)).status, 404);
	for (const person of [visitor, ada]) assert.doesNotMatch((await person.text('/search?q=SENTINELSHELF')).body, /Mill yard/, 'public search never reads private fields');
	assert.doesNotMatch((await visitor.text('/search?q=SENTINELIMPORT')).body, /Mill yard/);
	assert.doesNotMatch((await visitor.text('/c/harbor-street-mill/catalog.csv')).body, /SENTINEL|Home Location|Gelatin/);
	const helper = await member('Cass Contributor', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
	const family = await member('Fay Family', { circles: [FAMILIES] });
	for (const person of [helper, family]) {
		// Someone with no role is sent from the Desk to their own account.
		assert.equal((await person.text(`/desk/import/${first.importId}`)).status, person === family ? 303 : 404);
		assert.equal((await person.text(`${API}?id=${first.importId}`)).status, 404);
		assert.equal((await person.text(`/desk/import/download?c=${HARBOR}`)).status, 404);
		for (const body of [
			{ step: 'check', importId: newId(), collectionId: HARBOR, numbers: ['1994.1.1'], accessions: [] },
			{ step: 'rows', importId: first.importId, rows: [] },
			{ step: 'undo', importId: first.importId }
		]) assert.equal((await post(person, body)).status, 404, body.step);
		assert.equal((await person.json(BULK, { collectionId: HARBOR, ids: ['x'], action: 'approve' })).status, 404);
	}
	assert.ok((await visitor.text(`/desk/import/download?c=${HARBOR}`)).status >= 300);
});

test('import: rows cannot be written into another collection’s items', async () => {
	const other = sql(`SELECT id FROM item WHERE collection_id = '${HARBOR}' AND accession = 'HS-0001'`)[0].id;
	const refused = await post(ada, { step: 'rows', importId: first.importId, rows: [{ n: 1, id: other, values: { title: 'x' }, subjects: ['STOLEN'], fields: {}, files: [] }] });
	assert.equal(refused.status, 409);
	assert.equal(sql("SELECT COUNT(*) AS n FROM item_subject WHERE subject = 'STOLEN'")[0].n, 0);
});

test('import: bringing the same sheet in again finds every number, and changes nothing', async () => {
	const numbers = Array.from({ length: ROWS }, (_, i) => `1994.${Math.ceil((i + 1) / 50)}.${i + 1}`);
	const found = await post(ada, { step: 'check', importId: newId(), collectionId: HARBOR, numbers, accessions: [] });
	assert.equal(found.data.existing.length, ROWS);
	const again = await post(ada, { step: 'check', importId: first.importId, collectionId: HARBOR, numbers, accessions: [] });
	assert.equal(again.data.existing.length, 0, 'an import that carries on does not trip over itself');
});

async function upload(person, words) {
	const bytes = Buffer.from(words);
	const hash = sha256(bytes);
	const response = await fetch(`${ORIGIN}/desk/api/blob?step=single&sha256=${hash}&mime=image/png`, { method: 'PUT', headers: person.headers({ origin: ORIGIN }), body: bytes });
	assert.equal(response.status, 200);
	return hash;
}
const about = (hash, name) => ({ sha256: hash, name, pages: null, textState: 'none', passages: [], thumbSha256: null });

test('files: several go on one item in order, once each, and only if they were really sent', async () => {
	const itemId = rowId(first.importId, 4);
	const [front, back] = [await upload(ada, 'front of row 4'), await upload(ada, 'back of row 4')];
	const sendFiles = (files) => post(ada, { step: 'files', importId: first.importId, itemId, files });
	assert.equal((await sendFiles([about(sha256('never sent'), 'x.png')])).status, 400);
	assert.equal((await sendFiles([about(front, '1994.1.2.png')])).data.added, 1);
	assert.equal((await sendFiles([about(front, '1994.1.2.png'), about(back, '1994.1.2_back.png')])).data.added, 1);
	assert.deepEqual(sql(`SELECT name FROM file WHERE item_id = '${itemId}' ORDER BY sort`).map((file) => file.name), ['1994.1.2.png', '1994.1.2_back.png']);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM event WHERE action = 'import.files_added' AND target_id = '${first.importId}'`)[0].n, 1);
	const list = await ada.get(`${API}?id=${first.importId}`);
	const { items } = await list.json();
	assert.equal(items.length, ROWS);
	assert.deepEqual(items.find((item) => item.id === itemId).have.map((file) => file.size), [14, 13]);
	assert.equal((await ada.text(`/desk/import/${first.importId}`)).status, 200);
});

const some = (from, count, where = '') =>
	sql(`SELECT id FROM item WHERE import_id = '${first.importId}' AND kind != 'oral-history' ${where} ORDER BY accession LIMIT ${count} OFFSET ${from}`).map((item) => item.id);

test('groups: access, series and review for a hundred at once, with the rules kept for each', async () => {
	const ids = some(10, 100);
	const [interview] = sql(`SELECT id FROM item WHERE import_id = '${first.importId}' AND kind = 'oral-history' LIMIT 1`);
	const listed = (some) => Object.fromEntries(sql(`SELECT id, revision FROM item WHERE id IN (${some.map((one) => `'${one}'`).join(', ')})`).map((row) => [row.id, row.revision]));
	const bulk = (person, body) => person.json(BULK, { collectionId: HARBOR, ...(body.action === 'approve' ? { seen: listed(body.ids) } : {}), ...body });
	assert.equal((await bulk(ada, { ids: [...ids, 'x'], action: 'series', series: 'x' })).status, 400, 'a hundred at most');

	const access = await bulk(ada, { ids, action: 'access', record: 'public', file: 'public' });
	assert.deepEqual([access.data.done, access.data.movedToReview], [100, 0]);
	const series = await bulk(ada, { ids, action: 'series', series: 'Mill yard album' });
	assert.equal(series.data.done, 100);

	const answers = { rights: true, people: true, harm: true, accuracy: true };
	assert.equal((await bulk(ada, { ids, action: 'submit', answers: { ...answers, harm: false } })).status, 400);
	const sent = await bulk(ada, { ids: [...ids.slice(0, 99), interview.id], action: 'submit', answers });
	assert.deepEqual([sent.data.done, sent.data.skipped.length], [99, 1]);
	assert.match(sent.data.skipped[0].why, /narrator/);
	assert.equal(sql(`SELECT status FROM item WHERE id = '${interview.id}'`)[0].status, 'draft');

	const own = await bulk(ada, { ids: ids.slice(0, 99), action: 'approve' });
	assert.deepEqual([own.data.done, own.data.skipped.length], [0, 99], 'the person who sent them cannot approve them');
	const [one] = sql(`SELECT accession FROM item WHERE id = '${ids[0]}'`);
	assert.equal((await visitor.text(`/i/${one.accession}`)).status, 404);

	const unseen = await bulk(ben, { ids: ids.slice(0, 2), action: 'approve', seen: { [ids[0]]: listed(ids.slice(0, 1))[ids[0]] - 1 } });
	assert.deepEqual([unseen.data.done, unseen.data.skipped.map((one) => /changed after you opened it/.test(one.why))], [0, [true, true]], 'a list from before a change approves nothing');
	const approved = await bulk(ben, { ids, action: 'approve' });
	assert.deepEqual([approved.data.done, approved.data.skipped.length], [99, 1]);
	assert.equal((await visitor.text(`/i/${one.accession}`)).status, 200);
	const lines = sql(`SELECT action, actor_name FROM event WHERE target_id = '${ids[0]}' ORDER BY seq`).map((event) => `${event.action} ${event.actor_name}`);
	assert.deepEqual(lines, ['item.access_changed Ada Registrar', 'item.edited Ada Registrar', 'item.submitted Ada Registrar', 'item.published Ben Second']);
	const check = await ada.form('/desk/history?/verify', { collection: HARBOR });
	assert.equal(check.value.check.ok, true, 'the history is still whole');

	const moved = await bulk(ada, { ids: ids.slice(0, 2), action: 'series', series: 'Another album' });
	assert.equal(moved.data.movedToReview, 2, 'new words on a published item go back for review');
	assert.equal((await visitor.text(`/i/${one.accession}`)).status, 404);
	assert.equal((await bulk(ada, { ids: ids.slice(0, 2), action: 'approve' })).data.done, 0, 'and the person who wrote them cannot approve them');
	assert.equal((await bulk(ben, { ids: ids.slice(0, 1), action: 'return', note: 'Wrong album' })).data.done, 1);
	assert.equal((await bulk(ben, { ids: ids.slice(1, 2), action: 'approve' })).data.done, 1);
});

test('groups: what a depositor or a narrator agreed to holds in a group too', async () => {
	const [interview] = sql(`SELECT item.id, item.record_access FROM item JOIN interview ON interview.item_id = item.id WHERE item.collection_id = '${HARBOR}' LIMIT 1`);
	const approve = await ben.json(BULK, { collectionId: HARBOR, ids: [interview.id], action: 'approve' });
	assert.equal(approve.data.done, 0);
	const [id] = some(300, 1);
	sql(`INSERT INTO deposit (id, collection_id, depositor_name, terms, created_at) VALUES ('importdeposit', '${HARBOR}', 'Dee', '{"show_public":false}', 0)`);
	sql(`UPDATE item SET deposit_id = 'importdeposit' WHERE id = '${id}'`);
	const access = await ada.json(BULK, { collectionId: HARBOR, ids: [id], action: 'access', record: 'public', file: 'stewards' });
	assert.match(access.data.skipped[0].why, /did not agree to show it publicly/);
});

test('out and back: the stewards’ spreadsheet fills empty boxes and nothing else', async () => {
	assert.equal((await ada.signIn('confirm')).status, 200);
	const response = await ada.get(`/desk/import/download?c=${HARBOR}`);
	assert.equal(response.status, 200);
	const bytes = new Uint8Array(await response.arrayBuffer());
	const sheet = readCsv(bytes);
	const col = (heading) => sheet.headings.indexOf(heading);
	assert.ok(col('Home Location') > 0 && col('Your object number') > 0, sheet.headings.join(', '));
	assert.doesNotMatch(new TextDecoder().decode(bytes), /SENTINEL-TITLE-WITHDRAWN/);
	const columns = guessColumns(sheet, sql(`SELECT id, label, shown FROM field WHERE collection_id = '${HARBOR}'`));
	assert.deepEqual(columns.filter((column) => column.target === 'new').map((column) => column.heading), [], 'every heading is recognised');

	const draft = sheet.rows.find((row) => row.cells[col('Your object number')] === '1994.10.499').cells;
	const live = sheet.rows.find((row) => row.cells[col('State')] === 'Published' && row.cells[col('Series, album or box')] === 'Mill yard album').cells;
	assert.equal(draft[col('Description')] !== '', true);
	const csv = (rows) => [sheet.headings, ...rows].map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\r\n');
	const change = (row, heading, value) => row.map((old, index) => (index === col(heading) ? value : old));
	const text = csv([change(change(draft, 'Summary, one or two sentences', 'Filled in later'), 'Description', 'OVERWRITTEN'), change(live, 'Summary, one or two sentences', 'New public words')]);
	const accessions = [draft[0], live[0]];
	const { data } = await post(ada, { step: 'check', importId: newId(), collectionId: HARBOR, numbers: [], accessions });
	assert.equal(data.existing.length, 2);

	const cautious = await bringIn(ada, text, { choices: { existing: 'fill' }, known: data.existing });
	assert.deepEqual([cautious.added, cautious.filled, cautious.leftPublished], [0, 1, 1]);
	const [after] = sql(`SELECT summary, description FROM item WHERE accession = '${draft[0]}'`);
	assert.deepEqual([after.summary, after.description], ['Filled in later', draft[col('Description')]]);
	assert.equal(sql(`SELECT status FROM item WHERE accession = '${live[0]}'`)[0].status, 'published');

	const bold = await bringIn(ada, text, { choices: { existing: 'fill' }, known: data.existing, published: true });
	assert.deepEqual([bold.filled, bold.sentBack], [1, 1]);
	assert.deepEqual(sql(`SELECT status, summary FROM item WHERE accession = '${live[0]}'`)[0], { status: 'review', summary: 'New public words' });
	assert.equal((await visitor.text(`/i/${live[0]}`)).status, 404);
	assert.match((await ada.text('/desk/items?q=Filled+in+later')).body, new RegExp(draft[0]));
});

test('undo: removes untouched drafts and their bytes, and leaves the rest', async () => {
	const shared = await upload(ada, 'front of row 4');
	const [elsewhere] = some(400, 1);
	sql(`UPDATE item SET updated_at = updated_at + 1 WHERE id = '${elsewhere}'`);
	await post(ada, { step: 'files', importId: first.importId, itemId: elsewhere, files: [about(shared, 'same.png')] });
	const only = sha256('back of row 4');
	const page = await ada.text(`/desk/import/${first.importId}`);
	assert.match(page.body, /Undo this import/);
	assert.match(page.body, /because someone has worked on/);
	assert.equal((await ada.signIn('confirm')).status, 200);
	const at = performance.now();
	let removed = 0;
	for (let left = 1, rounds = 0; left > 0; rounds++) {
		assert.ok(rounds < 40);
		const answer = await post(ada, { step: 'undo', importId: first.importId });
		assert.equal(answer.status, 200, JSON.stringify(answer.data));
		removed += answer.data.removed;
		left = answer.data.left;
	}
	console.log(`# undoing ${removed} drafts took ${((performance.now() - at) / 1000).toFixed(1)} s`);
	const kept = sql(`SELECT COUNT(*) AS n FROM item WHERE import_id = '${first.importId}'`)[0].n;
	assert.equal(removed + kept, ROWS);
	assert.ok(kept >= 100 && kept < 120, `${kept} stayed`);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM blob WHERE sha256 = '${only}'`)[0].n, 0);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM blob WHERE sha256 = '${shared}'`)[0].n, 1, 'bytes another item uses stay');
	assert.equal(sql("SELECT COUNT(*) AS n FROM search WHERE scope = 'record' AND item_id NOT IN (SELECT id FROM item)")[0].n, 0);
	assert.equal((await post(ada, { step: 'rows', importId: first.importId, rows: [] })).status, 409, 'an undone import stays closed');
	assert.equal((await ada.form('/desk/history?/verify', { collection: HARBOR })).value.check.ok, true);
});
