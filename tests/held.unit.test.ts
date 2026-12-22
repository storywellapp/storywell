// Files that say where they were made stay with the stewards, whatever kind they
// are, and a picture put in place of another is seen by a second person first.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ANONYMOUS, type Viewer } from '../src/lib/server/access.ts';
import { blobKey, checkLocation, chooseFile, chooseFiles, lookInside, serveFile } from '../src/lib/server/files.ts';
import type { ItemRow } from '../src/lib/server/items.ts';
import { publicFiles } from '../src/lib/server/public-files.ts';
import { countKeptBack, listKeptBack, loadScans, saveWebCopy, setOriginalOpen } from '../src/lib/server/scans.ts';
import { LOCATION } from '../src/lib/shared/photo.ts';
import { splitStatements } from '../src/lib/shared/sql.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';
// @ts-expect-error plain JavaScript
import { exif, jpeg, movie, pdf, placeNotes, webp } from './support/photos.mjs';

const ana: Viewer = { ...ANONYMOUS, memberId: 'ana', name: 'Ana', steward: ['mill'] };
const here = jpeg({ exif: exif({ place: true }) }) as Buffer;

/** A stand-in for storage. */
function storage() {
	const kept = new Map<string, { bytes: Uint8Array; mime: string }>();
	let broken = false;
	const bucket = {
		get: async (key: string, options?: { range?: { offset: number; length: number } }) => {
			if (broken) throw new Error('Storage is down');
			const found = kept.get(key);
			if (!found) return null;
			const { offset = 0, length = found.bytes.length } = options?.range ?? {};
			const part = found.bytes.slice(offset, offset + length);
			return { arrayBuffer: async () => part.buffer, body: part };
		},
		head: async (key: string) => {
			const found = kept.get(key);
			return found ? { size: found.bytes.length, httpMetadata: { contentType: found.mime } } : null;
		}
	};
	return { bucket: bucket as unknown as R2Bucket, kept, breakDown: (value: boolean) => (broken = value) };
}

function world({ second = 1, status = 'published' } = {}) {
	const { db, add, sqlite } = database();
	const files = storage();
	add('collection', { id: 'mill', slug: 'mill', prefix: 'HS', title: 'The Mill', second_review: second });
	for (const id of ['ana', 'ben']) add('member', { id, name: id });
	const send = (bytes: Uint8Array, mime: string) => {
		const sha256 = createHash('sha256').update(bytes).digest('hex');
		if (!files.kept.has(blobKey(sha256))) {
			files.kept.set(blobKey(sha256), { bytes: new Uint8Array(bytes), mime });
			add('blob', { sha256, size: bytes.length, mime });
			add('upload_proof', { sha256, owner: 'member:ana' });
		}
		return sha256;
	};
	const item = (id: string, bytes: Uint8Array, mime: string, more: Record<string, unknown> = {}, file: Record<string, unknown> = {}) => {
		add('item', { id, collection_id: 'mill', accession: id, title: id, kind: 'photograph', status, record_access: 'public', file_access: 'public', submitted_by: 'ben', ...more });
		add('file', { id: `${id}-file`, item_id: id, sha256: send(bytes, mime), name: `${id}.bin`, ...file });
		return `${id}-file`;
	};
	const row = (table: string, id: string) => sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown>;
	const open = async (id: string) => ({ item: row('item', id) as unknown as ItemRow, file: (await loadScans(db, id))[0] });
	return { db: db as D1Database, env: { DB: db, FILES: files.bucket } as unknown as Env, add, sqlite, send, item, row, open, ...files };
}

const kinds: [string, Uint8Array, string][] = [
	['video', movie({ notes: [placeNotes.short] }), 'video/quicktime'],
	['sound', movie({ brand: 'M4A ', notes: [placeNotes.named] }), 'audio/mp4'],
	['paper', pdf(['/Subtype /Image /Filter /DCTDecode', here]), 'application/pdf'],
	['plate', Buffer.from(`8BPS\0\x01${'\0'.repeat(60)}`, 'latin1'), 'image/vnd.adobe.photoshop'],
	['unknown', Buffer.from('\x01\x02\x03\x04'.repeat(30), 'latin1'), 'application/octet-stream']
];

test('files: one that carries a place, or may do, reaches no visitor, whatever kind it is', async () => {
	const w = world();
	for (const [name, bytes, mime] of kinds) {
		const id = w.item(name, bytes, mime);
		assert.equal(await chooseFile(w.db, ANONYMOUS, id, { original: false }), null, `${name}: nobody has looked inside, and there is no way to look`);
		assert.ok(await chooseFile(w.db, ANONYMOUS, id, { original: false, listing: true }), `${name} is listed until someone looks`);
		await assert.rejects(serveFile(w.env, ANONYMOUS, id, new Request('http://archive.example/'), false), { status: 404 }, name);
		assert.equal(w.row('file', id).location, name === 'plate' || name === 'unknown' ? LOCATION.unsure : LOCATION.found, `${name}: the answer is kept`);
		assert.equal((await chooseFiles(w.db, ANONYMOUS, [id])).size, 0, `${name} is not listed any more`);
		assert.equal((await publicFiles(w.db, [name])).size, 0, name);
		assert.ok(await chooseFile(w.db, ana, id), `${name}: a steward keeps the original`);
		w.sqlite.exec(`UPDATE file SET original_open = 1 WHERE id = '${id}'`);
		assert.ok(await chooseFile(w.db, ANONYMOUS, id, { original: false, bucket: w.bucket }), `${name}: a steward let visitors have it`);
	}
	const plain = w.item('plain', pdf(['/Filter /FlateDecode', Buffer.alloc(9)]), 'application/pdf');
	assert.equal((await serveFile(w.env, ANONYMOUS, plain, new Request('http://archive.example/'), false)).status, 200, 'an ordinary PDF');
});

test('files: when storage does not answer, the file is held back and nothing is remembered', async () => {
	const w = world();
	const id = w.item('letter', pdf(), 'application/pdf');
	w.breakDown(true);
	assert.equal(await chooseFile(w.db, ANONYMOUS, id, { bucket: w.bucket }), null);
	assert.equal(w.row('file', id).location, null);
	w.breakDown(false);
	assert.ok(await chooseFile(w.db, ANONYMOUS, id, { bucket: w.bucket }));
	assert.equal(await checkLocation(w.db, w.bucket, 'never sent', 5), LOCATION.unsure);
});

test('files: the Desk says which published files are kept back, and only those', async () => {
	const w = world();
	for (const [name, bytes, mime] of kinds) w.item(name, bytes, mime);
	w.item('plain', Buffer.from('Notes'), 'text/plain');
	w.item('draft', movie({ notes: [placeNotes.threeG] }), 'video/mp4', { status: 'draft' });
	w.item('closed', movie({ notes: [placeNotes.short], sound: 70 }), 'video/mp4', { file_access: 'stewards' });
	const copied = w.item('copied', movie({ notes: [placeNotes.short], sound: 80 }), 'video/mp4');
	w.add('access_copy', { file_id: copied, sha256: w.send(movie(), 'video/mp4'), name: 'copy.mp4' });
	const drawn = w.item('drawn', here, 'image/jpeg');
	w.add('rendition', { file_id: drawn, sha256: w.send(webp(), 'image/webp'), width: 9, height: 9 });
	assert.equal(await countKeptBack(w.db, 'mill'), 0);
	await lookInside(w.env, 1);
	assert.equal((w.sqlite.prepare("SELECT status FROM item JOIN file ON file.item_id = item.id WHERE file.location IS NOT NULL").get() as { status: string }).status, 'published', 'published ones come first');
	await lookInside(w.env, 100, 'mill');
	const listed = (await listKeptBack(w.db, 'mill')).map((file) => file.accession);
	assert.deepEqual(listed, kinds.map(([name]) => name).sort());
	assert.equal(await countKeptBack(w.db, 'mill'), kinds.length);
	assert.equal(await countKeptBack(w.db, 'other'), 0);
	const { item, file } = await w.open('paper');
	await setOriginalOpen(w.db, ana, item, file, true);
	assert.equal(await countKeptBack(w.db, 'mill'), kinds.length - 1);
});

test('files: answers from before Storywell could read every kind are looked for again', () => {
	const sqlite = new DatabaseSync(':memory:');
	const folder = new URL('../migrations/', import.meta.url);
	const run = (name: string) => splitStatements(readFileSync(new URL(name, folder), 'utf8')).forEach((sql) => sqlite.prepare(sql).run());
	const all = readdirSync(folder).sort();
	all.filter((name) => name < '0006').forEach(run);
	sqlite.exec(`INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('c', 'c', 'C', 'C', 0);
		INSERT INTO item (id, collection_id, accession, title, kind, created_at, updated_at) VALUES ('i', 'c', 'C-1', 'i', 'video', 0, 0);
		INSERT INTO blob (sha256, size, mime, created_at) VALUES ('s', 1, 'video/mp4', 0);`);
	for (const location of [0, 1, 2]) sqlite.exec(`INSERT INTO file (id, item_id, sha256, name, created_at, location) VALUES ('f${location}', 'i', 's', 'x', 0, ${location})`);
	all.filter((name) => name >= '0006').forEach(run);
	assert.deepEqual(sqlite.prepare('SELECT location FROM file ORDER BY id').all().map((row) => row.location), [null, 1, 2]);
});

test('review: a first web copy or small picture on a published item is seen by a second person', async () => {
	const w = world();
	const web = () => ({ sha256: w.send(webp(), 'image/webp'), width: 20, height: 10 });
	w.item('first', here, 'image/jpeg');
	let { item, file } = await w.open('first');
	assert.deepEqual(await saveWebCopy(w.env, ana, item, file, { width: 40, height: 20 }), { movedToReview: false }, 'its size is nothing visitors see');
	assert.deepEqual(await saveWebCopy(w.env, ana, item, file, { width: 40, height: 20, web: web() }), { movedToReview: true });
	assert.equal(w.row('item', 'first').status, 'review');
	assert.equal(w.row('item', 'first').submitted_by, 'ana', 'so Ana cannot approve it');

	w.item('small', here, 'image/jpeg');
	({ item, file } = await w.open('small'));
	assert.deepEqual(await saveWebCopy(w.env, ana, item, file, { width: 40, height: 20, thumbSha256: w.send(webp(), 'image/webp') }), { movedToReview: true });
	assert.equal(w.row('item', 'small').status, 'review');

	// One already waiting: whoever adds the copy cannot approve it, and the other steward has to look again.
	w.item('waiting', here, 'image/jpeg', { status: 'review' });
	({ item, file } = await w.open('waiting'));
	const seen = Number(w.row('item', 'waiting').revision);
	await saveWebCopy(w.env, ana, item, file, { web: web() });
	assert.equal(w.row('item', 'waiting').submitted_by, 'ana');
	assert.ok(Number(w.row('item', 'waiting').revision) > seen);

	const alone = world({ second: 0 });
	alone.item('first', here, 'image/jpeg');
	({ item, file } = await alone.open('first'));
	assert.deepEqual(await saveWebCopy(alone.env, ana, item, file, { web: { sha256: alone.send(webp(), 'image/webp'), width: 20, height: 10 } }), { movedToReview: false });
	assert.equal(alone.row('item', 'first').status, 'published');
});

test('review: the item is hidden before its picture changes, so a failure half way shows nobody anything', async () => {
	const w = world();
	w.item('porch', here, 'image/jpeg', {}, { location: 1 });
	const { item, file } = await w.open('porch');
	w.sqlite.exec("CREATE TRIGGER stop_open BEFORE UPDATE OF original_open ON file BEGIN SELECT RAISE(ABORT, 'stopped'); END; CREATE TRIGGER stop_copy BEFORE INSERT ON rendition BEGIN SELECT RAISE(ABORT, 'stopped'); END;");
	await assert.rejects(setOriginalOpen(w.db, ana, item, file, true), /stopped/);
	assert.equal(w.row('item', 'porch').status, 'review');
	w.sqlite.exec("UPDATE item SET status = 'published' WHERE id = 'porch'");
	await assert.rejects(saveWebCopy(w.env, ana, item, file, { web: { sha256: w.send(webp(), 'image/webp'), width: 20, height: 10 } }), /stopped/);
	assert.equal(w.row('item', 'porch').status, 'review');
});
