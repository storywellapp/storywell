// Two people publish. The second must have seen what they publish, and changed
// words must go back to review before they are written, even if something fails.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ANONYMOUS, type Viewer } from '../src/lib/server/access.ts';
import { approveMany } from '../src/lib/server/bulk.ts';
import { fieldActions } from '../src/lib/server/field-actions.ts';
import { publicFields, saveField, saveOwnFields, type FieldRow } from '../src/lib/server/fields.ts';
import * as review from '../src/lib/server/review.ts';
import { splitStatements } from '../src/lib/shared/sql.ts';
import { actions as exhibitActions } from '../src/routes/desk/exhibits/[id]/+page.server.ts';
import { actions as itemActions } from '../src/routes/desk/items/[id]/+page.server.ts';
import { actions as placeActions } from '../src/routes/desk/places/[id]/+page.server.ts';
import { actions as tourActions } from '../src/routes/desk/places/tours/[id]/+page.server.ts';
import { actions as storyActions } from '../src/routes/desk/stories/[id]/+page.server.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';

const person = (memberId: string): Viewer => ({ ...ANONYMOUS, memberId, name: memberId, steward: ['mill'] });
const ana = person('ana');
const ben = person('ben');
const TABLES = ['item', 'exhibit', 'story', 'place', 'tour'] as const;
type Table = (typeof TABLES)[number];
const CHANGED = 'This changed after you opened it. Read it again before you approve it.';

type Action = (event: never) => unknown;
const ACTIONS = { item: itemActions, exhibit: exhibitActions, story: storyActions, place: placeActions, tour: tourActions } as unknown as Record<Table, Record<string, Action>>;

/** One of each thing, all sent by Ana and waiting for Ben. */
function world(status = 'review') {
	const { db, add, sqlite } = database();
	add('collection', { id: 'mill', slug: 'mill', prefix: 'HS', title: 'The Mill', second_review: 1 });
	for (const id of ['ana', 'ben']) add('member', { id, name: id });
	add('circle', { id: 'kin', collection_id: 'mill', name: 'Kin' });
	const waiting = { collection_id: 'mill', status, submitted_by: 'ana' };
	add('item', { id: 'item', accession: 'HS-0001', title: 'A loom', kind: 'photograph', record_access: 'public', file_access: 'public', ...waiting });
	add('item', { id: 'other', collection_id: 'mill', accession: 'HS-0002', title: 'Other', status: 'published' });
	add('item_subject', { item_id: 'item', subject: 'Work' });
	add('blob', { sha256: 'sha', size: 1, mime: 'audio/mp4' });
	add('file', { id: 'file', item_id: 'item', sha256: 'sha', name: 'a.m4a' });
	add('cue', { id: 'cue', item_id: 'item', file_id: 'file', start_ms: 0, end_ms: 1000, body: 'Words' });
	add('interview', { item_id: 'item', narrator: 'Lena', terms: '{}', review_status: 'approved' });
	add('field', { id: 'medium', collection_id: 'mill', key: 'medium', label: 'Medium', shown: 1 });
	add('field', { id: 'note', collection_id: 'mill', key: 'note', label: 'Note', shown: 0, asked_by: 'ana', asked_at: 5 });
	add('item_field', { item_id: 'item', field_id: 'note', value: 'Ask the cousin' });
	add('place', { id: 'place', name: 'The gate', access: 'public', precision: 'hidden', ...waiting });
	add('exhibit', { id: 'exhibit', slug: 'fed', title: 'Fed', access: 'public', ...waiting });
	add('exhibit_block', { id: 'block', exhibit_id: 'exhibit', sort: 0, kind: 'item' });
	add('exhibit_entry', { block_id: 'block', sort: 0, item_id: 'item' });
	add('story', { id: 'story', slug: 'fed', title: 'Fed', access: 'public', ...waiting });
	add('story_block', { id: 'part', story_id: 'story', sort: 0, kind: 'text', body: 'Words' });
	add('tour', { id: 'tour', slug: 'walk', title: 'Walk', access: 'public', ...waiting });
	add('tour_stop', { id: 'stop', tour_id: 'tour', sort: 0, place_id: 'place', title: 'Gate' });
	const row = (table: string, id: string = table) => sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown>;
	return { db, add, sqlite, row, seen: (table: string, id: string = table) => Number(row(table, id).revision) };
}

/** Posts a form to one of the Desk's own actions. */
function post(db: unknown, viewer: Viewer, action: Action, id: string, fields: Record<string, string> = {}) {
	const url = new URL(`http://desk.example/${id}`);
	const request = new Request(url, { method: 'POST', body: new URLSearchParams(fields) });
	return action({ params: { id }, url, request, locals: { db, viewer, env: {}, sessionVerifiedAt: null } } as unknown as never) as Promise<{ status?: number; data?: { problem?: string } }>;
}

test('review: every change to something waiting moves the version its approver read', () => {
	const w = world();
	const changes: Record<Table, string[]> = {
		item: [
			"UPDATE item SET title = 'A bigger loom' WHERE id = 'item'",
			"UPDATE item SET thumb_file_id = 'file' WHERE id = 'item'",
			"UPDATE item SET record_access = 'circle' WHERE id = 'item'",
			"INSERT INTO item_circle (item_id, circle_id, scope) VALUES ('item', 'kin', 'record')",
			"DELETE FROM item_circle WHERE item_id = 'item'",
			"INSERT INTO item_subject (item_id, subject) VALUES ('item', 'Family')",
			"DELETE FROM item_subject WHERE item_id = 'item'",
			"INSERT INTO item_field (item_id, field_id, value) VALUES ('item', 'medium', 'Iron') ON CONFLICT (item_id, field_id) DO UPDATE SET value = excluded.value",
			"INSERT INTO item_field (item_id, field_id, value) VALUES ('item', 'medium', 'Oak') ON CONFLICT (item_id, field_id) DO UPDATE SET value = excluded.value",
			"DELETE FROM item_field WHERE item_id = 'item'",
			"INSERT INTO file (id, item_id, sha256, name, created_at) VALUES ('more', 'item', 'sha', 'b.m4a', 0)",
			"UPDATE file SET text_checked_at = 1 WHERE id = 'file'",
			"UPDATE file SET original_open = 1 WHERE id = 'file'",
			"INSERT INTO passage (id, item_id, file_id, page, body) VALUES ('p', 'item', 'file', 1, 'Typed')",
			"UPDATE passage SET body = 'Typed again' WHERE id = 'p'",
			"DELETE FROM passage WHERE id = 'p'",
			"INSERT INTO cue (id, item_id, file_id, start_ms, end_ms, speaker, body) VALUES ('c2', 'item', 'file', 1000, 2000, '', 'More')",
			"UPDATE cue SET body = 'Other words' WHERE id = 'cue'",
			"UPDATE cue SET restricted = 1 WHERE id = 'cue'",
			"DELETE FROM cue WHERE id = 'cue'",
			`UPDATE interview SET terms = '{"listen":"public"}' WHERE item_id = 'item'`,
			"UPDATE interview SET review_status = 'changes' WHERE item_id = 'item'",
			"INSERT INTO access_copy (file_id, sha256, name, created_at) VALUES ('file', 'sha', 'copy', 0)",
			"UPDATE access_copy SET name = 'copy 2' WHERE file_id = 'file'",
			"DELETE FROM access_copy WHERE file_id = 'file'",
			"INSERT INTO rendition (file_id, sha256, width, height, created_at) VALUES ('file', 'sha', 1, 1, 0)",
			"UPDATE rendition SET width = 2 WHERE file_id = 'file'",
			"DELETE FROM rendition WHERE file_id = 'file'",
			"DELETE FROM file WHERE id = 'more'"
		],
		exhibit: [
			"UPDATE exhibit SET credits = 'Us' WHERE id = 'exhibit'",
			"UPDATE exhibit_block SET body = 'New' WHERE id = 'block'",
			"UPDATE exhibit_entry SET caption = 'New' WHERE block_id = 'block'",
			"INSERT INTO exhibit_entry (block_id, sort, item_id) VALUES ('block', 1, 'other')",
			"DELETE FROM exhibit_entry WHERE sort = 1",
			"INSERT INTO exhibit_block (id, exhibit_id, sort, kind) VALUES ('b2', 'exhibit', 1, 'text')",
			"DELETE FROM exhibit_block WHERE id = 'block'"
		],
		story: [
			"UPDATE story SET summary = 'New' WHERE id = 'story'",
			"INSERT INTO story_block (id, story_id, sort, kind, body) VALUES ('s2', 'story', 1, 'text', 'New')",
			"UPDATE story_block SET body = 'Newer' WHERE id = 's2'",
			"DELETE FROM story_block WHERE id = 's2'"
		],
		place: [
			"UPDATE place SET precision = 'exact' WHERE id = 'place'",
			"INSERT INTO item_place (item_id, place_id, note) VALUES ('item', 'place', '')",
			"UPDATE item_place SET note = 'New' WHERE place_id = 'place'",
			"DELETE FROM item_place WHERE place_id = 'place'"
		],
		tour: [
			"UPDATE tour SET care_note = 'New' WHERE id = 'tour'",
			"INSERT INTO tour_stop (id, tour_id, sort, place_id, title) VALUES ('t2', 'tour', 1, 'place', 'New')",
			"UPDATE tour_stop SET body = 'Newer' WHERE id = 't2'",
			"DELETE FROM tour_stop WHERE id = 't2'"
		]
	};
	for (const table of TABLES) {
		for (const sql of changes[table]) {
			const before = w.seen(table);
			w.sqlite.exec(sql);
			assert.ok(w.seen(table) > before, sql);
		}
		// Being sent back, changed and sent again is a different version too.
		const before = w.seen(table);
		w.sqlite.exec(`UPDATE ${table} SET status = 'draft' WHERE id = '${table}'; UPDATE ${table} SET status = 'review' WHERE id = '${table}'`);
		assert.ok(w.seen(table) > before, `${table} sent again`);
	}
	const quiet = w.seen('item');
	w.sqlite.exec("UPDATE file SET text_checked_ms = 5, duration_ms = 9 WHERE id = 'file'; UPDATE interview SET narrator_contact = NULL WHERE item_id = 'item'");
	assert.equal(w.seen('item'), quiet, 'listening to a recording changes nothing');
});

test('review: the later migrations run one statement at a time, as the app runs it', () => {
	const db = new DatabaseSync(':memory:');
	for (const name of ['0001_init', '0002_guides_interviews_stories_places', '0003_exhibits_embeds_import', '0004_review_revisions', '0005_kept_private', '0006_places_in_files']) {
		for (const sql of splitStatements(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'))) db.prepare(sql).run();
	}
	assert.equal((db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%SET revision%'").get() as { n: number }).n, 59);
});

for (const table of TABLES) {
	test(`review: ${table}: one changed after it was opened is not published by the old page`, async () => {
		const w = world();
		const { approve } = ACTIONS[table];
		const opened = w.seen(table);
		// Ana's save lands in the same millisecond, so the time says nothing.
		w.sqlite.exec(`UPDATE ${table} SET ${table === 'place' ? 'name' : 'title'} = 'Words Ben never saw' WHERE id = '${table}'`);
		for (const fields of [{ seen: String(opened) }, {}, { seen: '' }, { seen: 'latest' }, { seen: '-1' }] as Record<string, string>[]) {
			const answer = await post(w.db, ben, approve, table, fields);
			assert.equal(answer.data?.problem, CHANGED, JSON.stringify(fields));
			assert.equal(w.row(table).status, 'review');
		}
		assert.match((await post(w.db, ana, approve, table, { seen: String(w.seen(table)) })).data?.problem ?? '', /second steward/);
		assert.deepEqual(await post(w.db, ben, approve, table, { seen: String(w.seen(table)) }), { saved: true });
		assert.equal(w.row(table).status, 'published');
	});
}

test('review: a page that still says 0 does not approve something that has moved on, and nothing is approved twice', async () => {
	const w = world();
	w.sqlite.exec("UPDATE story SET revision = 0 WHERE id = 'story'");
	assert.equal(w.seen('story'), 0);
	assert.equal((await post(w.db, ben, ACTIONS.story.approve, 'story', {})).data?.problem, CHANGED, 'no number is not the number 0');
	assert.deepEqual(await post(w.db, ben, ACTIONS.story.approve, 'story', { seen: '0' }), { saved: true });
	assert.match((await post(w.db, ben, ACTIONS.story.approve, 'story', { seen: '0' })).data?.problem ?? '', /not waiting/);
});

test('review: something approved while a change was on its way still goes back for review', async () => {
	const w = world();
	for (const table of ['exhibit', 'story', 'place', 'tour'] as const) {
		const read = w.row(table) as unknown as review.ReviewedRow;
		w.sqlite.exec(`UPDATE ${table} SET status = 'published' WHERE id = '${table}'`);
		assert.equal(read.status, 'review');
		await review.reopenFor(w.db, ana, table, read);
		assert.equal(w.row(table).status, 'review', table);
	}
	// Ana's page said the item was waiting. It was published, and then withdrawn, before her change arrived.
	const stale = (status: string) => {
		const db = { ...w.db, prepare: (sql: string) => (sql === 'SELECT * FROM item WHERE id = ?' ? { bind: () => ({ first: async () => ({ ...w.row('item'), status }) }) } : w.db.prepare(sql)) };
		return post(db, ana, ACTIONS.item.access, 'item', { record_access: 'public', file_access: 'public' });
	};
	w.sqlite.exec("UPDATE item SET status = 'published', file_access = 'stewards' WHERE id = 'item'");
	await stale('review');
	assert.equal(w.row('item').status, 'review', 'showing more people is reviewed');
	w.sqlite.exec("UPDATE item SET status = 'withdrawn', file_access = 'stewards' WHERE id = 'item'");
	await stale('published');
	assert.equal(w.row('item').status, 'withdrawn', 'and never brings back what was withdrawn');
});

test('review: a group is approved as it was listed, and an item that moved on is left', async () => {
	const w = world();
	const listed = w.seen('item');
	w.sqlite.exec("DELETE FROM interview; UPDATE item SET title = 'Words Ben never saw' WHERE id = 'item'");
	for (const seen of [{ item: listed }, {}, { item: String(w.seen('item')) }] as Record<string, unknown>[]) {
		const { done, skipped } = await approveMany(w.db, ben, 'mill', ['item'], seen);
		assert.deepEqual([done, skipped.map((one) => one.why), w.row('item').status], [0, [CHANGED], 'review']);
	}
	assert.equal((await approveMany(w.db, ben, 'mill', ['item'], { item: w.seen('item') })).done, 1);
	assert.equal(w.row('item').status, 'published');
});

test('fields: agreeing to show a private one names the words that were read', async () => {
	const w = world('published');
	const agree = (viewer: Viewer, seen?: number) => post(w.db, viewer, fieldActions.agreeField as unknown as Action, 'settings', { field: 'note', ...(seen === undefined ? {} : { seen: String(seen) }) });
	const opened = w.seen('field', 'note');
	const own = await saveOwnFields(w.db, ana, { id: 'item', collection_id: 'mill', status: 'published' }, true, (id) => (id === 'note' ? 'The cousin did it' : null));
	assert.deepEqual([own.hidden, own.shown], [['note'], []]);
	assert.equal(w.row('item').status, 'published', 'private words need no review');
	for (const seen of [opened, undefined]) {
		assert.equal((await agree(ben, seen)).data?.problem, CHANGED);
		assert.deepEqual((await publicFields(w.db, 'item')).map((fact) => fact.value), []);
	}
	const again = w.seen('field', 'note');
	w.sqlite.exec("UPDATE field SET label = 'What we know' WHERE id = 'note'");
	assert.equal((await agree(ben, again)).data?.problem, CHANGED, 'a new name is a change too');
	w.sqlite.exec("DELETE FROM item_field WHERE field_id = 'note'; INSERT INTO item_field VALUES ('other', 'note', 'Elsewhere')");
	assert.equal((await agree(ben, again + 1)).data?.problem, CHANGED, 'so are words added to or taken from an item');
	assert.equal((await agree(ben, w.seen('field', 'note')) as { saved?: boolean }).saved, true);
	assert.deepEqual((await publicFields(w.db, 'other')).map((fact) => fact.value), ['Elsewhere']);
});

test('fields: words written as a second steward agrees do not slip out with it', async () => {
	const w = world('published');
	// Visitors were given the field after Ana's request read who sees it.
	const db = { ...w.db, batch: async (statements: unknown[]) => (w.sqlite.exec("UPDATE field SET shown = 1, asked_at = NULL WHERE id = 'note'"), w.db.batch(statements)) };
	await saveOwnFields(db as D1Database, ana, { id: 'item', collection_id: 'mill', status: 'published' }, true, (id) => (id === 'note' ? 'The cousin did it' : null));
	assert.equal(w.row('item').status, 'review');
});

const SAVED = { title: 'A loom', kind: 'photograph', subjects: 'Work', rights: 'CNE', language: 'en' };

test('items: public words are never written before the item is back in review', async () => {
	for (const [what, fields, breaks] of [
		['an own field', { ...SAVED, own_medium: 'Unreviewed' }, /UPDATE item SET title/],
		['subjects', { ...SAVED, subjects: 'Work, Unreviewed' }, /INSERT INTO event/],
		['the title', { ...SAVED, title: 'Unreviewed' }, /DELETE FROM search/]
	] as const) {
		const w = world('published');
		const db = { ...w.db, prepare: (sql: string) => { if (breaks.test(sql)) throw new Error('The database went away'); return w.db.prepare(sql); } };
		await assert.rejects(post(db, ana, ACTIONS.item.save, 'item', fields), /went away/, what);
		assert.equal(w.row('item').status, 'review', what);
	}
});

test('items: a change to the subjects is a change, and saving with none is not', async () => {
	const w = world('published');
	await post(w.db, ana, ACTIONS.item.save, 'item', { ...SAVED, subjects: ' Work , Work' });
	assert.equal(w.row('item').status, 'published');
	const saved = (await post(w.db, ana, ACTIONS.item.save, 'item', { ...SAVED, subjects: 'Work, Theft' })) as { movedToReview?: boolean };
	assert.equal(saved.movedToReview, true);
	assert.equal(w.row('item').status, 'review');
	assert.equal(w.row('item').submitted_by, 'ana');
	const { detail } = w.sqlite.prepare("SELECT detail FROM event WHERE action = 'item.edited' ORDER BY seq DESC LIMIT 1").get() as { detail: string };
	assert.deepEqual(JSON.parse(detail).changed, ['subjects']);
	w.sqlite.exec("UPDATE item SET status = 'published' WHERE id = 'item'");
	await post(w.db, ana, ACTIONS.item.save, 'item', { ...SAVED, subjects: 'Work' });
	assert.equal(w.row('item').status, 'review', 'taking one away counts');
});

test('stories, tours and places: back in review before the new words are written', async () => {
	for (const table of ['story', 'tour', 'place'] as const) {
		const w = world('published');
		let found: unknown;
		const db = { ...w.db, prepare: (sql: string) => { if (new RegExp(`^UPDATE ${table} SET (title|name) =`).test(sql)) found = w.row(table).status; return w.db.prepare(sql); } };
		await post(db, ana, ACTIONS[table].save, table, { title: 'Unreviewed', name: 'Unreviewed', access: 'public', blocks: '[]', stops: '[]' });
		assert.equal(found, 'review', table);
		assert.equal(w.row(table)[table === 'place' ? 'name' : 'title'], 'Unreviewed');
	}
});

test('fields: a new name on a field visitors see is in the history, with the old one', async () => {
	const w = world('published');
	w.sqlite.exec("INSERT INTO item_field VALUES ('item', 'medium', 'Iron')");
	const field = () => w.row('field', 'medium') as unknown as FieldRow;
	const last = () => {
		const { action, actor_id, detail } = w.sqlite.prepare('SELECT action, actor_id, detail FROM event ORDER BY seq DESC LIMIT 1').get() as Record<string, string>;
		return { action, actor_id, detail: JSON.parse(detail) };
	};
	await saveField(w.db, ana, field(), { label: 'Made of', help: '', shown: true });
	assert.deepEqual(last(), { action: 'field.renamed', actor_id: 'ana', detail: { from: 'Medium', to: 'Made of', visitors_see: true, items: 1 } });
	assert.deepEqual((await publicFields(w.db, 'item')).map((fact) => fact.label), ['Made of']);
	await saveField(w.db, ana, field(), { label: 'Made of', help: 'Iron, oak', shown: true });
	assert.deepEqual(last(), { action: 'field.help_changed', actor_id: 'ana', detail: { label: 'Made of' } });
});
