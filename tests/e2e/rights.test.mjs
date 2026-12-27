// Things that belong to somebody else, and what others do with the archive's own:
// an owner who agrees and changes their mind, a reader who asks to use something,
// and records that open nothing by themselves.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, sha256, sql, steward } from '../support/helpers.mjs';
import { jpeg } from '../support/photos.mjs';

const visitor = anonymous();
const DAY = 86400000;
const ok = (result) => {
	assert.equal(result.type, 'success', JSON.stringify(result.result).slice(0, 400));
	return result.value;
};
let ada;
let bo;
let item;
const code = async (path, person = visitor) => (await person.get(path)).status;
const page = () => `/desk/items/${item.id}`;
const back = async () => {
	// A change that shows more goes back to a second person.
	const [now] = sql(`SELECT status FROM item WHERE id = '${item.id}'`);
	if (now.status === 'review') assert.equal((await bo.approve(page())).type, 'success');
};

test('rights: a steward writes down whose a thing is, and the reason stays in the Desk', async () => {
	ada = await steward('Ada Asks');
	bo = await steward('Bo Asks');
	// Any website may read what is public, so that the pages for other archives have something in them.
	sql(`UPDATE collection SET embed_sites = '["*"]' WHERE id = '${HARBOR}'`);
	[item] = sql(`SELECT item.id, item.accession, file.id AS file, file.name, item.thumb_file_id AS thumb, item.title FROM item JOIN file ON file.item_id = item.id AND file.role = 'original' JOIN blob ON blob.sha256 = file.sha256
		WHERE item.collection_id = '${HARBOR}' AND item.status = 'published' AND item.record_access = 'public' AND item.file_access = 'public' AND item.sealed_until IS NULL AND item.thumb_file_id IS NOT NULL AND item.content_note = ''
		ORDER BY item.accession LIMIT 1`);
	assert.equal(await code(`/file/${item.file}/x`), 200);
	ok(await ada.form(`${page()}?/reason`, { basis: 'exception', basis_note: 'PRIVATE-REASON and the lawyer’s telephone number', credit_line: 'Courtesy of the Open Collection' }));
	await back();
	for (const path of [`/i/${item.accession}`, `/i/${item.accession}/__data.json`, `/i/${item.accession}/text`, '/c/harbor-street-mill/using', '/c/harbor-street-mill/catalog.csv', `/iiif/${item.accession}/manifest.json`, '/oai?verb=ListRecords&metadataPrefix=oai_dc']) {
		const answer = await visitor.text(path);
		assert.equal(answer.status, 200, path);
		assert.doesNotMatch(answer.body, /PRIVATE-REASON/, path);
	}
	const { body } = await visitor.text(`/i/${item.accession}`);
	assert.match(body, /fair use/);
	assert.match(body, /Courtesy of the Open Collection/);
});

test('rights: files wait for the owner, open when they agree, and close when that ends', async () => {
	const value = ok(await ada.form(`${page()}?/reason`, { basis: 'permission', new_owner: 'OWNER-NAME Mrs. Alder', credit_line: 'Courtesy of the Alder family' }));
	const permission = `/desk/rights/${value.newOwner}`;
	await back();
	assert.equal(await code(`/file/${item.file}/x`), 404, 'nobody has said yes yet');
	assert.equal(await code(`/file/${item.thumb}/x`), 404);
	const record = await visitor.text(`/i/${item.accession}`);
	assert.equal(record.status, 200, 'the record stays');
	assert.doesNotMatch(record.body, /OWNER-NAME|with permission from its owner/);
	const save = (more) => ada.form(`${permission}?/save`, { owner: 'OWNER-NAME Mrs. Alder', contact: 'SECRET-CONTACT 404 555 0100', covers: 'The photograph', state: 'given', answered_on: '2026-12-01', credit_line: '', notes: '', ...more });
	ok(await save());
	await back();
	assert.equal(await code(`/file/${item.file}/x`), 200);
	assert.match((await visitor.text(`/i/${item.accession}`)).body, /with permission from its owner/);
	assert.doesNotMatch((await visitor.text(`/i/${item.accession}`)).body, /SECRET-CONTACT|OWNER-NAME/);
	ok(await save({ ends_on: '2099-01-01' }));
	assert.equal(await code(`/file/${item.file}/x`), 200);
	// The day comes by itself. Nobody has to press anything.
	sql(`UPDATE permission SET ends_at = ${Date.now() - 1000} WHERE id = '${value.newOwner}'`);
	assert.equal(await code(`/file/${item.file}/x`), 404);
	sql(`UPDATE permission SET ends_at = NULL WHERE id = '${value.newOwner}'`);
	assert.equal(await code(`/file/${item.file}/x`), 200);
	ok(await save({ state: 'refused' }));
	assert.equal(await code(`/file/${item.file}/x`), 404);
	assert.equal((await ada.form(`${permission}?/remove`)).type, 'failure', 'a permission in use stays');
	ok(await save());
	await back();
	assert.equal(await code(`/file/${item.file}/x`), 200);
});

test('rights: a small copy only, and only on the archive’s own pages', async () => {
	const bytes = jpeg();
	const hash = sha256(bytes);
	const put = await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=image/jpeg&step=single`, { method: 'PUT', headers: ada.headers({ origin: ORIGIN, 'content-type': 'image/jpeg' }), body: bytes });
	assert.equal(put.status, 200);
	const made = await ada.json('/desk/api/items', { collectionId: HARBOR, title: 'A borrowed picture', kind: 'photograph', file: { sha256: hash, name: 'borrowed.jpg', width: 900, height: 600 } });
	assert.equal(made.status, 200, JSON.stringify(made.data));
	const [picture] = sql("SELECT item.id, item.accession, file.id AS file FROM item JOIN file ON file.item_id = item.id WHERE item.title = 'A borrowed picture'");
	sql(`UPDATE item SET status = 'published', record_access = 'public', file_access = 'public' WHERE id = '${picture.id}'`);
	const path = `/file/${picture.file}/x`;
	assert.equal(await code(path), 200);
	const manifest = async () => (await visitor.text(`/iiif/${picture.accession}/manifest.json`)).body;
	assert.match(await manifest(), new RegExp(picture.file));
	const reason = (more) => ada.form(`/desk/items/${picture.id}?/reason`, { basis: 'ours', ...more });
	ok(await reason({ here_only: 'on' }));
	assert.equal(await code(path), 200, 'still on its own page');
	assert.doesNotMatch(await manifest(), new RegExp(picture.file));
	ok(await reason({ here_only: 'on', small_only: 'on' }));
	assert.equal(await code(path), 404, 'no small copy has been made, so visitors get nothing');
	assert.equal(await code(path, ada), 200, 'stewards keep the original');
	const [now] = sql(`SELECT status FROM item WHERE id = '${picture.id}'`);
	assert.equal(now.status, 'published', 'showing less needs no second person');
	ok(await reason({}));
	assert.equal(sql(`SELECT status FROM item WHERE id = '${picture.id}'`)[0].status, 'review', 'showing more does');
	sql(`UPDATE item SET status = 'withdrawn' WHERE id = '${picture.id}'`);
});

test('covers: visitors get the covered picture, and a second steward can delete the original', async () => {
	const put = async (person, bytes) => {
		const hash = sha256(bytes);
		const { status } = await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=image/jpeg&step=single`, { method: 'PUT', headers: person.headers({ origin: ORIGIN, 'content-type': 'image/jpeg' }), body: bytes });
		assert.equal(status, 200);
		return hash;
	};
	const send = (person, method, path, body) => fetch(ORIGIN + path, { method, headers: person.headers({ origin: ORIGIN, 'content-type': 'application/json' }), body: body && JSON.stringify(body) });
	// Three pictures that differ in their last bytes.
	const [open, covered, small] = [1, 2, 3].map((n) => Buffer.concat([jpeg(), Buffer.from(`rights test ${n}`)]));
	const original = await put(ada, open);
	const made = await ada.json('/desk/api/items', { collectionId: HARBOR, title: 'Faces at the gate', kind: 'photograph', file: { sha256: original, name: 'gate.heic.jpg' } });
	assert.equal(made.status, 200, JSON.stringify(made.data));
	const [picture] = sql("SELECT item.id, file.id AS file FROM item JOIN file ON file.item_id = item.id WHERE item.title = 'Faces at the gate'");
	const path = `/desk/api/files/${picture.file}/covered`;
	const saved = await send(ada, 'POST', path, { sha256: await put(ada, covered), thumbSha256: await put(ada, small) });
	assert.equal(saved.status, 200, await saved.text());
	sql(`UPDATE item SET status = 'published', record_access = 'public', file_access = 'public' WHERE id = '${picture.id}'`);
	const bytes = async (person) => Buffer.from(await (await person.get(`/file/${picture.file}/x`)).arrayBuffer());
	assert.deepEqual(await bytes(visitor), covered);
	assert.deepEqual(await bytes(ada), open, 'stewards still have the original');
	await ada.signIn('confirm');
	assert.equal((await send(ada, 'PUT', path)).status, 409, 'not by the steward who drew the covers');
	sql(`UPDATE session SET verified_at = 0`);
	assert.equal((await send(bo, 'PUT', path)).status, 403, 'only with a passkey');
	await bo.signIn('confirm');
	const gone = await send(bo, 'PUT', path);
	assert.equal(gone.status, 200, await gone.text());
	assert.deepEqual(await bytes(ada), covered);
	assert.deepEqual(sql(`SELECT sha256 FROM blob WHERE sha256 = '${original}'`), []);
	sql(`UPDATE item SET status = 'withdrawn' WHERE id = '${picture.id}'`);
});

test('use: somebody asks, gets an answer on a private page, and the files only while it holds', async () => {
	const ask = { kind: 'use', item: item.accession, purpose: 'book', where: 'A book about mills', sold: 'yes', body: 'May I print it?' };
	assert.equal((await visitor.form('/ask', ask)).type, 'failure', 'a name is needed for this one');
	const sent = await visitor.form('/ask', { ...ask, name: 'Wren Writer' });
	assert.equal(sent.type, 'redirect', JSON.stringify(sent.result));
	const mine = sent.result.location;
	assert.match((await visitor.text(mine)).body, /noindex/);
	assert.equal(await code(`${mine}x`), 404);
	assert.equal(await code(`${mine}/file/${item.file}`), 404, 'nothing before the answer');
	const [request] = sql("SELECT id FROM request WHERE name = 'Wren Writer'");
	const desk = `/desk/requests/${request.id}`;
	assert.equal((await ada.form(`${desk}?/answer`, { answer: 'no' })).type, 'failure', 'a no comes with a sentence');
	ok(await ada.form(`${desk}?/answer`, { answer: 'yes', words: 'With pleasure.', credit: 'From the Test Archive', original: 'on', ends_at: new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10) }));
	assert.equal((await bo.form(`${desk}?/answer`, { answer: 'no', words: 'x' })).type, 'failure');
	const answer = await visitor.text(mine);
	assert.match(answer.body, /With pleasure/);
	assert.match(answer.body, /From the Test Archive/);
	const file = await visitor.get(`${mine}/file/${item.file}`);
	assert.equal(file.status, 200);
	assert.match(file.headers.get('cache-control'), /no-store/);
	const [other] = sql(`SELECT id FROM file WHERE item_id != '${item.id}' AND role = 'original' LIMIT 1`);
	assert.equal(await code(`${mine}/file/${other.id}`), 404, 'this item and no other');
	const [permit] = sql(`SELECT id FROM permit WHERE request_id = '${request.id}'`);
	ok(await ada.form('/desk/rights?/takeBack', { collection: HARBOR, permit: permit.id }));
	assert.equal(await code(`${mine}/file/${item.file}`), 404);
});

test('use: a yes never goes past a promise made to somebody else', async () => {
	const sent = await visitor.form('/ask', { kind: 'use', item: item.accession, purpose: 'book', body: 'And this?', name: 'Second Writer' });
	const mine = sent.result.location;
	const [request] = sql("SELECT id FROM request WHERE name = 'Second Writer'");
	ok(await ada.form(`/desk/requests/${request.id}?/answer`, { answer: 'yes', words: 'Yes.', original: 'on' }));
	const file = `${mine}/file/${item.file}`;
	const given = async () => { const answer = await visitor.get(file); return answer.status === 200 ? sha256(Buffer.from(await answer.arrayBuffer())) : answer.status; };
	const [{ sha256: whole }] = sql(`SELECT sha256 FROM file WHERE id = '${item.file}'`);
	assert.equal(await given(), whole);
	const [before] = sql(`SELECT record_access, sealed_until, open_until FROM item WHERE id = '${item.id}'`);
	const value = (one) => (one === null ? 'NULL' : typeof one === 'number' ? one : `'${one}'`);
	for (const [column, closed] of [['open_until', 1], ['sealed_until', Date.now() + 5 * DAY], ['record_access', 'stewards'], ['status', 'withdrawn']]) {
		sql(`UPDATE item SET ${column} = ${value(closed)} WHERE id = '${item.id}'`);
		assert.equal(await given(), 404, column);
		assert.doesNotMatch((await visitor.text(mine)).body, new RegExp(item.file), `${column}: not listed either`);
		sql(`UPDATE item SET ${column} = ${value(column === 'status' ? 'published' : before[column])} WHERE id = '${item.id}'`);
	}
	assert.equal(await given(), whole);
	// Private lines in a recording, and a covered picture: the copy without them, or nothing.
	sql(`INSERT INTO cue (id, item_id, file_id, start_ms, end_ms, speaker, body, restricted) VALUES ('privateline', '${item.id}', '${item.file}', 0, 9, '', 'x', 1)`);
	assert.equal(await given(), 404, 'private lines');
	const [copy] = sql(`SELECT sha256 FROM blob WHERE sha256 != '${whole}' LIMIT 1`);
	sql(`INSERT INTO access_copy (file_id, sha256, name, created_at) VALUES ('${item.file}', '${copy.sha256}', 'covered.jpg', 1)`);
	assert.equal(await given(), copy.sha256, 'the copy with covers');
	sql(`DELETE FROM access_copy WHERE file_id = '${item.file}'`);
	sql("DELETE FROM cue WHERE id = 'privateline'");
	// Something sent for the group only.
	const [gathering] = sql(`SELECT id FROM gathering WHERE collection_id = '${HARBOR}' LIMIT 1`);
	sql(`INSERT INTO contribution (id, gathering_id, receipt_hash, widest, created_at) VALUES ('grouponly', '${gathering.id}', 'grouponly', 'group', 1)`);
	sql(`INSERT INTO gathering_item (gathering_id, item_id, sort, contribution_id) VALUES ('${gathering.id}', '${item.id}', 98, 'grouponly')`);
	assert.equal(await given(), 404, 'sent for the group');
	const third = await visitor.form('/ask', { kind: 'use', item: item.accession, purpose: 'book', body: 'Once more?', name: 'Third Writer' });
	assert.equal(third.type, 'redirect');
	const [again] = sql("SELECT id FROM request WHERE name = 'Third Writer'");
	assert.doesNotMatch((await ada.text(`/desk/requests/${again.id}`)).body, /name="original"/);
	assert.equal((await ada.form(`/desk/requests/${again.id}?/answer`, { answer: 'yes', words: 'Yes.', original: 'on' })).type, 'failure');
	ok(await ada.form(`/desk/requests/${again.id}?/answer`, { answer: 'yes', words: 'Yes.' }));
	sql("DELETE FROM gathering_item WHERE contribution_id = 'grouponly'");
	sql("DELETE FROM contribution WHERE id = 'grouponly'");
	assert.equal(await given(), whole);
});

test('rights: an owner writes, and the files close until they agree', async () => {
	const sent = await visitor.form('/ask', { kind: 'rights', item: item.accession, name: 'Heir Alder', contact: 'heir@example.org', wish: 'talk', body: 'This is my grandmother’s.' });
	ok(sent);
	const [request] = sql("SELECT id FROM request WHERE name = 'Heir Alder'");
	const moved = await ada.form(`/desk/requests/${request.id}?/owner`);
	assert.equal(moved.type, 'redirect', JSON.stringify(moved.result));
	assert.equal(await code(`/file/${item.file}/x`), 404);
	const { body, status } = await visitor.text(`/i/${item.accession}`);
	assert.equal(status, 200, 'the record stays');
	assert.doesNotMatch(body, /with permission from its owner|Heir Alder/);
});

test('citing: every format names the item, and hidden items have none', async () => {
	for (const [format, words] of [['ris', /^TY  - /m], ['bib', /^@/m], ['json', /"title"/]]) {
		const response = await visitor.text(`/i/${item.accession}/cite/${format}`);
		assert.equal(response.status, 200, format);
		assert.match(response.body, words);
		assert.ok(response.body.includes(item.accession), format);
		for (const hidden of ['HS-0090', 'HS-0091', 'HS-9999']) assert.equal(await code(`/i/${hidden}/cite/${format}`), 404);
	}
	assert.equal(await code(`/i/${item.accession}/cite/exe`), 404);
	const using = await visitor.text('/c/harbor-street-mill/using');
	assert.equal(using.status, 200);
});

test('rights: only stewards read the letters and the names', async () => {
	const [permission] = sql('SELECT id FROM permission LIMIT 1');
	for (const path of ['/desk/rights', `/desk/rights/${permission.id}`, `/desk/rights/${permission.id}/letter`, '/desk/add/elsewhere']) assert.notEqual(await code(path), 200, path);
	const response = await fetch(`${ORIGIN}/desk/rights/${permission.id}`, { headers: visitor.headers({}), redirect: 'manual' });
	assert.doesNotMatch(await response.text(), /OWNER-NAME|SECRET-CONTACT/);
});
