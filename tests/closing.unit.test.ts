// What was private stays private, however it is moved, and what a second steward
// or a fresh passkey is asked for cannot be stepped around.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ANONYMOUS, type Viewer } from '../src/lib/server/access.ts';
import { createInvite } from '../src/lib/server/auth.ts';
import { addImportFiles, fillRows, undoOutlook, undoSome, type ImportRow } from '../src/lib/server/imports.ts';
import { loadPublicCues, readTerms, replaceTranscript } from '../src/lib/server/interviews.ts';
import { withdrawItem, type ItemRow } from '../src/lib/server/items.ts';
import { settleDates } from '../src/lib/server/jobs.ts';
import { answerOai } from '../src/lib/server/oai.ts';
import { checkTranscript, draftPiece, saveLines, type LineEdit, type Work } from '../src/lib/server/transcripts.ts';
import { RATE, toWav } from '../src/lib/shared/draft.ts';
import { GET as download } from '../src/routes/desk/import/download/+server.ts';
import { POST as importStep } from '../src/routes/desk/api/import/+server.ts';
import { actions as findingActions } from '../src/routes/desk/findings/[id]/+page.server.ts';
import { actions as interviewActions } from '../src/routes/desk/items/[id]/interview/+page.server.ts';
import { actions as nameActions } from '../src/routes/desk/names/[id]/+page.server.ts';
import { actions as peopleActions } from '../src/routes/desk/people/+page.server.ts';
import { POST as join } from '../src/routes/auth/join/+server.ts';
import { load as itemPage } from '../src/routes/i/[accession]/+page.server.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';

const person = (memberId: string, ...steward: string[]): Viewer => ({ ...ANONYMOUS, memberId, name: memberId, steward });
const ana = person('ana', 'mill');
const ben = person('ben', 'mill');
const SECRET = 'We never told anyone what happened to the baby';
const CHANGED = 'This changed after you opened it. Read it again before you approve it.';

/** An interview on show, whose narrator kept the stretch from 10 to 20 seconds to themselves. */
function world(status = 'published') {
	const { db, add, sqlite } = database();
	add('collection', { id: 'mill', slug: 'mill', prefix: 'HS', title: 'The Mill', second_review: 1, listed: 1, machine_transcripts: 1, features: '["names","findings"]' });
	add('collection', { id: 'port', slug: 'port', prefix: 'PT', title: 'The Port', second_review: 1 });
	for (const id of ['ana', 'ben', 'cal']) add('member', { id, name: id });
	add('circle', { id: 'kin', collection_id: 'mill', name: 'Kin' });
	add('item', { id: 'item', collection_id: 'mill', accession: 'HS-0001', title: 'Lena', kind: 'oral-history', status, submitted_by: 'ana', record_access: 'public', file_access: 'public', updated_at: 5, language: 'en' });
	add('blob', { sha256: 'sha', size: 1, mime: 'audio/mp4' });
	add('file', { id: 'file', item_id: 'item', sha256: 'sha', name: 'a.m4a', text_source: 'typed' });
	add('interview', { item_id: 'item', narrator: 'Lena', terms: '{"private_ranges":[[10000,20000]],"machine_transcript":true}', review_status: 'approved' });
	const cue = (id: string, start: number, end: number, body: string, restricted = 0) => add('cue', { id, item_id: 'item', file_id: 'file', start_ms: start, end_ms: end, body, restricted });
	cue('opencue1', 0, 10000, 'We lived by the gate');
	cue('secretcue', 10000, 20000, SECRET, 1);
	cue('opencue2', 20000, 30000, 'Then we moved to town');
	const row = (table: string, id = table, key = 'id') => sqlite.prepare(`SELECT * FROM ${table} WHERE ${key} = ?`).get(id) as Record<string, any>;
	const work = (viewer = ana) => ({ viewer, item: row('item'), interview: row('interview', 'item', 'item_id'), file: row('file'), steward: true }) as unknown as Work;
	const shown = async () => (await loadPublicCues(db, 'item')).map((line) => line.body).filter(Boolean).join(' / ');
	return { db: db as D1Database, add, sqlite, row, work, shown };
}
type World = ReturnType<typeof world>;

const line = (id: string, start_ms: number, end_ms: number, body: string, added = false): LineEdit => ({ id, start_ms, end_ms, speaker: '', body, restricted: false, added });
const save = (w: World, lines: LineEdit[], removed: string[] = []) => saveLines(w.db, w.work(), { source: w.row('file').text_source, lines, removed });

test('narrator’s lines: moved, split, merged or retyped, they stay private', async () => {
	const ways: [string, LineEdit[][], string[][]][] = [
		['moved', [[line('secretcue', 40000, 50000, SECRET)]], [[]]],
		['moved, then opened', [[line('secretcue', 40000, 50000, SECRET)], [line('secretcue', 40000, 50000, SECRET)], [line('secretcue', 60000, 70000, SECRET)]], [[], [], []]],
		['moved and retyped', [[line('secretcue', 40000, 50000, 'Nobody ever knew about the baby')]], [[]]],
		['split past the end', [[line('secretcue', 10000, 15000, 'We never told anyone'), line('newline01', 40000, 50000, 'what happened to the baby', true)]], [[]]],
		['taken out and put back elsewhere', [[line('newline01', 40000, 50000, `Well. ${SECRET}.`, true)]], [['secretcue']]],
		['merged into another line', [[line('opencue2', 20000, 30000, `${SECRET} Then we moved to town`)]], [['secretcue']]],
		['joined, then divided again', [[line('opencue2', 10000, 30000, `${SECRET} Then we moved to town`)], [line('opencue2', 25000, 30000, 'to the baby then we moved to town'), line('newline01', 20000, 25000, 'we never told anyone', true)]], [['secretcue'], []]]
	];
	for (const [how, steps, removals] of ways) {
		const w = world();
		for (const [index, lines] of steps.entries()) await save(w, lines, removals[index]);
		assert.doesNotMatch(await w.shown(), /baby|never told/i, how);
	}
});

test('narrator’s lines: the screen is told they are locked, and other lines are left alone', async () => {
	const w = world();
	const { locked } = await save(w, [line('secretcue', 40000, 50000, SECRET), line('opencue2', 20000, 30000, 'Then we moved to the town')]);
	assert.deepEqual(locked, ['secretcue']);
	assert.equal(await w.shown(), 'We lived by the gate / Then we moved to the town');
	assert.deepEqual(readTerms(w.row('interview', 'item', 'item_id').terms).private_ranges, [[10000, 20000], [40000, 50000]]);
});

test('narrator’s lines: a new transcript with other times keeps the same words private', async () => {
	const w = world();
	await replaceTranscript(w.db, 'item', 'file', [
		{ start_ms: 5000, end_ms: 15000, speaker: '', body: 'We lived by the gate' },
		{ start_ms: 25000, end_ms: 35000, speaker: '', body: SECRET },
		{ start_ms: 35000, end_ms: 45000, speaker: '', body: 'Then we moved to town' }
	], new Set());
	assert.doesNotMatch(await w.shown(), /baby/);
	assert.match(await w.shown(), /Then we moved to town/);
});

test('narrator’s lines: closed at the moment of saving, whatever was read before', async () => {
	const w = world();
	w.sqlite.exec(`UPDATE cue SET restricted = 0; UPDATE interview SET terms = '{}'`);
	const stale = w.work();
	w.sqlite.exec(`UPDATE interview SET terms = '{"private_ranges":[[20000,30000]]}'`);
	await saveLines(w.db, stale, { source: 'typed', lines: [line('opencue2', 20000, 30000, 'Then we moved to the town')], removed: [] });
	assert.doesNotMatch(await w.shown(), /the town/);
});

test('drafts: a stretch closed while its piece is being heard is saved private, and checking looks again', async () => {
	const w = world();
	w.sqlite.exec(`DELETE FROM cue; UPDATE file SET text_source = 'machine', text_drafted_ms = 0; UPDATE interview SET terms = '{"machine_transcript":true}'`);
	const env = {
		AI: {
			run: async () => {
				w.sqlite.exec(`UPDATE interview SET terms = '{"machine_transcript":true,"private_ranges":[[1000,2000]]}'`);
				return { segments: [{ start: 0, end: 1, text: 'Hello there' }, { start: 1, end: 2, text: SECRET }, { start: 2, end: 3, text: 'Goodbye now' }] };
			}
		}
	} as unknown as Env;
	const { lines } = await draftPiece(w.db, env, w.work(), 0, 3000, toWav(new Float32Array(3 * RATE)));
	const saved = () => w.sqlite.prepare('SELECT body, restricted FROM cue ORDER BY start_ms').all().map((cue: any) => cue.restricted);
	assert.deepEqual(saved(), [0, 1, 0]);
	assert.deepEqual(lines.map((one) => one.restricted), [0, 1, 0], 'and the screen is told');

	// Drafts saved before this was put right are looked at again when someone checks them.
	w.sqlite.exec(`UPDATE interview SET terms = '{"machine_transcript":true}'; UPDATE cue SET restricted = 0; UPDATE interview SET terms = '{"private_ranges":[[1000,2000]]}'; INSERT INTO access_copy (file_id, sha256, name, created_at) VALUES ('file', 'sha', 'copy', 1)`);
	assert.deepEqual(saved(), [0, 0, 0]);
	const original = w.db.batch.bind(w.db);
	const during: string[] = [];
	(w.db as any).prepare = ((prepare) => (sql: string) => {
		if (/text_checked_at = \?/.test(sql)) during.push(w.row('item').status);
		return prepare(sql);
	})(w.db.prepare);
	(w.db as any).batch = original;
	await checkTranscript(w.db, w.work(), true);
	assert.deepEqual(saved(), [0, 1, 0]);
	assert.deepEqual(during, ['review'], 'the interview is in review before its words can be read');
	assert.equal(w.row('access_copy', 'file', 'file_id'), undefined, 'a copy that may hold them goes');
});

const act = async (w: World, viewer: Viewer, action: (event: never) => unknown, id: string, fields: Record<string, string | string[]> = {}, more: object = {}) => {
	const form = new FormData();
	for (const [key, value] of Object.entries(fields)) for (const one of [value].flat()) form.append(key, one);
	const event = { params: { id }, url: new URL('http://archive.test/x'), request: new Request('http://archive.test/x', { method: 'POST', body: form }), locals: { db: w.db, env: { DB: w.db }, viewer, sessionVerifiedAt: Date.now(), ...more } };
	return (await action(event as never)) as { status?: number; data?: { problem?: string }; saved?: boolean; movedToReview?: boolean };
};

test('interview page: opening a private line goes back for review before it is written', async () => {
	const w = world();
	w.sqlite.exec(`UPDATE cue SET restricted = 1 WHERE id = 'opencue1'`);
	const found: string[] = [];
	const db = { ...w.db, prepare: (sql: string) => { if (/^UPDATE cue SET restricted/.test(sql)) found.push(w.row('item').status); return w.db.prepare(sql); } };
	const result = await act({ ...w, db: db as D1Database }, ana, interviewActions.privacy as never, 'item', { private: ['secretcue'] });
	assert.equal(result.movedToReview, true);
	assert.deepEqual(found, ['review']);
	assert.equal(w.row('cue', 'opencue1').restricted, 0);
	w.sqlite.exec(`UPDATE item SET status = 'published'`);
	const closing = await act(w, ana, interviewActions.privacy as never, 'item', { private: ['opencue1', 'secretcue'] });
	assert.deepEqual([closing.movedToReview, w.row('item').status, w.row('cue', 'opencue1').restricted], [false, 'published', 1], 'closing one never waits');
});

// ---------------------------------------------------------------- imports

const IMPORT = '0'.repeat(22);
function imported() {
	const w = world();
	w.add('import_batch', { id: IMPORT, collection_id: 'mill', name: 'Sheet', created_by: 'ana', mapping: '{}' });
	for (const id of ['one', 'two', 'three']) w.add('item', { id, collection_id: 'mill', accession: `HS-1${id}`, title: id, import_id: IMPORT, created_at: 5, updated_at: 5 });
	for (const sha of ['scan1', 'scan2']) w.add('blob', { sha256: sha, size: 1, mime: 'image/png' });
	const batch = w.row('import_batch', IMPORT) as ImportRow;
	const env = { DB: w.db, FILES: { delete: async () => {} } } as unknown as Env;
	const step = (body: object, viewer = ana, sessionVerifiedAt = 0) =>
		(async () => importStep({ request: new Request('http://archive.test/x', { method: 'POST', body: JSON.stringify({ importId: IMPORT, ...body }) }), locals: { db: w.db, env, viewer, sessionVerifiedAt } } as never))();
	return { ...w, batch, env, step };
}

test('imports: undoing one and downloading the stewards’ sheet take a fresh passkey', async () => {
	const w = imported();
	const refused = (problem: { status?: number; body?: { message?: string } }) => problem.status === 403 && /passkey/.test(problem.body?.message ?? '');
	await assert.rejects(w.step({ step: 'undo' }), refused);
	assert.ok(w.row('item', 'one'));
	const sheet = async (sessionVerifiedAt: number) => download({ url: new URL('http://archive.test/x?c=mill'), locals: { db: w.db, viewer: ana, sessionVerifiedAt } } as never);
	await assert.rejects(sheet(0), refused);
	assert.equal((await sheet(Date.now())).status, 200);
	assert.equal((await w.step({ step: 'undo' }, ana, Date.now())).status, 200);
	assert.equal(w.row('item', 'one'), undefined);
});

test('imports: undo leaves drafts holding another steward’s scans, and those a printed marker opens', async () => {
	const w = imported();
	await addImportFiles(w.db, ben, w.batch, 'one', [{ sha256: 'scan1', name: 'a.png' }]);
	await addImportFiles(w.db, ana, w.batch, 'two', [{ sha256: 'scan2', name: 'b.png' }]);
	w.add('marker', { code: 'abc', collection_id: 'mill', target_type: 'item', target_id: 'three' });
	const outlook = await undoOutlook(w.db, w.batch, ana);
	assert.deepEqual([outlook.canUndo, outlook.edited, outlook.used], [1, 1, 1]);
	assert.equal((await undoSome(w.env, ana, w.batch)).removed, 1);
	assert.deepEqual(['one', 'two', 'three'].map((id) => Boolean(w.row('item', id))), [true, false, true]);
});

test('imports: an item withdrawn while a sheet fills it stays withdrawn', async () => {
	const w = imported();
	w.sqlite.exec(`UPDATE item SET status = 'published', record_access = 'public' WHERE id = 'one'`);
	let reads = 0;
	const db = { ...w.db, batch: async (statements: D1PreparedStatement[]) => {
		if (++reads === 2) w.sqlite.exec(`UPDATE item SET status = 'withdrawn', updated_at = 9 WHERE id = 'one'`);
		return w.db.batch(statements);
	} };
	await fillRows(db as D1Database, ana, w.batch, [{ n: 1, id: 'one', values: { summary: 'New words' }, subjects: [], fields: {}, files: [] }], true).catch(() => {});
	assert.deepEqual([w.row('item', 'one').status, w.row('item', 'one').summary], ['withdrawn', '']);
});

// ---------------------------------------------------------------- withdrawn, never public

test('withdrawn: only what anyone could once see leaves a marker behind', async () => {
	const w = world('draft');
	const site = { name: 'Archive', contact: '' } as never;
	const ask = () => answerOai(w.db, site, 'http://archive.test', new URLSearchParams('verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:archive.test:HS-0001'));
	const visit = async () => {
		const page = (await itemPage({ locals: { db: w.db, env: { DB: w.db }, viewer: ANONYMOUS, site }, params: { accession: 'HS-0001' }, url: new URL('http://archive.test/i/HS-0001') } as never)) as { withdrawn?: object };
		return Boolean(page.withdrawn);
	};
	const change = (set: string) => w.sqlite.exec(`UPDATE item SET ${set} WHERE id = 'item'`);
	change(`record_access = 'circle', file_access = 'circle'`);
	change(`status = 'published', published_at = 7`);
	change(`status = 'review', record_access = 'public'`);
	await withdrawItem(w.db, ana, w.row('item') as unknown as ItemRow, 'At the family’s request');
	assert.match(await ask(), /idDoesNotExist/);
	await assert.rejects(visit(), (problem: { status?: number }) => problem.status === 404);

	change(`status = 'review'`);
	change(`status = 'published'`);
	await withdrawItem(w.db, ana, w.row('item') as unknown as ItemRow, 'At the family’s request');
	assert.match(await ask(), /status="deleted"/);
	assert.equal(await visit(), true);
});

test('an archive that is updated: past withdrawals show a marker only if they were public, and lines saved open are closed', () => {
	const db = new DatabaseSync(':memory:');
	const migrate = (name: string) => db.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
	for (const name of ['0001_init', '0002_guides_interviews_stories_places', '0003_exhibits_embeds_import']) migrate(name);
	db.exec("INSERT INTO collection (id, slug, title, prefix, created_at) VALUES ('mill', 'mill', 'Mill', 'HS', 1)");
	let seq = 0;
	const item = (id: string, status: string, access: string, published: number | null, opened: { at: number; widened: boolean } | null = null) => {
		db.prepare("INSERT INTO item (id, collection_id, accession, title, status, record_access, published_at, created_at, updated_at) VALUES (?, 'mill', ?, '', ?, ?, ?, 1, 90)").run(id, id, status, access, published);
		if (opened) db.prepare("INSERT INTO event (seq, at, action, target_type, target_id, detail, prev_hash, hash) VALUES (?, ?, 'item.access_changed', 'item', ?, ?, '', '')").run(++seq, opened.at, id, JSON.stringify({ widened: opened.widened }));
	};
	item('live', 'published', 'public', 50);
	item('circle', 'published', 'circle', 50);
	item('draft', 'draft', 'public', null);
	item('was-public', 'withdrawn', 'public', 50, { at: 20, widened: true });
	item('later-sealed', 'withdrawn', 'public', 50, { at: 60, widened: false });
	item('never-public', 'withdrawn', 'public', 50, { at: 60, widened: true });
	item('collected', 'withdrawn', 'public', 50, { at: 60, widened: true });
	db.exec("INSERT INTO harvested (item_id, accession, collection_id) VALUES ('collected', 'collected', 'mill')");
	db.exec("INSERT INTO blob (sha256, size, mime, created_at) VALUES ('sha', 1, 'audio/mp4', 1); INSERT INTO file (id, item_id, sha256, name, created_at) VALUES ('file', 'live', 'sha', 'a', 1)");
	db.exec(`INSERT INTO interview (item_id, narrator, terms, created_at) VALUES ('live', 'Lena', '{"private_ranges":[[10,20]]}', 1)`);
	db.exec("INSERT INTO cue (id, item_id, file_id, start_ms, end_ms, body) VALUES ('open', 'live', 'file', 0, 10, 'a'), ('left-open', 'live', 'file', 15, 25, 'b')");
	migrate('0004_review_revisions');
	migrate('0005_kept_private');
	const marked = db.prepare('SELECT id, public_at FROM item WHERE public_at IS NOT NULL ORDER BY id').all().map((row) => `${row.id} ${row.public_at}`);
	assert.deepEqual(marked, ['collected 50', 'later-sealed 50', 'live 50', 'was-public 50']);
	assert.deepEqual(db.prepare('SELECT id FROM cue WHERE restricted = 1').all().map((row) => row.id), ['left-open']);
});

// ---------------------------------------------------------------- names and findings

test('names and findings: only the version that was read is approved', async () => {
	const w = world();
	w.add('person', { id: 'nell', collection_id: 'mill', name: 'Nell', access: 'public', status: 'review', submitted_by: 'ana' });
	w.add('person_name', { id: 'spelling', person_id: 'nell', name: 'Nel' });
	w.add('mention', { id: 'mention', person_id: 'nell', item_id: 'item' });
	w.add('finding', { id: 'claim', collection_id: 'mill', statement: 'It burned', status: 'review', submitted_by: 'ana' });
	w.add('evidence', { id: 'proof', finding_id: 'claim', item_id: 'item' });
	const cases = [
		{ table: 'person', id: 'nell', actions: nameActions, changes: ["UPDATE person SET summary = 'x'", "INSERT INTO person_name VALUES ('s2', 'nell', 'Nelly', '', '')", "UPDATE person_name SET name = 'Nella'", 'DELETE FROM person_name', "INSERT INTO mention (id, person_id, item_id) VALUES ('m2', 'nell', 'item')", "UPDATE mention SET note = 'x'", 'DELETE FROM mention'] },
		{ table: 'finding', id: 'claim', actions: findingActions, changes: ["UPDATE finding SET statement = 'x'", "INSERT INTO evidence (id, finding_id, item_id) VALUES ('p2', 'claim', 'item')", "UPDATE evidence SET quote = 'x'", 'DELETE FROM evidence'] }
	];
	for (const { table, id, actions, changes } of cases) {
		const approve = (seen: unknown) => act(w, ben, actions.approve as never, id, seen === undefined ? {} : { seen: String(seen) });
		for (const change of changes) {
			const seen = w.row(table, id).revision;
			w.sqlite.exec(change);
			assert.equal((await approve(seen)).data?.problem, CHANGED, change);
			assert.equal(w.row(table, id).status, 'review');
		}
		assert.equal((await approve(undefined)).data?.problem, CHANGED);
		assert.equal((await approve(w.row(table, id).revision)).saved, true);
		assert.equal(w.row(table, id).status, 'published');
	}
	assert.equal(w.row('finding', 'claim').reviewed_by, 'ben');
});

test('names and findings: back in review before new words are written, and nobody approves their own change', async () => {
	const w = world();
	w.add('person', { id: 'nell', collection_id: 'mill', name: 'Nell', access: 'public', status: 'published', submitted_by: 'ana' });
	w.add('person_name', { id: 'spelling', person_id: 'nell', name: 'Nel' });
	w.add('mention', { id: 'mention', person_id: 'nell', item_id: 'item' });
	w.add('finding', { id: 'claim', collection_id: 'mill', statement: 'It burned', status: 'published', submitted_by: 'ana' });
	w.add('evidence', { id: 'proof', finding_id: 'claim', item_id: 'item' });
	const cases: [string, string, never, Record<string, string>, RegExp][] = [
		['person', 'nell', nameActions.save as never, { name: 'Nell Parrish', access: 'public' }, /^UPDATE person SET name/],
		['person', 'nell', nameActions.addSpelling as never, { spelling: 'Nelly' }, /^INSERT INTO person_name/],
		['person', 'nell', nameActions.removeSpelling as never, { id: 'spelling' }, /^DELETE FROM person_name/],
		['person', 'nell', nameActions.addMention as never, { accession: 'HS-0001' }, /^INSERT INTO mention/],
		['person', 'nell', nameActions.removeMention as never, { id: 'mention' }, /^DELETE FROM mention/],
		['finding', 'claim', findingActions.save as never, { statement: 'It was burned', certainty: 'likely' }, /^UPDATE finding SET statement/],
		['finding', 'claim', findingActions.addEvidence as never, { accession: 'HS-0001' }, /^INSERT INTO evidence/],
		['finding', 'claim', findingActions.removeEvidence as never, { id: 'proof' }, /^DELETE FROM evidence/]
	];
	for (const [table, id, action, fields, write] of cases) {
		w.sqlite.exec(`UPDATE ${table} SET status = 'published', submitted_by = 'ana'`);
		let found = '';
		const db = { ...w.db, prepare: (sql: string) => { if (write.test(sql)) found = w.row(table, id).status; return w.db.prepare(sql); } };
		await act({ ...w, db: db as D1Database }, ben, action, id, fields);
		assert.deepEqual([found, w.row(table, id).submitted_by], ['review', 'ben'], String(write));
	}
	// Someone who may be living is closed at once, and not left waiting for a second steward.
	w.sqlite.exec(`UPDATE person SET status = 'published'`);
	await act(w, ben, nameActions.save as never, 'nell', { name: 'Nell', access: 'public', living: 'on' });
	assert.equal(w.row('person', 'nell').status, 'draft');
});

// ---------------------------------------------------------------- sign-in links

test('sign-in links: one made for a smaller account does not open a bigger one', async () => {
	const start = (w: World, token: string, step = 'options') =>
		(async () => join({ request: new Request('http://archive.test/x', { method: 'POST', body: JSON.stringify({ token, step }) }), url: new URL('http://archive.test/x'), locals: { db: w.db, env: {}, site: { name: 'Archive' }, viewer: ANONYMOUS } } as never))();
	const link = async (w: World) => {
		const made = (await act(w, ana, peopleActions.recover as never, '', { collection: 'mill', member: 'cal' })) as { link?: string };
		return made.link!.split('/').pop()!;
	};
	const grown = [
		"INSERT INTO collection_role (collection_id, member_id, role, added_at) VALUES ('port', 'cal', 'contributor', 1)",
		"UPDATE collection_role SET role = 'steward' WHERE member_id = 'cal'",
		"INSERT INTO circle_member (circle_id, member_id, added_at) VALUES ('kin', 'cal', 1)",
		"UPDATE member SET is_owner = 1 WHERE id = 'cal'"
	];
	for (const growth of [null, ...grown]) {
		const w = world();
		w.add('collection_role', { collection_id: 'mill', member_id: 'cal', role: 'contributor' });
		const token = await link(w);
		if (growth) w.sqlite.exec(growth);
		for (const step of growth ? ['options', 'finish'] : ['options']) {
			if (!growth) assert.equal((await start(w, token)).status, 200);
			else await assert.rejects(start(w, token, step), (problem: { status?: number }) => problem.status === 403, growth);
		}
	}
	// Having less than before is no reason to refuse, and neither is a recovery code or the owner's own script.
	const w = world();
	w.add('collection_role', { collection_id: 'mill', member_id: 'cal', role: 'steward' });
	const token = await link(w);
	w.sqlite.exec("UPDATE collection_role SET role = 'contributor' WHERE member_id = 'cal'");
	assert.equal((await start(w, token)).status, 200);
	w.sqlite.exec(grown[0]);
	const { token: own } = await createInvite(w.db, { kind: 'recover', label: '', memberId: 'cal', createdBy: 'cal' });
	assert.equal((await start(w, own)).status, 200);
});

test('dates: the daily work gives a place in time to items that had none, and touches no others', async () => {
	const { db, add, sqlite } = database();
	add('collection', { id: 'mill', slug: 'mill', prefix: 'HS', title: 'The Mill' });
	const item = (id: string, date_text: string, date_sort: number | null) => add('item', { id, collection_id: 'mill', accession: `HS-${id}`, title: id, kind: 'photograph', date_text, date_sort, updated_at: 5 });
	item('1', '1940s', null);
	item('2', 'undated', null);
	item('3', 'the summer of the flood, 1903', 19030601);
	assert.equal(await settleDates(db), 1);
	const rows = sqlite.prepare('SELECT date_sort, updated_at FROM item ORDER BY id').all().map((row: object) => Object.values(row));
	assert.deepEqual(rows, [[19400101, 5], [null, 5], [19030601, 5]]);
	assert.equal(await settleDates(db), 0);
});
