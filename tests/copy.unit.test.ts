// What a copy holds, and how it is written down. The rest is in tests/e2e/copies.test.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { buildTool } from '../scripts/build-tool.mjs';
import { calendar, missingAccounts, reminders } from '../src/lib/shared/accounts.ts';
import { decodePath, encodePath, leftOver, plan, readManifest, safePath, seal } from '../src/lib/shared/copy/bag.ts';
import { safeName, withPaths } from '../src/lib/shared/copy/names.ts';
import { COPY_TABLES, NOT_COPIED, type Copy, type Row } from '../src/lib/shared/copy/tables.ts';
import { readEndpoint, regionOf } from '../src/lib/shared/storage.ts';
import { zipEnd, zipHeader, type ZipEntry } from '../src/lib/shared/zip.ts';
import { readZip } from '../src/lib/client/shelf.ts';
import { closeBox, openBox } from '../src/lib/server/box.ts';
import { SCHEMA_VERSION } from '../src/lib/server/schema-version.ts';
import { signed } from '../src/lib/server/s3.ts';

const db = new DatabaseSync(':memory:');
for (const name of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${name}`, 'utf8'));
const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((row) => row.name);
const columns = (table: string) => db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; notnull: number }[];

test('every table is in a copy, or there is a reason why not', () => {
	for (const table of tables) {
		const copied = COPY_TABLES.some((one) => one.name === table);
		assert.ok(copied !== Object.hasOwn(NOT_COPIED, table), `${table} must be in exactly one of COPY_TABLES and NOT_COPIED`);
	}
});

test('a copy says which version of the database it is from', () => {
	assert.equal(SCHEMA_VERSION, Math.max(...readdirSync('migrations').map((name) => parseInt(name, 10))));
});

test('a copy says which members, collections and files its columns point at', () => {
	const seen = new Set<string>();
	for (const table of COPY_TABLES) {
		const links = db.prepare(`PRAGMA foreign_key_list(${table.name})`).all() as { table: string; from: string }[];
		const needed = new Set(columns(table.name).filter((column) => column.notnull).map((column) => column.name));
		for (const link of links) {
			const where = `${table.name}.${link.from}`;
			if (table.leaveOut?.includes(link.from)) continue;
			if (link.table === 'member') {
				assert.ok(table.people?.includes(link.from), `${where} names a member, so it belongs in people`);
				assert.ok(!needed.has(link.from), `${where} is emptied when a copy comes back, so it must be allowed to be empty`);
			} else if (link.table === 'collection') assert.equal(link.from, 'collection_id', where);
			else if (link.table === 'blob') assert.match(link.from, /sha256$/, `${where} must end in sha256, so that its file is looked for`);
			else {
				assert.equal(table.refs?.[link.from], link.table, `${where} points at ${link.table}`);
				assert.ok(seen.has(link.table) || link.table === table.name, `${link.table} must come back before ${table.name}`);
			}
		}
		for (const column of [...(table.people ?? []), ...(table.leaveOut ?? []), ...Object.keys(table.refs ?? {})]) {
			assert.ok(columns(table.name).some((one) => one.name === column), `${table.name}.${column} does not exist`);
		}
		// It runs, with a collection that is not there.
		db.prepare(`SELECT ${table.name}.*${table.also ? `, ${table.also}` : ''} FROM ${table.from}`).all('none');
		seen.add(table.name);
	}
});

test('file names are safe on every system, and two files never share one', () => {
	assert.equal(safeName('Letter: "from" <Martha>?.tif'), 'Letter from Martha.tif');
	assert.ok(safePath(`files/${safeName('../../etc/passwd')}`));
	assert.equal(safeName('CON.txt'), '_CON.txt');
	assert.equal(safeName('...'), 'file');
	assert.equal(safeName('name. . .'), 'name');
	assert.ok(safeName(`${'long '.repeat(100)}.jpeg`).length <= 120);
	const items: Row[] = [{ id: 'a', accession: 'HS-0001' }];
	const file = (name: string, role = 'original'): Row => ({ item_id: 'a', name, role, mime: 'image/jpeg' });
	assert.deepEqual(
		withPaths([file('Scan.jpg'), file('scan.JPG'), file('Scan.jpg', 'web_copy'), file('no ending')], items).map((one) => one.path),
		['files/HS-0001/Scan.jpg', 'files/HS-0001/scan (2).JPG', 'files/HS-0001/web copies/Scan.jpg', 'files/HS-0001/no ending.jpg']
	);
});

test('a list of fingerprints comes back as it was written, and one that would leave the folder is refused', () => {
	const odd = '100% sure\nof it';
	assert.equal(decodePath(encodePath(odd)), odd);
	const sha = 'a'.repeat(64);
	const [good, up, absolute, drive, broken] = readManifest(`${sha}  data/files/HS-0001/x.jpg\n${sha}  data/../../x\n${sha}  /etc/passwd\n${sha}  C:\\x\nnonsense\n`);
	assert.deepEqual(good, { path: 'data/files/HS-0001/x.jpg', sha256: sha, safe: true });
	for (const one of [up, absolute, drive, broken]) assert.equal(one.safe, false, one.path);
	assert.deepEqual(leftOver([{ path: 'data/files/a/old.jpg', sha256: sha }, { path: 'data/catalog/items.csv', sha256: sha }], [{ path: 'data/files/a/new.jpg' }]).map((one) => one.path), ['data/files/a/old.jpg']);
});

const small: Copy = {
	format: 'storywell-export',
	version: 3,
	exported_at: '2026-12-22T00:00:00.000Z',
	scope: 'everything',
	site: { name: 'Test', tagline: '', accent: '#000000', contact: '', address: 'https://archive.example' },
	team: [],
	collection: { id: 'c', title: 'Letters </script><script>alert(1)</script>' },
	items: [{ id: 'a', accession: 'HS-0001', title: '=SUM(A1)', status: 'published' }],
	files: [{ id: 'f', item_id: 'a', sha256: 'b'.repeat(64), name: 'one.jpg', role: 'original', mime: 'image/jpeg', size: 3 }]
};

test('a copy is a bag that other tools can check, and its pages cannot be tricked by a title', async () => {
	const { files, texts } = plan(small);
	const hash = (value: string) => createHash('sha256').update(value).digest('hex');
	const entries = [...files.map((file) => ({ path: file.path, sha256: String(file.sha256), size: 3 })), ...texts.map((one) => ({ path: one.path, sha256: hash(one.text), size: one.text.length }))];
	const tags = await seal(small, entries, hash);
	assert.deepEqual(tags.map((one) => one.path), ['bagit.txt', 'bag-info.txt', 'manifest-sha256.txt', 'tagmanifest-sha256.txt']);
	const payload = readManifest(tags[2].text);
	assert.ok(payload.every((one) => one.safe && one.path.startsWith('data/')));
	assert.equal(payload.length, entries.filter((one) => one.path.startsWith('data/')).length);
	assert.match(tags[1].text, new RegExp(`Payload-Oxum: \\d+\\.${payload.length}\n`));
	for (const one of texts.filter((one) => /\.(html|js)$/.test(one.path))) assert.doesNotMatch(one.text, /<script>alert/, one.path);
	assert.match(texts.find((one) => one.path === 'data/catalog/items.csv')!.text, /'=SUM/, 'a spreadsheet must not run a title as a formula');
});

test('ZIP files open in the system’s own unzip, and are read back whole', async () => {
	const parts: Blob[] = [];
	const entries: ZipEntry[] = [];
	let at = 0;
	for (const [path, text, crc32] of [['a/Zoë.txt', 'hello', 0x3610a686], ['a/empty.txt', '', 0]] as const) {
		const entry = { path, size: text.length, crc32, offset: at, at: new Date(2026, 11, 22) };
		const header = zipHeader(entry);
		parts.push(new Blob([header, text]));
		at += header.length + text.length;
		entries.push(entry);
	}
	const zip = new Blob([...parts, ...zipEnd(entries, at)]);
	const shelf = await readZip(zip);
	assert.deepEqual([...shelf.keys()], ['a/Zoë.txt', 'a/empty.txt']);
	assert.equal(await (await shelf.get('a/Zoë.txt')!.open()).text(), 'hello');
	const folder = mkdtempSync(join(tmpdir(), 'storywell-zip-'));
	try {
		writeFileSync(join(folder, 'x.zip'), Buffer.from(await zip.arrayBuffer()));
		assert.match(execFileSync('unzip', ['-t', join(folder, 'x.zip')], { encoding: 'utf8' }), /No errors detected/);
		// One made by another program, squeezed.
		writeFileSync(join(folder, 'long.txt'), 'squeeze me '.repeat(500));
		execFileSync('zip', ['-q', 'y.zip', 'long.txt'], { cwd: folder });
		const other = await readZip(new Blob([readFileSync(join(folder, 'y.zip'))]));
		assert.equal((await other.get('long.txt')!.open()).size, 5500);
	} finally {
		rmSync(folder, { recursive: true });
	}
	await assert.rejects(readZip(new Blob(['not a zip'])), /damaged/);
});

test('ZIP files past four gigabytes use the long form', () => {
	const size = 5 * 1024 ** 3;
	const entry = { path: 'film.mov', size, crc32: 1, offset: 6 * 1024 ** 3, at: new Date() };
	const header = new DataView(zipHeader(entry).buffer);
	assert.equal(header.getUint32(18, true), 0xffffffff);
	assert.equal(Number(header.getBigUint64(30 + 8 + 4, true)), size);
	assert.equal(zipEnd([entry], entry.offset + size).length, 4, 'the list, the long end, where that is, and the end');
});

test('storage: requests are signed the way Amazon’s own examples are', async () => {
	const store = { endpoint: 'https://examplebucket.s3.amazonaws.com', region: 'us-east-1', bucket: '', keyId: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
	const now = new Date('2013-05-24T00:00:00Z');
	const get = await signed(store, 'GET', 'test.txt', { now, headers: { range: 'bytes=0-9' } });
	assert.match(get.headers.authorization, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
	const put = await signed(store, 'PUT', 'test$file.text', { now, sha256: '44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072', headers: { date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' } });
	assert.match(put.headers.authorization, /Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd$/);
	const list = await signed(store, 'GET', '', { now, query: { 'max-keys': '2', prefix: 'J' } });
	assert.match(list.headers.authorization, /Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
});

test('storage: addresses are tidied, and unsafe ones are refused', () => {
	assert.deepEqual(readEndpoint('s3.us-east-005.backblazeb2.com', false), { endpoint: 'https://s3.us-east-005.backblazeb2.com' });
	assert.ok('problem' in readEndpoint('http://s3.example.org', false));
	assert.ok('endpoint' in readEndpoint('http://nas.office:9000', true));
	assert.ok('problem' in readEndpoint('https://user:pass@s3.example.org', false));
	assert.equal(regionOf('https://s3.us-east-005.backblazeb2.com'), 'us-east-005');
	assert.equal(regionOf('s3.eu-central-1.wasabisys.com'), 'eu-central-1');
	assert.equal(regionOf('s3.eu-west-2.amazonaws.com/'), 'eu-west-2');
	assert.equal(regionOf('nas.office:9000'), 'us-east-1');
});

test('a storage key is locked with the setup key, for one collection', async () => {
	const env = { SETUP_KEY: 'one' } as Env;
	const box = await closeBox(env, 'a', 'the secret');
	assert.ok(!box.includes('secret'));
	assert.equal(await openBox(env, 'a', box), 'the secret');
	assert.equal(await openBox(env, 'b', box), null);
	assert.equal(await openBox({ SETUP_KEY: 'two' } as Env, 'a', box), null);
});

test('reminders are a calendar file, and a card or a web address that ends has one', () => {
	const today = new Date('2026-12-22T00:00:00Z');
	const list = reminders({ domain: 'archive.example', domain_renews: '2027-05-01', payment_until: 'soon' }, 'The Harbor, Street; Archive', 'https://archive.example', today);
	assert.deepEqual(list.map((one) => [one.uid, one.on]), [['domain', '2027-05-01'], ['copy', '2027-03-01']]);
	const text = calendar(list, 'archive.example', today);
	assert.match(text, /SUMMARY:Renew the web address of The Harbor\\, Street\\; Archive\r\n/);
	assert.ok(text.split('\r\n').every((line) => Buffer.byteLength(line) <= 75));
	assert.equal(missingAccounts({ running: 'x', hosting_email: 'x', hosting_people: 'x', payment: 'x' }).length, 1);
});

test('the one-file tool is up to date', async () => {
	assert.equal(readFileSync('bin/storywell.mjs', 'utf8'), await buildTool(), 'run: npm run build:tool');
});
