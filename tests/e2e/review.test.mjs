// What a second steward approves is what they read, and a quote does not go on
// publishing words that were made private after somebody quoted them.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, member, sql } from '../support/helpers.mjs';

const YES = { rights: 'on', people: 'on', harm: 'on', accuracy: 'on' };
const CHANGED = 'This changed after you opened it. Read it again before you approve it.';
const visitor = anonymous();
const path = '/c/harbor-street-mill/stories/read-before-approving';
let ada;
let bo;
let page;

const save = (person, blocks) => person.form(`${page}?/save`, { title: 'Read before approving', slug: 'read-before-approving', access: 'public', blocks: JSON.stringify(blocks) });
const version = async (person) => (await person.text(page)).body.match(/name="seen" value="(\d+)"/)?.[1];

test('people: two stewards and a story', async () => {
	const steward = { roles: [{ collectionId: HARBOR, role: 'steward' }] };
	ada = await member('Ada Reviewer', steward);
	bo = await member('Bo Reviewer', steward);
	const made = await ada.form('/desk/stories?/create', { collection: HARBOR, title: 'Read before approving' });
	assert.equal(made.type, 'redirect', JSON.stringify(made.result));
	page = `/desk/stories/${made.result.location.split('/').pop()}`;
	assert.equal((await save(ada, [{ kind: 'text', body: 'The first words.' }])).type, 'success');
	assert.equal((await ada.form(`${page}?/submit`, YES)).type, 'success');
});

test('review: approving from a page opened before a change publishes nothing, and shows the change', async () => {
	const opened = await version(bo);
	assert.ok(opened, 'the approve button says which version is on the page');
	assert.equal((await save(ada, [{ kind: 'text', body: 'Words nobody else has read.' }])).type, 'success');

	// As a browser sends it: the answer is the whole page.
	const answer = await fetch(`${ORIGIN}${page}?/approve`, {
		method: 'POST',
		headers: bo.headers({ 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN, accept: 'text/html' }),
		body: new URLSearchParams({ seen: opened }),
		redirect: 'manual'
	});
	const body = await answer.text();
	assert.ok(body.includes(CHANGED), body.slice(0, 300));
	assert.ok(body.includes('Words nobody else has read.'));
	assert.equal((await visitor.text(path)).status, 404);

	const silent = await bo.form(`${page}?/approve`);
	assert.equal(silent.value?.problem, CHANGED, 'a form that does not say is refused');
	assert.equal((await visitor.text(path)).status, 404);

	assert.equal((await bo.approve(page)).type, 'success');
	assert.match((await visitor.text(path)).body, /Words nobody else has read\./);
});

test('quotes: a story loses a quote when its words become private, and the Desk says why', async () => {
	const [cue] = sql(`SELECT cue.id, cue.body, item.accession FROM cue JOIN item ON item.id = cue.item_id JOIN file ON file.id = cue.file_id
		WHERE item.collection_id = '${HARBOR}' AND item.status = 'published' AND item.record_access = 'public' AND item.file_access = 'public' AND item.sealed_until IS NULL
			AND cue.restricted = 0 AND file.text_source <> 'machine' AND length(cue.body) > 40 ORDER BY cue.start_ms LIMIT 1`);
	assert.ok(cue, 'the sample has an interview anyone can read');
	const quoted = cue.body.split(' ').slice(0, 6).join(' ');
	assert.equal((await save(ada, [{ kind: 'text', body: 'Opening.' }, { kind: 'quote', body: quoted, accession: cue.accession }])).type, 'success');
	assert.equal((await bo.approve(page)).type, 'success');
	const marks = async () => (await visitor.text(path)).body.includes('<blockquote');
	assert.equal(await marks(), true);
	assert.doesNotMatch((await ada.text(page)).body, /What visitors will not see/);
	sql(`UPDATE cue SET restricted = 1 WHERE id = '${cue.id}'`);
	try {
		assert.equal(await marks(), false);
		assert.match((await ada.text(page)).body, /repeats words from a part of the interview that is kept private/);
	} finally {
		sql(`UPDATE cue SET restricted = 0 WHERE id = '${cue.id}'`);
	}
});
