// Search by meaning. The model is a stand-in, in tests/support/speech/meaning.mjs:
// it knows a few subjects, so "starch" can find "ironers".
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { FAMILIES, HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';
import { jpeg } from '../support/photos.mjs';
import { selfHosted } from '../support/server.mjs';
import { numbersOf } from '../support/speech/meaning.mjs';

const visitor = anonymous();
let owner;
let ada;
let cousin;
let ironers;
let closed;

const HEADING = 'Close in meaning</h2>';
/** The numbers of the items in each list on the search page. */
async function look(person, query) {
	const { status, body } = await person.text(`/search?q=${encodeURIComponent(query)}`);
	assert.equal(status, 200);
	const [words, close = ''] = body.split(HEADING);
	const items = (html) => [...html.matchAll(/href="([^"]*)" data-item="([^"]+)"/g)].map(([, href, accession]) => ({ href, accession }));
	return { body, words: items(words), close: items(close), numbers: items(close).map((item) => item.accession) };
}
async function readAll() {
	for (let turn = 0; turn < 50; turn++) {
		const { status, data } = await owner.json('/desk/api/meaning', {});
		assert.equal(status, 200);
		if (!data.more) return data.progress;
	}
	assert.fail('The reading did not come to an end.');
}
async function add(title, summary, access) {
	const bytes = Buffer.concat([jpeg(), Buffer.from(`meaning ${title}`)]);
	const hash = sha256(bytes);
	const sent = await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=image%2Fjpeg&step=single`, { method: 'PUT', headers: ada.headers({ origin: ORIGIN }), body: bytes });
	assert.equal(sent.status, 200);
	const { status, data } = await ada.json('/desk/api/items', { collectionId: HARBOR, title, kind: 'letter', file: { sha256: hash, name: 'page.jpg', width: 400, height: 300, web: null } });
	assert.equal(status, 200, JSON.stringify(data));
	sql(`UPDATE item SET summary = '${summary}', status = 'published', record_access = '${access}', file_access = '${access}' WHERE id = '${data.id}'; DELETE FROM search WHERE item_id = '${data.id}'; INSERT INTO search (item_id, scope, title, body) VALUES ('${data.id}', 'record', '${title}', '${summary}')`);
	return data;
}
const kept = (where) => sql(`SELECT meaning.*, item.accession FROM meaning JOIN item ON item.id = meaning.item_id WHERE ${where}`);
/** How much of a secret word is in the numbers. By chance it is near 0. */
function trace(row, word) {
	const [secret, plain] = [numbersOf(word), numbersOf('')];
	let [both, one, other] = [0, 0, 0];
	new Int8Array(new Uint8Array(row.numbers).buffer).forEach((n, i) => {
		const s = secret[i] - plain[i];
		both += n * s;
		one += n * n;
		other += s * s;
	});
	return both / Math.sqrt(one * other);
}

before(async () => {
	owner = await member('Mina Meaning', { roles: [] });
	sql("UPDATE member SET is_owner = 1 WHERE name = 'Mina Meaning'");
	ada = await steward('Ada Meaning');
	cousin = await member('Cousin Meaning', { circles: [FAMILIES] });
	ironers = await add('Harbor plant, morning', 'Shirt ironers at their tables', 'public');
	closed = await add('Closed plant', 'Shirt ironers, for the families. HIDDENWORD', 'circle');
	sql(`INSERT INTO item_circle (item_id, circle_id, scope) VALUES ('${closed.id}', '${FAMILIES}', 'record'), ('${closed.id}', '${FAMILIES}', 'file')`);
	sql(`INSERT INTO field (id, collection_id, label, shown, key) VALUES ('meaningfield', '${HARBOR}', 'Shelf note', 0, 'shelf-note'); INSERT INTO item_field (item_id, field_id, value) VALUES ('${ironers.id}', 'meaningfield', 'SHELFSECRET')`);
});
after(async () => {
	await owner.form('/desk/settings/meaning?/off');
	sql("DELETE FROM field WHERE id = 'meaningfield'");
});

test('meaning: it is off to begin with, and only the owner can turn it on', async () => {
	const off = await look(visitor, 'starch');
	assert.ok(!off.body.includes(HEADING));
	assert.deepEqual(off.words, []);
	assert.equal(sql('SELECT COUNT(*) AS n FROM meaning_todo')[0].n, 0, 'nothing is even queued');
	assert.equal((await ada.get('/desk/settings/meaning')).status, 404);
	assert.equal((await ada.form('/desk/settings/meaning?/on')).status, 404);
	assert.equal((await ada.json('/desk/api/meaning', {})).status, 404);
	const page = (await owner.text('/desk/settings/meaning')).body;
	assert.match(page, /Amharic, Swahili and Yoruba/);
	assert.match(page, selfHosted ? /On this computer/ : /In your own Cloudflare account/);
});

test('meaning: records are found without their words, under the word search and never twice', async () => {
	assert.equal((await owner.form('/desk/settings/meaning?/on')).type, 'success');
	const done = await readAll();
	assert.equal(done.read, done.of);
	assert.ok(done.of > 5);
	const found = await look(visitor, 'starch');
	assert.deepEqual(found.words, []);
	assert.ok(found.numbers.includes(ironers.accession), found.numbers.join());
	assert.match(found.body, /No record has these words/);
	assert.match(found.body, /nobody has checked the choice/);
	const both = await look(visitor, 'ironers');
	assert.ok(both.words.some((item) => item.accession === ironers.accession));
	assert.ok(!both.numbers.includes(ironers.accession), 'a record that has the words is not listed again');
	assert.ok(!(await look(visitor, '"starch"')).body.includes(HEADING), 'words in quotes are looked for exactly');
	assert.equal((await visitor.json('/search/quick?q=starch', {})).status, 405);
	assert.equal(JSON.parse((await visitor.text('/search/quick?q=starch')).body).meaning, true);
});

test('meaning: a record for some people is found by them and by nobody else', async () => {
	assert.ok(!(await look(visitor, 'starch')).numbers.includes(closed.accession));
	assert.ok(!(await look(visitor, 'starch HIDDENWORD')).numbers.includes(closed.accession));
	const theirs = (await look(cousin, 'starch HIDDENWORD')).numbers.includes(closed.accession);
	if (selfHosted) assert.ok(theirs, 'on a computer of its own, whoever may see it finds it');
	else {
		assert.ok(!theirs);
		assert.equal(kept("item.record_access != 'public' OR item.status != 'published' OR (meaning.scope != 'record' AND item.file_access != 'public')").length, 0, 'what is not open to everyone never went to Cloudflare');
	}
	// The field that only stewards see is in no numbers at all, for anybody.
	for (const row of kept('1 = 1')) assert.ok(trace(row, 'SHELFSECRET') < 0.3, row.accession);
	if (selfHosted) assert.ok(trace(kept(`item.id = '${closed.id}'`)[0], 'HIDDENWORD') > 0.5, 'the test would notice a word that was read');
});

test('meaning: a recording opens at the minute, and a line made private is gone at once', async () => {
	const interview = 'HS-0011';
	const id = sql(`SELECT id FROM item WHERE accession = '${interview}'`)[0].id;
	const terms = sql(`SELECT terms FROM interview WHERE item_id = '${id}'`)[0]?.terms ?? '{}';
	if (!selfHosted) assert.equal(kept(`item.id = '${id}'`).length, 0, 'the narrator was not asked about software, so nothing went to Cloudflare');
	sql(`UPDATE interview SET terms = '${JSON.stringify({ ...JSON.parse(terms), machine_transcript: true })}' WHERE item_id = '${id}'`);
	const [line] = sql(`SELECT id, body FROM cue WHERE item_id = '${id}' AND restricted = 0 ORDER BY start_ms`);
	sql(`UPDATE cue SET body = 'We went on the picket line. LINESECRET' WHERE id = '${line.id}'`);
	await readAll();
	const hit = (await look(visitor, 'walkout supper LINESECRET')).close.find((item) => item.accession === interview);
	assert.match(hit?.href ?? '', /\?t=\d+$/);
	assert.ok(kept(`item.id = '${id}' AND scope = 'cue'`).some((row) => trace(row, 'LINESECRET') > 0.4));
	sql(`UPDATE cue SET restricted = 1 WHERE id = '${line.id}'`);
	assert.equal(kept(`item.id = '${id}' AND scope = 'cue'`).length, 0, 'gone in the same moment, before anything is read again');
	await readAll();
	assert.ok(kept(`item.id = '${id}'`).every((row) => trace(row, 'LINESECRET') < 0.3));
	sql(`UPDATE interview SET terms = '${JSON.stringify({ ...JSON.parse(terms), machine_transcript: false })}' WHERE item_id = '${id}'`);
	await readAll();
	assert.equal(kept(`item.id = '${id}'`).length, 0, 'the narrator said no');
	sql(`UPDATE cue SET restricted = 0, body = '${line.body.replaceAll("'", "''")}' WHERE id = '${line.id}'; UPDATE interview SET terms = '${terms.replaceAll("'", "''")}' WHERE item_id = '${id}'`);
});

test('meaning: a saved change is found a moment later, and a deleted record leaves nothing', async () => {
	await readAll();
	sql(`UPDATE item SET summary = 'High water in the yard' WHERE id = '${ironers.id}'`);
	assert.equal(kept(`item.id = '${ironers.id}' AND scope = 'record'`).length, 0);
	assert.ok(!(await look(visitor, 'starch')).numbers.includes(ironers.accession));
	// Any save in the Desk catches up with what is waiting.
	await ada.form(`/desk/items/${ironers.id}?/access`, { record_access: 'public', file_access: 'public' });
	for (let i = 0; i < 40 && !kept(`item.id = '${ironers.id}' AND scope = 'record'`).length; i++) await new Promise((resolve) => setTimeout(resolve, 100));
	assert.ok((await look(visitor, 'inundation')).numbers.includes(ironers.accession));
	sql(`DELETE FROM item WHERE id = '${ironers.id}'`);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM meaning WHERE item_id = '${ironers.id}'`)[0].n, 0);
	assert.equal(sql('SELECT COUNT(*) AS n FROM meaning_pack')[0].n, 0, 'the packed codes are made again without it');
	assert.ok(!(await look(visitor, 'inundation')).numbers.includes(ironers.accession));
});

test('meaning: turning it off deletes everything it made', async () => {
	assert.equal((await owner.form('/desk/settings/meaning?/off')).type, 'success');
	for (const table of ['meaning', 'meaning_pack', 'meaning_todo']) assert.equal(sql(`SELECT COUNT(*) AS n FROM ${table}`)[0].n, 0, table);
	assert.ok(!(await look(visitor, 'starch')).body.includes(HEADING));
	assert.deepEqual(sql("SELECT action FROM event WHERE action LIKE 'archive.meaning%' ORDER BY seq DESC LIMIT 1").map((row) => row.action), ['archive.meaning_search_off']);
});
