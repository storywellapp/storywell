// Private things must not get out by a side door: with a copy, a second home, a
// quotation, or when a copy is brought in. Each test here was once a way out.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { database } from './support/d1.mjs';
import { approveFor } from '../src/lib/server/review.ts';
import { cancelRestore, finishRestore, openRestore, releaseRows, restoreRows, sameCopy, startRestore, unfinishedRestores } from '../src/lib/server/restore.ts';
import { countUnseen } from '../src/lib/server/files.ts';
import { helpFor, saveHelp } from '../src/lib/server/helpers.ts';
import { homeFor, keepHome, saveHome, sendAllHomes } from '../src/lib/server/second-home.ts';
import { hushWords } from '../src/lib/server/quotes.ts';
import { publicCopy } from '../src/lib/server/copy.ts';
import { LOCATION } from '../src/lib/shared/photo.ts';
import { SCHEMA_VERSION } from '../src/lib/server/schema-version.ts';
import type { Row } from '../src/lib/shared/copy/tables.ts';
import type { Viewer } from '../src/lib/server/access.ts';

const DAY = 24 * 60 * 60 * 1000;
const hex = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const person = (memberId: string, more: Partial<Viewer> = {}): Viewer => ({ memberId, name: memberId, steward: [], contributor: [], circles: [], isOwner: false, ...more }) as Viewer;
const FEATURES = JSON.stringify({ findings: true, names: true, places: true, stories: true, interviews: true, exhibits: true });

test('a copy for visitors leaves out a photograph nobody has looked inside yet', async () => {
	const { db, add, sqlite } = database();
	const sha256 = 'a'.repeat(64);
	add('collection', { id: 'c1', slug: 'c', title: 'C', prefix: 'HS' });
	add('blob', { sha256, size: 10, mime: 'image/jpeg' });
	add('item', { id: 'i1', collection_id: 'c1', accession: 'HS-0001', title: 'Porch', kind: 'photograph', status: 'published', record_access: 'public', file_access: 'public' });
	add('file', { id: 'f1', item_id: 'i1', sha256, name: 'porch.jpg', role: 'original', location: null });
	const names = async () => (await publicCopy(db, 'c1', '')).files.map((file) => file.name);
	assert.equal(await countUnseen(db, 'c1'), 1);
	assert.deepEqual(await names(), []);
	sqlite.exec(`UPDATE file SET location = ${LOCATION.found}`);
	assert.deepEqual(await names(), []);
	sqlite.exec(`UPDATE file SET location = ${LOCATION.none}`);
	assert.equal(await countUnseen(db, 'c1'), 0);
	assert.deepEqual(await names(), ['porch.jpg']);
});

test('words from a line that was closed later are taken out of findings and names', async () => {
	const { db, add, sqlite } = database();
	const words = 'my father was taken away that night by the sheriff';
	add('collection', { id: 'c1', slug: 'c', title: 'C', prefix: 'HS', features: FEATURES });
	add('blob', { sha256: 'b'.repeat(64), size: 1, mime: 'audio/mpeg' });
	add('item', { id: 'i1', collection_id: 'c1', accession: 'HS-0001', title: 'Interview', kind: 'audio', status: 'published', record_access: 'public', file_access: 'public' });
	add('file', { id: 'f1', item_id: 'i1', sha256: 'b'.repeat(64), name: 'talk.mp3', role: 'original', location: LOCATION.none });
	add('interview', { item_id: 'i1', narrator: 'N', terms: '{}' });
	add('cue', { id: 'q1', item_id: 'i1', file_id: 'f1', start_ms: 0, end_ms: 5000, body: words, restricted: 0 });
	add('finding', { id: 'n1', collection_id: 'c1', statement: 'S', certainty: 'likely', status: 'published' });
	add('evidence', { id: 'e1', finding_id: 'n1', item_id: 'i1', support: 'supports', quote: words });
	const quotes = async () => (await publicCopy(db, 'c1', '')).evidence.map((row) => row.quote);
	assert.deepEqual(await quotes(), [words]);
	sqlite.exec('UPDATE cue SET restricted = 1');
	assert.deepEqual(await quotes(), [null]);
	const [record] = await hushWords(db, [{ item_id: 'i1', as_written: 'taken away that night by the sheriff', note: '' }], ['as_written', 'note']);
	assert.equal(record.as_written, null);
	assert.equal(record.note, '');
});

test('the nightly copy: what was deleted leaves after a month, and nothing goes on to someone who has left', async (t) => {
	const { db, add, sqlite } = database();
	const stored = new Map<string, Buffer>();
	t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
		const path = decodeURIComponent(new URL(url).pathname);
		if (options.method === 'PUT') return stored.set(path, Buffer.from(await new Response(options.body as BodyInit).arrayBuffer())), new Response('');
		if (options.method === 'GET') return stored.has(path) ? new Response(new Uint8Array(stored.get(path)!)) : new Response('', { status: 404 });
		return stored.delete(path), new Response(null, { status: 204 });
	});
	const start = Date.UTC(2026, 0, 10);
	t.mock.timers.enable({ apis: ['Date'], now: start });
	const night = async (day: number) => {
		t.mock.timers.setTime(start + day * DAY);
		await sendAllHomes(env, { files: 100, bytes: 1e9, until: Date.now() + 60_000 }, false);
	};
	const letter = Buffer.from('a private letter');
	const env = { DB: db, SETUP_KEY: 'k', SELF_HOSTED: '1', FILES: { get: async () => ({ body: new Blob([letter]).stream() }) } } as unknown as Env;
	for (const id of ['c1', 'c2']) add('collection', { id, slug: id, title: id, prefix: id.toUpperCase() });
	for (const id of ['leaver', 'stayer']) {
		add('member', { id, name: id });
		add('collection_role', { collection_id: 'c1', member_id: id, role: 'steward' });
	}
	add('blob', { sha256: hex(letter), size: letter.length, mime: 'text/plain' });
	add('item', { id: 'i1', collection_id: 'c1', accession: 'HS-0001', title: 'Letter', status: 'published' });
	add('file', { id: 'f1', item_id: 'i1', sha256: hex(letter), name: 'letter.txt', role: 'original' });
	const place = { company: 'X', endpoint: 'http://their.example', region: '', bucket: 'bucket', folder: 'f', keyId: 'k', secret: 's' };
	assert.equal(await saveHome(env, person('leaver', { steward: ['c1'] }), 'c1', place), null);
	assert.match((await saveHome(env, person('stayer', { steward: ['c2'] }), 'c2', place)) ?? '', /Another collection here/);

	const letterThere = () => [...stored.keys()].some((path) => path.endsWith('letter.txt'));
	await night(0);
	assert.equal(letterThere(), true);
	sqlite.exec("DELETE FROM item WHERE id = 'i1'");
	await night(1);
	await night(29);
	assert.equal(letterThere(), true, 'it can still be put back for a month');
	await night(32);
	assert.equal(letterThere(), false, 'on a quiet night too, when nothing else has changed');

	add('helper_service', { collection_id: 'c1', company: 'other', address: 'http://their.example/v1', model: 'm', key_box: '', created_by: 'leaver' });
	const read = { read: 'service', describe: '', suggest: '', decide: '', translate: '', onReview: false, limit: 10 };
	assert.equal(await saveHelp(db, env, person('stayer', { steward: ['c1'] }), 'c1', read), null);
	assert.equal((await helpFor(db, env, 'c1')).read, 'service');

	sqlite.exec("DELETE FROM collection_role WHERE member_id = 'leaver'");
	add('item', { id: 'i2', collection_id: 'c1', accession: 'HS-0002', title: 'Written after they left' });
	const holds = () => [...stored.values()].some((body) => body.includes('Written after they left'));
	await night(33);
	assert.equal(holds(), false);
	const stopped = await homeFor(db, 'c1');
	assert.equal(stopped?.stopped, 1);
	assert.match(stopped?.problem ?? '', /no longer a steward/);
	const help = await helpFor(db, env, 'c1');
	assert.equal(help.read, '');
	assert.equal(help.service?.stopped, true);
	assert.ok(await saveHelp(db, env, person('stayer', { steward: ['c1'] }), 'c1', read), 'it cannot be turned on again without a new key');

	// Somebody who is still here says that the account is the organization's own.
	await keepHome(db, person('stayer', { steward: ['c1'] }), 'c1');
	await night(34);
	assert.equal(holds(), true);
	assert.equal((await homeFor(db, 'c1'))?.problem, '');
	sqlite.exec("UPDATE member SET disabled_at = 1 WHERE id = 'stayer'");
	assert.equal((await homeFor(db, 'c1'))?.stopped, 1, 'and it stops when that person’s way in is turned off');
});

const HARBOR = { id: 'collection-1', slug: 'h', title: 'Harbor', prefix: 'HS', second_review: 1, created_at: 1, features: FEATURES };
const bringing = () => {
	const made = database();
	for (const id of ['owner', 'second']) made.add('member', { id, name: id, is_owner: id === 'owner' ? 1 : 0 });
	const owner = person('owner', { isOwner: true });
	const start = (exported_at: string) => startRestore(made.db, owner, { version: 3, schema: SCHEMA_VERSION, scope: 'everything', exported_at, address: '', collection: HARBOR, numbers: [] } as unknown as Parameters<typeof startRestore>[2]);
	return { ...made, owner, start };
};
const about = { collection_id: HARBOR.id, created_at: 1, updated_at: 1 };

test('bringing a copy in: two copies are never mixed, and two people cannot begin at once', async () => {
	const { db, sqlite, owner, start } = bringing();
	const both = await Promise.all([start('2026-01-01'), start('2026-01-01')]);
	const [begun] = both.filter((one) => 'id' in one) as { id: string }[];
	assert.equal(both.filter((one) => 'id' in one).length, 1);
	const restore = (await openRestore(db, owner, begun.id))!;
	assert.equal(sameCopy(restore, '2026-01-01'), true);
	assert.equal(sameCopy(restore, '2026-06-01'), false);
	assert.equal(sameCopy(restore, undefined), false);
	assert.throws(() => sqlite.exec(`INSERT INTO restore (id, collection_id, member_id, origin, made_at, started_at) VALUES ('other', '${HARBOR.id}', 'owner', '', '', 1)`), /UNIQUE/);

	await restoreRows(db, restore, 'items', [{ ...about, id: 'i1', accession: 'HS-0001', title: 'T', kind: 'letter' }]);
	await finishRestore(db, owner, restore, 0);
	assert.equal((await unfinishedRestores(db, owner)).length, 0);
	// One that was left over from before must not take out what has arrived.
	sqlite.exec(`INSERT INTO restore (id, collection_id, member_id, origin, made_at, started_at) VALUES ('stale', '${HARBOR.id}', 'owner', '', '', 1)`);
	await cancelRestore(db, owner, (await openRestore(db, owner, 'stale'))!);
	assert.deepEqual({ ...sqlite.prepare('SELECT (SELECT COUNT(*) FROM collection) AS c, (SELECT COUNT(*) FROM item) AS i').get() }, { c: 1, i: 1 });
});

test('bringing a copy in: visitors see nothing before the end, and approving still takes two', async () => {
	const { db, sqlite, owner, start } = bringing();
	const { id } = (await start('2026-01-01')) as { id: string };
	const restore = (await openRestore(db, owner, id))!;
	const lists: Record<string, Row[]> = {
		people: [{ ...about, id: 'p1', name: 'Someone', status: 'published', access: 'public', living: 0 }],
		places: [{ ...about, id: 'l1', name: 'Pond', status: 'published', access: 'public' }],
		findings: [
			{ ...about, id: 'n1', statement: 'S', certainty: 'likely', status: 'published' },
			{ ...about, id: 'n2', statement: 'Waiting', certainty: 'likely', status: 'review' }
		],
		items: [{ ...about, id: 'i1', accession: 'HS-0001', title: 'T', kind: 'letter', status: 'published', record_access: 'public', file_access: 'public' }],
		subjects: [
			{ item_id: 'i1', subject: 'Mills', uri: 'http://id.loc.gov/authorities/subjects/sh85085207' },
			{ item_id: 'i1', subject: 'Ponds', uri: 'javascript:alert(1)' }
		]
	};
	for (const [list, rows] of Object.entries(lists)) assert.ok(await restoreRows(db, restore, list, rows), list);
	const seen = async () => {
		const copy = await publicCopy(db, HARBOR.id, '');
		return [copy.people.length, copy.places.length, copy.findings.length, copy.items.length];
	};
	assert.deepEqual(await seen(), [0, 0, 0, 0]);
	for (const list of ['people', 'places', 'findings', 'items']) assert.equal(await releaseRows(db, restore, list, lists[list]), true, list);
	await finishRestore(db, owner, restore, 0);
	assert.deepEqual(await seen(), [1, 1, 1, 1]);
	assert.deepEqual((sqlite.prepare('SELECT uri FROM item_subject ORDER BY subject').all() as { uri: string }[]).map((row) => row.uri), ['http://id.loc.gov/authorities/subjects/sh85085207', '']);

	const waiting = sqlite.prepare("SELECT * FROM finding WHERE id = 'n2'").get() as Parameters<typeof approveFor>[3] & { revision: number };
	assert.equal(waiting.status, 'review');
	assert.equal((await approveFor(db, owner, 'finding', waiting, waiting.revision)).ok, false, 'not the person who brought it in');
	assert.equal((await approveFor(db, person('second', { steward: [HARBOR.id] }), 'finding', waiting, waiting.revision)).ok, true);
});

test('a copy for visitors, made again in the same folder, takes out what has been closed since', async () => {
	const bytes = Buffer.from('a photograph that was closed later');
	const photo = { id: 'f', item_id: 'i', sha256: hex(bytes), name: 'house.jpg', role: 'original', mime: 'image/jpeg', size: bytes.length };
	let open = true;
	let waiting = 2;
	const server = createServer((request, answer) => {
		if (request.url!.includes('/file/')) return answer.end(bytes);
		// The archive may still be looking inside new files.
		if (waiting-- > 0) return answer.end(JSON.stringify({ waiting: 5 }));
		answer.end(JSON.stringify({ lists: [], format: 'storywell-export', version: 3, scope: 'public', exported_at: '2026-01-01T00:00:00Z', site: { name: 'A', tagline: '', accent: '#000', contact: '', address: 'https://a.example' }, team: [], collection: { id: 'c', title: 'C' }, items: open ? [{ id: 'i', accession: 'HS-0001', title: 'T' }] : [], files: open ? [photo] : [] }));
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const to = mkdtempSync(join(tmpdir(), 'storywell-visitors-'));
	const { port } = server.address() as { port: number };
	const save = (scope: string) => promisify(execFile)(process.execPath, ['bin/storywell.mjs', 'export', '--from', `http://127.0.0.1:${port}`, '--key', 'k', '--to', to, ...(scope === 'public' ? ['--public', 'yes'] : [])]);
	try {
		await save('public');
		const [path] = ['files/HS-0001/house.jpg'].filter((one) => existsSync(join(to, one)));
		assert.ok(path, 'the photograph is in the first copy');
		open = false;
		assert.match((await save('public')).stdout, /files were taken out/);
		assert.equal(existsSync(join(to, path)), false);
		assert.ok(existsSync(join(to, 'index.html')));
		await assert.rejects(save('everything'), /may be on the web/);
	} finally {
		server.close();
		rmSync(to, { recursive: true });
	}
});
