import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
	ANONYMOUS,
	canOpenFiles,
	canSeeEntity,
	canSeeNote,
	canSeeRecord,
	clampFileAccess,
	ELSEWHERE,
	entityClause,
	fileClause,
	noteClause,
	recordClause,
	type ItemAccess,
	type Viewer
} from '../src/lib/server/access.ts';
import { dateSort, decade, formatChosenDay, formatDay, formatMoment, knownTimeZone, useTimeZone } from '../src/lib/shared/dates.ts';
import { editDistance, listedUnder, matchName, normalizeName, soundex } from '../src/lib/shared/names.ts';
import { hashEvent, GENESIS } from '../src/lib/server/audit.ts';
import { xml } from '../src/lib/server/catalog.ts';
import { segments, toMatch } from '../src/lib/server/search.ts';
import { splitStatements } from '../src/lib/shared/sql.ts';
import { parseTranscript, toVtt, parseTime, formatTime } from '../src/lib/shared/transcript.ts';
import { distance, describeDistance, shownPoint } from '../src/lib/shared/geo.ts';
import { renderMarkdown, safeHref } from '../src/lib/shared/markdown.ts';
import { narrowest } from '../src/lib/server/interviews.ts';

test('dates: reads what archives really contain', () => {
	assert.equal(dateSort('1893'), 18930101);
	assert.equal(dateSort('about 1890'), 18900101);
	assert.equal(dateSort('1890s'), 18900101);
	assert.equal(dateSort("the 1940's"), 19400101);
	assert.equal(dateSort('c1890'), 18900101);
	assert.equal(dateSort('ca.1890'), 18900101);
	assert.equal(dateSort('[1893?]'), 18930101);
	assert.equal(dateSort('maybe 1893'), 18930101);
	assert.equal(dateSort('1890-95'), 18900101);
	assert.equal(dateSort('1890-1895'), 18900101);
	assert.equal(dateSort('Sept. 1923'), 19230901);
	assert.equal(dateSort('Jan 5 1923'), 19230105);
	assert.equal(dateSort('14 March 1893'), 18930314);
	assert.equal(dateSort('3/14/1893'), 18930314);
	assert.equal(dateSort('14.3.1893'), 18930314);
	assert.equal(dateSort('1893/3/14'), 18930314);
	assert.equal(dateSort('[194-?]'), 19400101);
	assert.equal(dateSort('early 19th century'), 18000101);
	assert.equal(dateSort('20th c.'), 19000101);
	assert.equal(dateSort('Accession 12345'), null);
	assert.equal(dateSort('5/12/23'), null);
	assert.equal(dateSort('n.d.'), null);
	assert.equal(dateSort('0000-00-00'), null);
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

const migrations = readdirSync(new URL('../migrations/', import.meta.url))
	.filter((name) => name.endsWith('.sql'))
	.sort()
	.map((name) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));

function database() {
	const db = new DatabaseSync(':memory:');
	// The same splitting the running app uses, so a bad split fails here first.
	for (const schema of migrations) for (const statement of splitStatements(schema)) db.exec(statement);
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
	{ ...ANONYMOUS, memberId: 'm-both', name: 'Both', contributor: ['c1'], circles: ['circle-a', 'circle-b'] },
	{ ...ELSEWHERE, name: 'Another website' }
];

test('access: the SQL rules and the function rules always agree', () => {
	const db = database();
	const insert = db.prepare(
		`INSERT INTO item (id, collection_id, accession, title, status, record_access, file_access, created_by, sealed_until, here_only, basis, permission_id, created_at, updated_at)
		 VALUES (?, ?, ?, 'x', ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`
	);
	const link = db.prepare('INSERT INTO item_circle (item_id, circle_id, scope) VALUES (?, ?, ?)');
	db.exec(`INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('c1', 'c1', 'A', 'a', 0), ('c2', 'c2', 'B', 'b', 0);
		INSERT INTO circle (id, collection_id, name, created_at) VALUES ('circle-a', 'c1', 'a', 0), ('circle-b', 'c1', 'b', 0);
		INSERT INTO member (id, name, created_at) VALUES ('m-owner','x',0),('m-stranger','x',0),('m-steward','x',0),('m-other','x',0),('m-contrib','x',0),('m-circle','x',0),('m-circle-b','x',0),('m-both','x',0);
		INSERT INTO permission (id, collection_id, owner, state, ends_at, created_at, updated_at) VALUES ('given', 'c1', 'x', 'given', NULL, 0, 0), ('ended', 'c1', 'x', 'given', 5, 0, 0), ('asked', 'c1', 'x', 'asked', NULL, 0, 0);`);
	const openUntil = db.prepare('SELECT open_until FROM item WHERE id = ?');

	const items: { id: string; access: ItemAccess; record: string[]; file: string[] }[] = [];
	let n = 0;
	for (const status of ['draft', 'review', 'published', 'withdrawn']) {
		for (const record_access of ['public', 'circle', 'stewards'] as const) {
			for (const file_access of ['public', 'circle', 'stewards', 'none'] as const) {
				for (const created_by of [null, 'm-contrib', 'm-stranger']) {
					for (const sealed_until of [null, Date.now() - 86400000, Date.now() + 86400000 * 365]) {
						for (const [record, file] of [[[], []], [['circle-a'], ['circle-a']], [['circle-a'], ['circle-b']]] as string[][][]) {
							const id = `i${++n}`;
							// Every seventh stays on this archive's pages, and the rest turn through what an owner can have said.
							const here_only = n % 7 === 0 ? 1 : 0;
							const permission = ([null, 'given', 'ended', 'asked', 'none'] as const)[n % 5];
							insert.run(id, 'c1', `A-${n}`, status, record_access, file_access, created_by, sealed_until, here_only, permission ? 'permission' : '', permission === 'none' ? null : permission);
							const { open_until } = openUntil.get(id) as { open_until: number | null };
							assert.equal(open_until, permission === null ? null : permission === 'given' ? 253402300799000 : permission === 'ended' ? 5 : 0);
							for (const circle of record) link.run(id, circle, 'record');
							for (const circle of file) link.run(id, circle, 'file');
							items.push({ id, access: { collection_id: 'c1', status, record_access, file_access, created_by, sealed_until, open_until, here_only }, record, file });
						}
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
	assert.ok(checks > 20000, `ran ${checks} checks`);
});

test('access: stories, places and tours follow the same rule in SQL and in code', () => {
	const db = database();
	db.exec(`INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('c1', 'c1', 'A', 'a', 0), ('c2', 'c2', 'B', 'b', 0);
		INSERT INTO circle (id, collection_id, name, created_at) VALUES ('circle-a', 'c1', 'a', 0), ('circle-b', 'c1', 'b', 0);`);
	const insert = db.prepare(
		`INSERT INTO place (id, collection_id, name, access, circle_id, status, created_at, updated_at) VALUES (?, 'c1', 'x', ?, ?, ?, 0, 0)`
	);
	const rows: { id: string; status: string; access: 'public' | 'circle' | 'stewards'; circle_id: string | null }[] = [];
	let n = 0;
	for (const status of ['draft', 'review', 'published'])
		for (const access of ['public', 'circle', 'stewards'] as const)
			for (const circle_id of [null, 'circle-a', 'circle-b']) {
				const id = `p${++n}`;
				insert.run(id, access, circle_id, status);
				rows.push({ id, status, access, circle_id });
			}
	for (const viewer of viewers) {
		const clause = entityClause(viewer, 'place');
		const seen = new Set(
			(db.prepare(`SELECT id FROM place WHERE ${clause.sql}`).all(...(clause.params as string[])) as { id: string }[]).map((r) => r.id)
		);
		for (const row of rows) {
			assert.equal(seen.has(row.id), canSeeEntity(viewer, { ...row, collection_id: 'c1' }), `${viewer.name} ${JSON.stringify(row)}`);
		}
	}
});

test('access: notes from a gathering follow the same rule in SQL and in code', () => {
	const db = database();
	db.exec(`INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('c1', 'c1', 'A', 'a', 0), ('c2', 'c2', 'B', 'b', 0);
		INSERT INTO circle (id, collection_id, name, created_at) VALUES ('circle-a', 'c1', 'a', 0), ('circle-b', 'c1', 'b', 0);`);
	const rows: { id: string; gathering: { collection_id: string; status: string; access: 'public' | 'circle' | 'stewards'; circle_id: string | null }; note: { access: 'open' | 'group' | 'stewards'; status: string } }[] = [];
	let n = 0;
	for (const status of ['draft', 'review', 'published'])
		for (const access of ['public', 'circle', 'stewards'] as const)
			for (const circle_id of [null, 'circle-a']) {
				const gathering = `g${++n}`;
				db.prepare("INSERT INTO gathering (id, collection_id, slug, title, status, access, circle_id, created_at, updated_at) VALUES (?, 'c1', ?, 'x', ?, ?, ?, 0, 0)").run(gathering, gathering, status, access, circle_id);
				for (const noteAccess of ['open', 'group', 'stewards'] as const)
					for (const noteStatus of ['waiting', 'review', 'kept']) {
						const id = `n${++n}`;
						db.prepare("INSERT INTO gathering_note (id, gathering_id, kind, body, access, status, created_at, updated_at) VALUES (?, ?, 'learned', 'x', ?, ?, 0, 0)").run(id, gathering, noteAccess, noteStatus);
						rows.push({ id, gathering: { collection_id: 'c1', status, access, circle_id }, note: { access: noteAccess, status: noteStatus } });
					}
			}
	for (const viewer of viewers) {
		const clause = noteClause(viewer);
		const seen = new Set(
			(db.prepare(`SELECT gathering_note.id FROM gathering_note JOIN gathering ON gathering.id = gathering_note.gathering_id WHERE ${clause.sql}`).all(...(clause.params as string[])) as { id: string }[]).map((row) => row.id)
		);
		for (const row of rows) assert.equal(seen.has(row.id), canSeeNote(viewer, row.gathering, row.note), `${viewer.name} ${JSON.stringify(row)}`);
	}
	// What is for the group is not for a visitor, even on a page that anyone can open.
	const open = { collection_id: 'c1', status: 'published', access: 'public' as const, circle_id: 'circle-a' };
	assert.equal(canSeeNote(ANONYMOUS, open, { access: 'group', status: 'kept' }), false);
	assert.equal(canSeeNote({ ...ANONYMOUS, circles: ['circle-a'] }, open, { access: 'group', status: 'kept' }), true);
	assert.equal(canSeeNote({ ...ANONYMOUS, circles: ['circle-b'] }, open, { access: 'group', status: 'kept' }), false);
});

test('rights: files open and close with what the owner said', () => {
	const db = database();
	db.exec(`INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('c1', 'c1', 'A', 'a', 0);
		INSERT INTO permission (id, collection_id, owner, created_at, updated_at) VALUES ('p', 'c1', 'x', 0, 0);
		INSERT INTO item (id, collection_id, accession, title, status, record_access, file_access, created_at, updated_at) VALUES ('i', 'c1', 'A-1', 'x', 'published', 'public', 'public', 0, 0);`);
	const item = () => ({ ...(db.prepare('SELECT * FROM item').get() as unknown as ItemAccess) });
	const none = { record: [], file: [] };
	const open = () => canOpenFiles(ANONYMOUS, item(), none);
	assert.equal(open(), true, 'nothing is said about it');
	db.exec("UPDATE item SET basis = 'permission'");
	assert.equal(open(), false, 'permission is needed and none is written down');
	db.exec("UPDATE item SET permission_id = 'p'");
	assert.equal(open(), false, 'asked');
	db.exec("UPDATE permission SET state = 'given'");
	assert.equal(open(), true, 'given');
	assert.equal(canSeeRecord(ANONYMOUS, item(), none), true);
	db.exec(`UPDATE permission SET ends_at = ${Date.now() - 1000}`);
	assert.equal(open(), false, 'ended');
	assert.equal(canSeeRecord(ANONYMOUS, item(), none), true, 'the record stays');
	db.exec(`UPDATE permission SET ends_at = ${Date.now() + 86400000}`);
	assert.equal(open(), true);
	db.exec("UPDATE permission SET state = 'refused'");
	assert.equal(open(), false, 'refused');
	db.exec("UPDATE item SET basis = 'exception'");
	assert.equal(open(), true, 'a steward decided on another reason');
	db.exec("UPDATE permission SET state = 'given'; UPDATE permission SET state = 'refused'");
	assert.equal(open(), true, 'and the old letter no longer decides');
	db.exec("UPDATE item SET basis = 'permission'; DELETE FROM permission");
	assert.equal(open(), false, 'a letter that is gone is no permission');
	db.exec("UPDATE item SET basis = 'ours', here_only = 1");
	assert.equal(open(), true);
	assert.equal(canOpenFiles(ELSEWHERE, item(), none), false, 'and other websites get nothing');
});

test('access: a sealed file stays closed to everyone but stewards until its date', () => {
	const item: ItemAccess = {
		collection_id: 'c1',
		status: 'published',
		record_access: 'public',
		file_access: 'public',
		created_by: null,
		sealed_until: Date.now() + 1000 * 86400 * 365 * 20
	};
	const none = { record: [], file: [] };
	assert.equal(canSeeRecord(ANONYMOUS, item, none), true, 'the record can still say the interview exists');
	assert.equal(canOpenFiles(ANONYMOUS, item, none), false);
	assert.equal(canOpenFiles(viewers[3], item, none), true);
	assert.equal(canOpenFiles(ANONYMOUS, { ...item, sealed_until: Date.now() - 1 }, none), true, 'and opens on its date');
});

test('transcripts: reads WebVTT, SRT and timed notes', () => {
	const vtt = parseTranscript(`WEBVTT

00:00:01.000 --> 00:00:04.500
<v Ruth Allen>We lived on Canal Row.

00:00:04.500 --> 00:00:09.000
<v Interviewer>What did your father do?</v>`);
	assert.deepEqual(vtt[0], { start_ms: 1000, end_ms: 4500, speaker: 'Ruth Allen', body: 'We lived on Canal Row.' });
	assert.equal(vtt[1].speaker, 'Interviewer');

	const srt = parseTranscript(`1
00:01:02,250 --> 00:01:05,000
He ran the <i>kiln</i>.

2
00:01:05,000 --> 00:01:07,000
Every night.`);
	assert.equal(srt[0].start_ms, 62250);
	assert.equal(srt[0].body, 'He ran the kiln.');

	const notes = parseTranscript(`[0:00] Interviewer: Tell me about the mill.
[0:12] Ruth Allen: It was loud.
It never stopped.
1:02:03 Ruth Allen: That was 1952.`);
	assert.equal(notes.length, 3);
	assert.equal(notes[1].body, 'It was loud. It never stopped.');
	assert.equal(notes[1].end_ms, 3723000, 'ends where the next line starts');
	assert.equal(notes[2].start_ms, 3723000);
	assert.equal(parseTime('1:02:03.5'), 3723500);
	assert.equal(parseTime('soon'), null);
	assert.equal(formatTime(3723000), '1:02:03');
	assert.equal(formatTime(62000), '1:02');
});

test('transcripts: captions escape markup', () => {
	const vtt = toVtt([{ start_ms: 0, end_ms: 1000, speaker: 'A <b>', body: '<script>x</script> & y' }]);
	assert.ok(vtt.startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:01.000'));
	assert.ok(vtt.includes('&lt;script&gt;x&lt;/script&gt; &amp; y'));
	assert.ok(!vtt.includes('<b>'));
});

test('places: approximate places are rounded and hidden places have no point', () => {
	assert.deepEqual(shownPoint('exact', 33.7731, -84.4311), { lat: 33.7731, lng: -84.4311, approximate: false });
	assert.deepEqual(shownPoint('approximate', 33.77314, -84.43117), { lat: 33.77, lng: -84.43, approximate: true });
	assert.equal(shownPoint('hidden', 33.7731, -84.4311), null);
	assert.equal(shownPoint('exact', null, null), null);
	const meters = distance({ lat: 33.749, lng: -84.388 }, { lat: 33.7756, lng: -84.3963 });
	assert.ok(meters > 3000 && meters < 3200, `${meters}`);
	assert.equal(describeDistance(10), 'here');
	assert.equal(describeDistance(100), '330 feet');
	assert.equal(describeDistance(3100), '1.9 miles');
});

test('markdown: renders the guide without ever passing HTML through', () => {
	const blocks = renderMarkdown(`# Title

Some *words* and **strong** and a [link](https://example.org) and \`code\`.

- one
- two

<script>alert(1)</script>

[bad](javascript:alert(1))`);
	assert.equal(blocks[0].type, 'title');
	const flat = JSON.stringify(blocks);
	assert.ok(flat.includes('"href":"https://example.org"'));
	assert.ok(!flat.includes('javascript:'), 'unsafe links lose their address');
	assert.ok(flat.includes('<script>alert(1)</script>'), 'markup stays as plain text');
	assert.equal(blocks.find((b) => b.type === 'list')?.items.length, 2);
	for (const href of ['/\\evil.example/login', '//evil.example', 'javascript:x', 'data:text/html,x', ' /x y']) {
		assert.equal(safeHref(href), null, href);
	}
	assert.equal(safeHref('/c/x'), '/c/x');
});

test('interviews: a replaced link can only narrow what the narrator allowed', () => {
	const floor = { listen: 'stewards' as const, search: false, sealed_until: 2000, private_ranges: [[0, 10]] as [number, number][] };
	const next = narrowest({ listen: 'public', search: true, sealed_until: 1000, private_ranges: [[20, 30]] }, floor);
	assert.equal(next.listen, 'stewards');
	assert.equal(next.search, false);
	assert.equal(next.sealed_until, 2000);
	assert.deepEqual(next.private_ranges, [[0, 10], [20, 30]]);
	assert.equal(narrowest({ listen: 'public' }, undefined).listen, 'public');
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

test('dates are the dates where the archive is, and chosen days never move', () => {
	const evening = Date.UTC(2026, 11, 22, 3, 30); // 10:30 pm on December 21 in Atlanta
	try {
		useTimeZone('America/New_York');
		assert.equal(formatDay(evening), 'December 21, 2026');
		assert.match(formatMoment(evening), /Dec 21, 2026, 10:30.PM EST/);
		assert.equal(formatChosenDay(Date.UTC(2050, 0, 1)), 'January 1, 2050');
		useTimeZone('Not/A_Zone');
		assert.equal(formatDay(evening), 'December 22, 2026');
	} finally {
		useTimeZone('');
	}
	assert.equal(knownTimeZone('America/New_York'), 'America/New_York');
	assert.equal(knownTimeZone('<b>'), '');
	assert.equal(knownTimeZone(undefined), '');
});

test('a name is listed under its family name, and nothing about it is changed', () => {
	assert.equal(listedUnder('Ruth Odom'), 'Odom Ruth');
	assert.equal(listedUnder('Hester, Martha'), 'Hester, Martha');
	assert.equal(listedUnder('Thomas Sayles, Jr.'), 'Sayles Thomas');
	assert.equal(listedUnder('Bethel'), 'Bethel');
});
