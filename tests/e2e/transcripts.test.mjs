// Draft transcripts, checking them, and the list of interviews.
//
// Speech recognition here is tests/support/speech, a stand-in that answers the
// way Workers AI documents its answer. The real model is never called.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { toWav } from '../../src/lib/shared/draft.ts';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';

const recording = readFileSync(new URL('../../scripts/fixtures/sample-interview.m4a', import.meta.url));
const YES = { rights: 'on', people: 'on', harm: 'on', accuracy: 'on' };
const visitor = anonymous();
let ada;
let ben;
let cal;

before(async () => {
	ada = await steward('Ada Transcripts');
	ben = await steward('Ben Transcripts');
	cal = await member('Cal Transcripts', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
});

/** A piece of sound of an exact length. The first sample tells the stand-in what to do. */
function piece(ms, sign = 1000) {
	const samples = new Float32Array(ms * 16).fill(0.1);
	const wav = toWav(samples);
	new DataView(wav).setInt16(44, sign, true);
	return wav;
}

async function send(person, file, start, end, sound = piece(end - start)) {
	const response = await fetch(`${ORIGIN}/desk/api/transcripts/${file}/piece?start=${start}&end=${end}`, {
		method: 'POST',
		headers: person.headers({ origin: ORIGIN, 'content-type': 'audio/wav' }),
		body: sound
	});
	return { status: response.status, data: await response.json().catch(() => ({})) };
}

async function save(person, file, body) {
	const response = await fetch(`${ORIGIN}/desk/api/transcripts/${file}`, {
		method: 'PUT',
		headers: person.headers({ origin: ORIGIN, 'content-type': 'application/json' }),
		body: JSON.stringify({ lines: [], removed: [], ...body })
	});
	return { status: response.status, data: await response.json().catch(() => ({})) };
}

const step = (person, file, body) => person.json(`/desk/api/transcripts/${file}`, body);

async function interview(narrator, extra = {}, person = ada) {
	const hash = sha256(recording);
	await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=audio%2Fmp4&step=single`, { method: 'PUT', headers: person.headers({ origin: ORIGIN, 'content-type': 'audio/mp4' }), body: recording });
	const result = await person.json('/desk/api/interviews', { collectionId: HARBOR, narrator, interviewer: 'Ada', recorded_on: '2026-11-02', consent_method: 'recorded', duration_ms: 120000, file: { sha256: hash, name: 'x.m4a' }, ...extra });
	assert.equal(result.status, 200, JSON.stringify(result.data));
	const [{ id: file }] = sql(`SELECT id FROM file WHERE item_id = '${result.data.id}'`);
	return { id: result.data.id, accession: result.data.accession, file };
}

async function reviewLink(id) {
	const made = await ada.form(`/desk/items/${id}/interview?/reviewLink`);
	return made.value.link.split('/narrator/')[1];
}

const cues = (file) => sql(`SELECT id, start_ms, end_ms, speaker, body, restricted FROM cue WHERE file_id = '${file}' ORDER BY start_ms`);
const fileRow = (file) => sql(`SELECT * FROM file WHERE id = '${file}'`)[0];
const setting = (on) => ada.form('/desk/settings?/transcripts', { collection: HARBOR, ...(on ? { machine_transcripts: 'on' } : {}) });

test('drafts: all three switches are off to begin with, and each one is enforced', async () => {
	const nora = await interview('Nora Unasked');
	assert.equal(sql(`SELECT machine_transcripts AS m FROM collection WHERE id = '${HARBOR}'`)[0].m, 0);
	const off = await step(ada, nora.file, { step: 'start' });
	assert.equal(off.status, 403);
	assert.match(off.data.message, /does not use software/);

	await setting(true);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM event WHERE action = 'collection.software_drafts_turned_on'`)[0].n, 1, 'turning it on is in the history');
	const unasked = await step(ada, nora.file, { step: 'start' });
	assert.equal(unasked.status, 403, 'no answer means no');
	assert.match(unasked.data.message, /has not said yes/);
	assert.equal((await send(ada, nora.file, 0, 30000)).status, 403);

	const refused = await interview('Nell Refused', { machine_transcript: 'no' });
	assert.match((await step(ada, refused.file, { step: 'start' })).data.message, /said no/);

	const agreed = await interview('Nat Agreed', { machine_transcript: 'yes' }, cal);
	assert.equal((await step(cal, agreed.file, { step: 'start' })).status, 403, 'a contributor cannot ask for a draft of their own interview');
	assert.equal((await step(ada, agreed.file, { step: 'answer', yes: true })).status, 400, 'passing on a yes needs a note of how it was given');
	assert.equal((await step(visitor, agreed.file, { step: 'start' })).status, 303, 'visitors are sent to sign in');
	assert.equal(cues(nora.file).length + cues(refused.file).length + cues(agreed.file).length, 0);
});

test('drafts: a draft is written piece by piece, picks up where it stopped, and is never added twice', async () => {
	const item = await interview('Dora Draft', { machine_transcript: 'yes' });
	const began = await step(ada, item.file, { step: 'start' });
	assert.deepEqual(began.data, { drafted_ms: 0, skip: [] });
	const first = await send(ada, item.file, 0, 40000);
	assert.equal(first.status, 200, JSON.stringify(first.data));
	assert.equal(first.data.lines.length, 2);
	assert.equal((await send(ada, item.file, 0, 40000)).status, 409, 'the same piece again changes nothing');
	assert.equal((await ada.get(`/desk/api/transcripts/${item.file}`).then((r) => r.json())).drafted_ms, 40000);
	assert.equal((await send(ada, item.file, 40000, 80000, piece(35000))).status, 400, 'sound must be as long as it says');
	assert.equal((await send(ada, item.file, 40000, 80000, piece(40000, 222))).status, 503, 'a busy model can be tried again');
	const used = await send(ada, item.file, 40000, 80000, piece(40000, 111));
	assert.equal(used.status, 429);
	assert.match(used.data.message, /used up/);
	const resumed = await step(ada, item.file, { step: 'start' });
	assert.equal(resumed.data.drafted_ms, 40000, 'it carries on, and keeps what it had');
	assert.equal((await send(ada, item.file, 40000, 80000)).status, 200);
	const lines = cues(item.file);
	assert.deepEqual(lines.map((line) => line.start_ms), [0, 20000, 40000, 60000]);
	await step(ada, item.file, { step: 'finish', duration_ms: 120000 });
	const row = fileRow(item.file);
	assert.deepEqual([row.text_source, row.text_checked_at, row.text_drafted_ms], ['machine', null, 120000]);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM event WHERE target_id = '${item.id}' AND action LIKE 'interview.software_draft_%'`)[0].n, 2);
});

test('drafts: until a steward has checked it, a draft reaches nobody outside', async () => {
	const item = await interview('Uma Unchecked', { machine_transcript: 'yes' });
	await step(ada, item.file, { step: 'start' });
	await send(ada, item.file, 0, 40000);
	await step(ada, item.file, { step: 'finish', duration_ms: 120000 });
	const token = await reviewLink(item.id);
	const theirs = await visitor.text(`/narrator/${token}`);
	assert.match(theirs.body, /nobody has checked them yet/, 'the narrator is told');
	assert.match(theirs.body, /MACHINEWORD/);
	assert.match(theirs.body, /May a computer program/);
	await visitor.form(`/narrator/${token}?/approve`, { listen: 'public', search: 'on' });
	assert.equal(cues(item.file).length, 2, 'approving the interview does not change the answer about software');
	await ada.form(`/desk/items/${item.id}?/access`, { record_access: 'public', file_access: 'public' });
	await ada.form(`/desk/items/${item.id}?/submit`, YES);
	assert.equal((await ben.form(`/desk/items/${item.id}?/approve`)).type, 'success');

	const story = 'teststory000000000001';
	sql(`INSERT INTO story (id, collection_id, slug, title, access, status, created_at, updated_at) VALUES ('${story}', '${HARBOR}', 'machine-story', 'Machine story', 'public', 'published', 0, 0)`);
	sql(`INSERT INTO story_block (id, story_id, sort, kind, body, item_id, at) VALUES ('testblock000000000001', '${story}', 0, 'quote', 'We lived on MACHINEWORD Row.', '${item.id}', 3)`);

	const places = [`/i/${item.accession}`, `/i/${item.accession}/captions/${item.file}`, `/i/${item.accession}/text`, '/search?q=MACHINEWORD', '/c/harbor-street-mill/stories/machine-story', '/c/harbor-street-mill/catalog.csv', '/oai?verb=ListRecords&metadataPrefix=oai_dc'];
	const spoken = (body) => body.replace(/value="MACHINEWORD"|q=MACHINEWORD|“MACHINEWORD”|"MACHINEWORD"/g, '').includes('lived on MACHINEWORD');
	for (const path of places) {
		for (const person of [visitor, ada]) {
			const page = await person.text(path);
			assert.ok(!spoken(page.body), `${path} shows an unchecked draft`);
		}
	}
	assert.equal((await visitor.get(`/file/${item.file}/x`)).status, 200, 'the recording itself is open');
	assert.equal(sql(`SELECT COUNT(*) AS n FROM search WHERE item_id = '${item.id}' AND scope = 'cue'`)[0].n, 0);

	// Pasting the draft back in is not a way around checking it.
	await ada.form(`/desk/items/${item.id}/interview?/transcript`, { file: item.file, text: '[0:00] We lived on MACHINEWORD Row.' });
	assert.equal(fileRow(item.file).text_source, 'machine');
	assert.ok(!spoken((await visitor.text(`/i/${item.accession}`)).body));

	assert.equal((await step(cal, item.file, { step: 'check' })).status, 404);
	const checked = await step(ada, item.file, { step: 'check' });
	assert.equal(checked.status, 200, JSON.stringify(checked.data));
	assert.equal(checked.data.movedToReview, true, 'words that are new to visitors need a second steward');
	assert.equal((await visitor.get(`/i/${item.accession}`)).status, 404);
	await ben.form(`/desk/items/${item.id}?/approve`);
	assert.match((await visitor.text(`/i/${item.accession}`)).body, /MACHINEWORD/);
	assert.match((await visitor.text(`/i/${item.accession}/captions/${item.file}`)).body, /MACHINEWORD/);
	assert.match((await visitor.text('/c/harbor-street-mill/stories/machine-story')).body, /MACHINEWORD/);
	assert.doesNotMatch((await visitor.text(`/narrator/${token}`)).body, /nobody has checked them yet/);

	await step(ada, item.file, { step: 'uncheck' });
	assert.ok(!spoken((await visitor.text(`/i/${item.accession}`)).body), 'saying it still needs checking takes it down at once');
});

test('drafts: a stretch the narrator marked private is never sent', async () => {
	const item = await interview('Pia Private', { machine_transcript: 'yes' });
	await ada.form(`/desk/items/${item.id}/interview?/transcript`, { file: item.file, text: '[0:00] Before.\n[0:30] PIASECRET words.\n[0:45] After.' });
	const token = await reviewLink(item.id);
	const secret = cues(item.file)[1];
	await visitor.form(`/narrator/${token}?/approve`, { listen: 'public', search: 'on', private: secret.id });
	assert.equal((await step(ada, item.file, { step: 'start' })).status, 409, 'a transcript somebody wrote is never overwritten');
	sql(`DELETE FROM cue WHERE file_id = '${item.file}'`);
	const began = await step(ada, item.file, { step: 'start' });
	assert.deepEqual(began.data.skip, [[30000, 45000]]);
	assert.equal((await send(ada, item.file, 0, 40000)).status, 403, 'a piece that touches it is refused');
	assert.equal((await send(ada, item.file, 0, 29000)).status, 200);
	assert.equal((await send(ada, item.file, 46000, 80000)).status, 200);
	assert.ok(cues(item.file).every((line) => line.end_ms <= 30000 || line.start_ms >= 45000));
});

test('drafts: when the narrator says no, unchecked words go at once, even while more are being written', async () => {
	const item = await interview('Nina Changed', { machine_transcript: 'yes' });
	await step(ada, item.file, { step: 'start' });
	await send(ada, item.file, 0, 40000);
	const [first] = cues(item.file);
	await save(ada, item.file, { source: 'machine', lines: [{ ...first, restricted: true }] });
	const token = await reviewLink(item.id);
	const slow = send(ada, item.file, 40000, 80000, piece(40000, 333));
	await new Promise((resolve) => setTimeout(resolve, 500));
	const said = await visitor.form(`/narrator/${token}?/machine`, { machine: 'no' });
	assert.equal(said.type, 'success', JSON.stringify(said.result));
	assert.equal((await slow).status, 403, 'words that arrive after a no are not kept');
	const left = cues(item.file);
	assert.deepEqual(left.map((line) => [line.body, line.restricted]), [['', 1]], 'a private mark stays, so that part is still not heard, and its words go');
	assert.equal(fileRow(item.file).text_source, '');
	assert.equal(sql(`SELECT COUNT(*) AS n FROM cue WHERE body LIKE '%MACHINEWORD%' AND file_id = '${item.file}'`)[0].n, 0);
	const late = await save(ada, item.file, { source: 'machine', lines: [{ id: 'lateline00000001', start_ms: 0, end_ms: 9, body: 'MACHINEWORD', speaker: '', restricted: false, added: true }] });
	assert.equal(late.status, 409, 'and an open editor cannot put them back');

	const over = await step(ada, item.file, { step: 'answer', yes: true, note: 'They told me' });
	assert.equal(over.status, 403, 'a steward cannot change a no that came from the narrator');
	const newer = await ada.signIn('confirm').then(() => reviewLink(item.id));
	const forged = await visitor.form(`/narrator/${newer}?/machine`, { machine: 'yes' });
	assert.equal(forged.type, 'failure', 'nor can a newer link');
	assert.equal((await step(ada, item.file, { step: 'start' })).status, 403);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM event WHERE target_id = '${item.id}' AND action = 'interview.software_draft_refused'`)[0].n, 1);
});

test('checking: edits save as they are made, and private lines are honoured', async () => {
	const item = await interview('Eve Edits');
	const made = await save(ada, item.file, { source: '', lines: [{ id: 'evelineone000001', start_ms: 0, end_ms: 5000, speaker: 'Eve', body: 'I was born on the row.', restricted: false, added: true }, { id: 'evelinetwo000001', start_ms: 5000, end_ms: 9000, speaker: 'Eve', body: 'EVESECRET here.', restricted: true, added: true }] });
	assert.equal(made.status, 200, JSON.stringify(made.data));
	assert.equal(made.data.source, 'typed');
	assert.equal(fileRow(item.file).text_source, 'typed', 'a transcript can be typed from nothing');
	const [one] = cues(item.file);
	await save(ada, item.file, { source: 'typed', lines: [{ ...one, restricted: false, body: 'I was born on Canal Row.' }], checked_ms: 5000 });
	assert.equal(cues(item.file)[0].body, 'I was born on Canal Row.');
	assert.equal(fileRow(item.file).text_checked_ms, 5000);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM event WHERE target_id = '${item.id}' AND action = 'interview.transcript_edited'`)[0].n, 1, 'one sitting is one entry in the history');
	assert.equal((await save(ada, item.file, { source: 'typed', lines: [{ ...one, id: 'nosuchline000001' }] })).status, 409);
	assert.equal((await save(cal, item.file, { source: 'typed', removed: [one.id] })).status, 404, 'other people cannot edit it');

	const token = await reviewLink(item.id);
	await visitor.form(`/narrator/${token}?/approve`, { listen: 'public', search: 'on', private: 'evelinetwo000001' });
	const [, two] = cues(item.file);
	const opened = await save(ada, item.file, { source: 'typed', lines: [{ ...two, restricted: false, start_ms: 5500 }] });
	assert.deepEqual(opened.data.locked, ['evelinetwo000001']);
	assert.equal(cues(item.file)[1].restricted, 1, 'a line the narrator closed cannot be opened');

	await ada.form(`/desk/items/${item.id}?/access`, { record_access: 'public', file_access: 'public' });
	await ada.form(`/desk/items/${item.id}?/submit`, YES);
	await ben.form(`/desk/items/${item.id}?/approve`);
	assert.match((await visitor.text(`/i/${item.accession}`)).body, /born on Canal Row/, 'a transcript a person wrote is shown as before');
	const closed = await save(ada, item.file, { source: 'typed', lines: [{ ...cues(item.file)[0], restricted: true }] });
	assert.equal(closed.data.movedToReview, false, 'hiding a line never waits');
	assert.doesNotMatch((await visitor.text(`/i/${item.accession}`)).body, /born on Canal Row/);
	const words = await save(ada, item.file, { source: 'typed', lines: [{ ...cues(item.file)[0], restricted: true, body: 'New words.' }] });
	assert.equal(words.data.movedToReview, true, 'new words go back for review');
});

test('interviews: the list says where each one stands, and names stay with stewards', async () => {
	const page = await ada.text(`/desk/interviews?c=${HARBOR}`);
	assert.equal(page.status, 200);
	for (const words of [/Dora Draft/, /Check the draft transcript/, /Hours recorded/, /Approve it for publishing/]) assert.match(page.body, words);
	assert.match(page.body, /href="\/desk\/interviews"/, 'it is in the desk navigation');
	assert.doesNotMatch((await ada.text(`/desk/interviews?c=${HARBOR}&waiting=second`)).body, /Dora Draft/);
	assert.equal((await cal.get('/desk/interviews')).status, 303, 'contributors do not see the list');
	const csv = await ada.text(`/desk/interviews/list.csv?c=${HARBOR}`);
	assert.match(csv.response.headers.get('content-type'), /text\/csv/);
	assert.match(csv.body, /"Dora Draft"/);
	assert.match(csv.body, /"Hours recorded","\d+\.\d"/);
	const plain = await ada.text(`/desk/interviews/list.csv?c=${HARBOR}&names=0`);
	assert.doesNotMatch(plain.body, /Dora Draft|Lena Sayles/);
	assert.equal((await cal.get(`/desk/interviews/list.csv?c=${HARBOR}`)).status, 404);
	assert.equal((await visitor.get(`/desk/interviews/list.csv?c=${HARBOR}`)).status, 303);
});

test('drafts: turning the setting off stops everything', async () => {
	const item = await interview('Zed Last', { machine_transcript: 'yes' });
	await step(ada, item.file, { step: 'start' });
	await setting(false);
	assert.equal((await send(ada, item.file, 0, 30000)).status, 403);
	assert.equal(cues(item.file).length, 0);
});
