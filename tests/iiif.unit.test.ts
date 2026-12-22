// What Storywell says to other library and museum systems, checked without a server.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { citations, creditLine, plainText } from '../src/lib/shared/cite.ts';
import { dcmiType, exactDate } from '../src/lib/shared/describe.ts';
import { rightsPage, rightsUse } from '../src/lib/shared/rights.ts';
import { RIGHTS } from '../src/lib/shared/vocab.ts';
import { pictureSize, recordingLength } from '../src/lib/server/measure.ts';
import { buildManifest, showsInViewer, type ManifestFacts, type Measured } from '../src/lib/server/iiif.ts';
import { allowsAnySite, fileForAnySite, publicFiles } from '../src/lib/server/public-files.ts';
import { ANONYMOUS } from '../src/lib/server/access.ts';
import { chooseFile } from '../src/lib/server/files.ts';
import { LOCATION } from '../src/lib/shared/photo.ts';
import { database } from './support/d1.mjs';

const reader = (bytes: Uint8Array) => async (offset: number, length: number) => bytes.slice(offset, offset + length);

test('dates: only a date that is certain is written as one', () => {
	assert.equal(exactDate('1903'), '1903');
	assert.equal(exactDate('March 18, 1903'), '1903-03-18');
	assert.equal(exactDate('March 1903'), '1903-03');
	for (const unsure of ['', 'about 1890', '1890s', '1899 or 1900', '1901-02', 'undated', 'February 30, 1903']) assert.equal(exactDate(unsure), null, unsure);
});

test('kinds: the shared list of types is used, and nothing is made up', () => {
	assert.equal(dcmiType('photograph', ['image/jpeg']), 'StillImage');
	assert.equal(dcmiType('oral_history', ['audio/mp4']), 'Sound');
});

test('citations: what is known is written, and what is not known is left out', () => {
	const item = { accession: 'HS-0001', title: 'Wage book', kind: 'official_record', creator: '', date_text: '', collection: 'Harbor Street Mill', archive: 'The Test Archive', url: 'https://archive.example/i/HS-0001' };
	const bare = citations(item);
	assert.deepEqual(bare.map((one) => one.style), ['Chicago', 'MLA', 'APA', 'Link']);
	for (const { runs } of bare) {
		assert.ok(plainText(runs).includes(item.url));
		assert.doesNotMatch(plainText(runs), /undefined|null|n\.d\.\s*n\.d|Unknown|Anonymous|\.\.|, ,/);
	}
	const full = citations({ ...item, creator: 'Bethel Church relief committee', date_text: 'about 1912' });
	for (const { runs, style } of full.slice(0, 3)) {
		assert.ok(plainText(runs).includes('Bethel Church relief committee'), `${style} keeps the name as it is written`);
		assert.ok(plainText(runs).includes('about 1912'), `${style} keeps the date as it is written`);
	}
	assert.equal(creditLine({ creator: '', rights_holder: '', collection: 'Harbor Street Mill', archive: 'The Test Archive' }), 'Harbor Street Mill. The Test Archive.');
});

test('rights: every statement on the list has a sentence and a page', () => {
	for (const code of Object.keys(RIGHTS)) {
		assert.match(rightsUse(code), /^[A-Z].*\.$/s, code);
		assert.match(rightsPage(code), /^https:\/\/rightsstatements\.org\//, code);
	}
});

test('measuring: the size of a picture is read from its first bytes', async () => {
	const png = new Uint8Array(33);
	png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0x41, 0, 0, 0, 0x7b]);
	assert.deepEqual(await pictureSize(reader(png)), { width: 321, height: 123 });
	// A telephone writes the picture on its side, and a note that says so.
	const exif = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
	const frame = [0xff, 0xc0, 0, 17, 8, 0, 0x7b, 1, 0x41, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
	assert.deepEqual(await pictureSize(reader(new Uint8Array([0xff, 0xd8, ...frame, ...new Array(40).fill(0), 0xff, 0xd9]))), { width: 321, height: 123 });
	assert.deepEqual(await pictureSize(reader(new Uint8Array([0xff, 0xd8, ...exif, ...frame, ...new Array(40).fill(0), 0xff, 0xd9]))), { width: 123, height: 321 });
	for (const junk of [new Uint8Array(0), new Uint8Array(5), new Uint8Array(5000), new Uint8Array([0xff, 0xd8, 0xff, 0xe1]), new TextEncoder().encode('<svg width="5"></svg>')]) {
		assert.equal(await pictureSize(reader(junk)), null);
		assert.equal(await recordingLength(reader(junk), junk.length), null);
	}
});

test('measuring: a file padded to be read forever is given up on', async () => {
	const padded = new Uint8Array(4 * 1024 * 1024).fill(0xff);
	padded[1] = 0xd8;
	let blocks = 0;
	const read = (offset: number, length: number) => (blocks++, reader(padded)(offset, length));
	assert.equal(await pictureSize(read), null);
	assert.ok(blocks < 5, `${blocks} blocks were read`);
});

test('measuring: the length of a recording is read from the file', async () => {
	const interview = new Uint8Array(readFileSync(new URL('../scripts/fixtures/sample-interview-public.m4a', import.meta.url)));
	const found = await recordingLength(reader(interview), interview.length);
	assert.ok(found && Math.abs(found.seconds - 61.5) < 0.2, JSON.stringify(found));
	const wav = new Uint8Array(44 + 16000);
	const view = new DataView(wav.buffer);
	wav.set(new TextEncoder().encode('RIFF'), 0);
	view.setUint32(4, 36 + 16000, true);
	wav.set(new TextEncoder().encode('WAVEfmt '), 8);
	[16, 1 | (1 << 16), 8000, 16000, 2 | (16 << 16)].forEach((value, at) => view.setUint32(16 + at * 4, value, true));
	wav.set(new TextEncoder().encode('data'), 36);
	view.setUint32(40, 16000, true);
	assert.equal((await recordingLength(reader(wav), wav.length))?.seconds, 1);
});

const file = (more: Partial<Measured>): Measured =>
	({ id: 'f1', name: 'front page.jpg', mime: 'image/jpeg', size: 1000, sha256: 'a'.repeat(64), thumb: false, web: null, width: null, height: null, picture: null, recording: null, ...more }) as Measured;
const facts = (files: Measured[], more: Partial<ManifestFacts['item']> = {}): ManifestFacts => ({
	item: {
		accession: 'HS-0001', local_id: '', title: 'Wage book', title_as_found: '', kind: 'photograph', summary: '', description: '', creator: '', publisher: '', date_text: 'about 1890',
		place: '', source: '', series: '', rights: 'NKC', rights_holder: '', rights_note: '', content_note: '', alt_text: '', ...more
	},
	collection: { slug: 'harbor', title: 'Harbor Street Mill', listed: 1 },
	subjects: [], fields: [], files, captioned: []
});
const place = { origin: 'https://archive.example', archive: 'The Test Archive' };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const build = (files: Measured[], more = {}) => buildManifest(facts(files, more), place) as any;

test('manifests: one canvas for each picture, the size of the original', () => {
	const manifest = build([
		file({ picture: { width: 4000, height: 3000 }, web: { mime: 'image/webp', width: 2000, height: 1500, size: 90 } as Measured['web'] }),
		file({ id: 'f2', name: 'scan.tif', mime: 'image/tiff', picture: { width: 6000, height: 4000 }, web: { mime: 'image/webp', width: 2000, height: 1333, size: 90 } as Measured['web'] })
	]);
	assert.equal(manifest.items.length, 2);
	assert.deepEqual([manifest.items[0].width, manifest.items[0].height], [4000, 3000]);
	const body = manifest.items[0].items[0].items[0].body;
	assert.equal(body.id, 'https://archive.example/iiif/file/f1/front%20page.jpg');
	assert.equal(manifest.items[0].items[0].items[0].target, manifest.items[0].id);
	const web = manifest.items[1].items[0].items[0].body;
	assert.equal(web.format, 'image/webp', 'a file that browsers cannot show stands behind its web copy');
	assert.equal(web.width, 2000);
	assert.equal(manifest.navDate, undefined, 'an uncertain date is not turned into a certain one');
	assert.equal(manifest.rights, 'http://rightsstatements.org/vocab/NKC/1.0/');
});

test('manifests: nothing to show means no manifest, and a document says what it is', () => {
	assert.equal(build([]), null);
	assert.equal(build([file({ mime: 'application/zip', name: 'a.zip' })]), null);
	const pdf = file({ id: 'doc', mime: 'application/pdf', name: 'letter.pdf' });
	assert.equal(build([pdf]), null);
	const manifest = build([pdf, file({ id: 'th', thumb: true, picture: { width: 400, height: 550 } })]);
	assert.match(manifest.items[0].label.en[0], /^First page, small copy/);
	assert.equal(manifest.rendering[0].id, 'https://archive.example/iiif/file/doc/letter.pdf');
	assert.deepEqual(build([file({ picture: { width: 4, height: 3 } })], { content_note: 'Harmful words.' }).summary.none, ['Harmful words.']);
});

test('manifests: only a collection open to any website has them', () => {
	for (const closed of ['[]', '', null, undefined, 'nonsense', '["https://museum.example"]', '{"*":1}']) assert.equal(allowsAnySite(closed), false, String(closed));
	assert.equal(allowsAnySite('["*"]'), true);
	assert.equal(showsInViewer('["*"]', [file({})]), true);
	assert.equal(showsInViewer('[]', [file({})]), false);
	assert.equal(showsInViewer('["*"]', []), false);
});

test('files: lists for other systems give out exactly what the file route would', async () => {
	const { db, add } = database();
	add('collection', { id: 'c', slug: 'c', prefix: 'C', title: 'C', embed_sites: '["*"]' });
	const mimes = { photo: 'image/jpeg', web: 'image/webp', copy: 'image/jpeg', sound: 'audio/mpeg', video: 'video/quicktime', paper: 'application/pdf', unknown: 'application/octet-stream' };
	for (const [sha256, mime] of Object.entries(mimes)) add('blob', { sha256, size: 10, mime });
	const expected: Record<string, string | null> = {};
	let n = 0;
	for (const sha256 of ['photo', 'sound', 'video', 'paper', 'unknown']) {
		for (const location of [null, LOCATION.none, LOCATION.found, LOCATION.unsure]) {
			for (const original_open of [0, 1]) {
				for (const web of [false, true]) {
					for (const copy of [false, true]) {
						for (const priv of [false, true]) {
							for (const file_access of ['public', 'stewards']) {
								const id = `f${n++}`;
								add('item', { id: `i${id}`, collection_id: 'c', accession: id, title: id, status: 'published', record_access: 'public', file_access });
								add('file', { id, item_id: `i${id}`, sha256, name: 'IMG_1.jpg', location, original_open });
								if (web) add('rendition', { file_id: id, sha256: 'web', width: 100, height: 80 });
								if (copy) add('access_copy', { file_id: id, sha256: 'copy', name: 'copy.jpg' });
								if (priv) add('cue', { item_id: `i${id}`, file_id: id, start_ms: 0, end_ms: 1, body: 'x', restricted: 1 });
								expected[id] = (await chooseFile(db as unknown as D1Database, ANONYMOUS, id, { original: false, listing: true }))?.sha256 ?? null;
							}
						}
					}
				}
			}
		}
	}
	const listed = await publicFiles(db as unknown as D1Database, Object.keys(expected).map((id) => `i${id}`));
	for (const [id, sha] of Object.entries(expected)) assert.equal(listed.get(`i${id}`)?.[0].sha256 ?? null, sha, id);
	// The rule this protects: a photograph that says where it was taken is never listed or sent.
	const held = Object.keys(expected).filter((id) => expected[id] === 'web');
	assert.ok(held.length > 0);
	assert.equal(listed.get(`i${held[0]}`)![0].name, 'IMG_1.webp');
	const env = { DB: db, FILES: null } as unknown as Env;
	assert.equal((await fileForAnySite(env, held[0], false))?.sha256, 'web');
});
