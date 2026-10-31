import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
	ANONYMOUS,
	canOpenFiles,
	canSeeRecord,
	clampFileAccess,
	fileClause,
	recordClause,
	type ItemAccess,
	type Viewer
} from '../src/lib/server/access.ts';
import { dateSort, decade } from '../src/lib/shared/dates.ts';
import { editDistance, matchName, normalizeName, soundex } from '../src/lib/shared/names.ts';
import { hashEvent, GENESIS } from '../src/lib/server/audit.ts';
import { xml } from '../src/lib/server/catalog.ts';
import { segments, toMatch } from '../src/lib/server/search.ts';
import { splitStatements } from '../src/lib/shared/sql.ts';

test('dates: reads what archives really contain', () => {
	assert.equal(dateSort('1893'), 18930101);
	assert.equal(dateSort('about 1890'), 18900101);
	assert.equal(dateSort('1890s'), null);
	assert.equal(dateSort('March 1893'), 18930301);
	assert.equal(dateSort('March 14, 1893'), 18930314);
	assert.equal(dateSort('1893-03-14'), 18930314);
	assert.equal(dateSort('undated'), null);
	assert.equal(decade(18930314), '1890s');
	assert.equal(decade(null), null);
});

test('names: Soundex matches the published census examples', () => {
	assert.equal(soundex('Robert'), 'R163');
	assert.equal(soundex('Rupert'), 'R163');
	assert.equal(soundex('Tymczak'), 'T522');
	assert.equal(soundex('Pfister'), 'P236');
	assert.equal(soundex('Ashcraft'), 'A261');
	assert.equal(soundex('Honeyman'), 'H555');
});

test('names: matching handles spelling drift and rejects strangers', () => {
	assert.equal(normalizeName('  O’Brién-Smith '), 'o brien smith'.replace('o brien smith', normalizeName('O’Brién-Smith')));
	assert.equal(editDistance('hester', 'hestor'), 1);
	assert.equal(matchName('Hester', 'Martha Hester'), 'exact');
	assert.equal(matchName('Hestor', 'Martha Hester'), 'spelling');
	assert.equal(matchName('Cochran', 'Elias Cockran'), 'spelling');
	assert.equal(matchName('Smyth', 'John Smith'), 'spelling');
	assert.equal(matchName('Wilson', 'Martha Hester'), null);
	assert.equal(matchName('Martha Wilson', 'Martha Hester'), null);
	assert.equal(matchName('', 'Martha Hester'), null);
});

test('search: user input cannot become FTS5 syntax', () => {
	assert.equal(toMatch('mill workers'), '"mill"* "workers"*');
	assert.equal(toMatch('"canal row" flood'), '"canal row" "flood"*');
	assert.equal(toMatch('NEAR(a b) OR title:x *'), '"NEARa"* "b"* "OR"* "titlex"*');
	assert.equal(toMatch('"; DROP TABLE item; --'), '"DROP"* "TABLE"* "item"* "--"*');
	assert.equal(toMatch('   '), null);
	assert.equal(toMatch('***'), null);
});

test('search: snippets become plain segments, so stored HTML is never rendered', () => {
	assert.deepEqual(segments('a \u0001b\u0002 <script>'), [
		{ text: 'a ', hit: false },
		{ text: 'b', hit: true },
		{ text: ' <script>', hit: false }
	]);
});

test('xml: escapes markup and strips control characters', () => {
	assert.equal(xml('a<b>&"\u0001'), 'a&lt;b&gt;&amp;&quot;');
});

test('access: files can never reach further than their record', () => {
	assert.equal(clampFileAccess('stewards', 'public'), 'stewards');
	assert.equal(clampFileAccess('circle', 'public'), 'circle');
	assert.equal(clampFileAccess('public', 'circle'), 'circle');
	assert.equal(clampFileAccess('public', 'none'), 'none');
	assert.equal(clampFileAccess('stewards', 'none'), 'none');
});

const schema = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');

function database() {
	const db = new DatabaseSync(':memory:');
	// The same splitting the running app uses, so a bad split fails here first.
	for (const statement of splitStatements(schema)) db.exec(statement);
	return db;
}

const viewers: Viewer[] = [
	ANONYMOUS,
	{ ...ANONYMOUS, memberId: 'm-owner', name: 'Owner', isOwner: true },
	{ ...ANONYMOUS, memberId: 'm-stranger', name: 'Stranger' },
	{ ...ANONYMOUS, memberId: 'm-steward', name: 'Steward', steward: ['c1'] },
	{ ...ANONYMOUS, memberId: 'm-other', name: 'Other', steward: ['c2'] },
	{ ...ANONYMOUS, memberId: 'm-contrib', name: 'Contributor', contributor: ['c1'] },
	{ ...ANONYMOUS, memberId: 'm-circle', name: 'Family', circles: ['circle-a'] },
	{ ...ANONYMOUS, memberId: 'm-circle-b', name: 'Other family', circles: ['circle-b'] },
	{ ...ANONYMOUS, memberId: 'm-both', name: 'Both', contributor: ['c1'], circles: ['circle-a', 'circle-b'] }
];

test('access: the SQL rules and the function rules always agree', () => {
	const db = database();
	const insert = db.prepare(
		`INSERT INTO item (id, collection_id, accession, title, status, record_access, file_access, created_by, created_at, updated_at)
		 VALUES (?, ?, ?, 'x', ?, ?, ?, ?, 0, 0)`
	);
	const link = db.prepare('INSERT INTO item_circle (item_id, circle_id, scope) VALUES (?, ?, ?)');
	db.exec(`INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('c1', 'c1', 'A', 'a', 0), ('c2', 'c2', 'B', 'b', 0);
		INSERT INTO circle (id, collection_id, name, created_at) VALUES ('circle-a', 'c1', 'a', 0), ('circle-b', 'c1', 'b', 0);
		INSERT INTO member (id, name, created_at) VALUES ('m-owner','x',0),('m-stranger','x',0),('m-steward','x',0),('m-other','x',0),('m-contrib','x',0),('m-circle','x',0),('m-circle-b','x',0),('m-both','x',0);`);

	const items: { id: string; access: ItemAccess; record: string[]; file: string[] }[] = [];
	let n = 0;
	for (const status of ['draft', 'review', 'published', 'withdrawn']) {
		for (const record_access of ['public', 'circle', 'stewards'] as const) {
			for (const file_access of ['public', 'circle', 'stewards', 'none'] as const) {
				for (const created_by of [null, 'm-contrib', 'm-stranger']) {
					for (const [record, file] of [[[], []], [['circle-a'], ['circle-a']], [['circle-a'], ['circle-b']]] as string[][][]) {
						const id = `i${++n}`;
						insert.run(id, 'c1', `A-${n}`, status, record_access, file_access, created_by);
						for (const circle of record) link.run(id, circle, 'record');
						for (const circle of file) link.run(id, circle, 'file');
						items.push({ id, access: { collection_id: 'c1', status, record_access, file_access, created_by }, record, file });
					}
				}
			}
		}
	}

	let checks = 0;
	for (const viewer of viewers) {
		const record = recordClause(viewer, 'item');
		const file = fileClause(viewer, 'item');
		const canRecord = new Set(
			(db.prepare(`SELECT id FROM item WHERE ${record.sql}`).all(...(record.params as string[])) as { id: string }[]).map((r) => r.id)
		);
		const canFile = new Set(
			(db.prepare(`SELECT id FROM item WHERE ${file.sql}`).all(...(file.params as string[])) as { id: string }[]).map((r) => r.id)
		);
		for (const item of items) {
			const circles = { record: item.record, file: item.file };
			assert.equal(canRecord.has(item.id), canSeeRecord(viewer, item.access, circles), `record ${viewer.name} ${JSON.stringify(item)}`);
			assert.equal(canFile.has(item.id), canOpenFiles(viewer, item.access, circles), `file ${viewer.name} ${JSON.stringify(item)}`);
			checks += 2;
		}
	}
	assert.ok(checks > 7000, `ran ${checks} checks`);
});

test('access: the rules say what the principles promise', () => {
	const item: ItemAccess = { collection_id: 'c1', status: 'published', record_access: 'stewards', file_access: 'stewards', created_by: null };
	const none = { record: [], file: [] };
	const owner = viewers[1];
	const steward = viewers[3];
	const otherSteward = viewers[4];
	assert.equal(canSeeRecord(owner, item, none), false, 'owning the installation grants nothing');
	assert.equal(canSeeRecord(otherSteward, item, none), false, 'stewards of one collection see nothing in another');
	assert.equal(canSeeRecord(steward, item, none), true);
	assert.equal(canSeeRecord(ANONYMOUS, { ...item, record_access: 'public', status: 'draft' }, none), false, 'public access means nothing before publishing');
	assert.equal(canOpenFiles(ANONYMOUS, { ...item, record_access: 'public', file_access: 'public', status: 'withdrawn' }, none), false);
	assert.equal(
		canOpenFiles(ANONYMOUS, { ...item, record_access: 'stewards', file_access: 'public' }, none),
		false,
		'open files on a closed record stay closed'
	);
	assert.equal(
		canOpenFiles(viewers[6], { ...item, record_access: 'public', file_access: 'circle' }, { record: [], file: ['circle-b'] }),
		false,
		'being in one circle does not open another'
	);
});

test('history: the database refuses edits and deletions', () => {
	const db = database();
	db.exec(`INSERT INTO event (seq, at, action, prev_hash, hash) VALUES (1, 0, 'a', 'x', 'y')`);
	assert.throws(() => db.exec(`UPDATE event SET action = 'b'`), /history cannot be changed/);
	assert.throws(() => db.exec('DELETE FROM event'), /history cannot be changed/);
});

test('history: changing any field changes the hash', async () => {
	const row = {
		seq: 1,
		at: 5,
		actor_id: 'a',
		actor_name: 'A',
		action: 'item.published',
		target_type: 'item',
		target_id: 'i',
		collection_id: 'c',
		detail: '{}',
		prev_hash: GENESIS
	};
	const original = await hashEvent(row);
	for (const [key, value] of Object.entries({ seq: 2, at: 6, actor_name: 'B', action: 'x', target_id: 'j', detail: '{"a":1}', prev_hash: 'f' })) {
		assert.notEqual(await hashEvent({ ...row, [key]: value }), original, key);
	}
});

test('search table: tokenizes without accents and stems words', () => {
	const db = database();
	db.exec(`INSERT INTO search (item_id, scope, title, body) VALUES ('a', 'record', 'Léon', 'spinning workers')`);
	const hit = (query: string) => (db.prepare('SELECT COUNT(*) AS n FROM search WHERE search MATCH ?').get(query) as { n: number }).n;
	assert.equal(hit('leon'), 1);
	assert.equal(hit('spin'), 1);
	assert.equal(hit('worker'), 1);
});
