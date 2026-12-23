// Scans and photographs: web copies, places hidden in pictures, pages of one
// item, and words read by software or typed by a person.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { anonymous, ORIGIN } from '../support/client.mjs';
import { FAMILIES, HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';
import { jpeg, movie, placeNotes, webp, withPlace } from '../support/photos.mjs';

// The database commands between requests are slow on a busy machine, and the
// server may close an idle connection meanwhile. Those requests are sent again.
const plainFetch = globalThis.fetch;
globalThis.fetch = (...request) =>
	plainFetch(...request).catch((error) => {
		if (!['ECONNRESET', 'UND_ERR_SOCKET', 'EPIPE'].includes(error.cause?.code)) throw error;
		return plainFetch(...request);
	});

const visitor = anonymous();
const ada = await steward('Ada Scans');
const ben = await steward('Ben Scans');
const cass = await member('Cass Contributor', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
const family = await member('Fay Relative', { circles: [FAMILIES] });
const YES = { rights: 'on', people: 'on', harm: 'on', accuracy: 'on' };

let counter = 0;
/** Different bytes each time, so that no two pictures share a fingerprint. */
const unique = (bytes) => Buffer.concat([bytes, Buffer.from(`tail ${++counter}`)]);
const upload = async (person, bytes, mime) => {
	const hash = sha256(bytes);
	const response = await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=${encodeURIComponent(mime)}&step=single`, {
		method: 'PUT',
		headers: person.headers({ origin: ORIGIN }),
		body: bytes
	});
	assert.equal(response.status, 200, await response.text());
	return hash;
};
const webCopy = async (person, bytes = unique(webp())) => ({ sha256: await upload(person, bytes, 'image/webp'), width: 2000, height: 1500 });
async function add(person, { original = unique(jpeg()), mime = 'image/jpeg', name = 'picture.jpg', web = true, title = 'A picture', ...rest } = {}) {
	const file = { sha256: await upload(person, original, mime), name, width: 4000, height: 3000, web: web ? await webCopy(person) : null };
	const { status, data } = await person.json('/desk/api/items', { collectionId: HARBOR, title, kind: 'photograph', file, ...rest });
	assert.equal(status, 200, JSON.stringify(data));
	return { ...data, file: fileOf(data.id), original, web: file.web };
}
const fileOf = (id) => sql(`SELECT id FROM file WHERE item_id = '${id}' AND role = 'original' ORDER BY sort`)[0].id;
async function publish(id, access = { record_access: 'public', file_access: 'public' }) {
	await ada.form(`/desk/items/${id}?/access`, access);
	await ada.form(`/desk/items/${id}?/submit`, YES);
	const approved = await ben.approve(`/desk/items/${id}`);
	assert.equal(approved.type, 'success', JSON.stringify(approved.value));
}
const fetchBytes = async (person, path) => {
	const response = await person.get(path);
	return { status: response.status, type: response.headers.get('content-type'), name: response.headers.get('content-disposition'), hash: sha256(Buffer.from(await response.arrayBuffer())) };
};
const status = (id) => sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status;

test('web copies: the smaller picture is shown, and the original is untouched', async () => {
	const item = await add(ada);
	await publish(item.id);
	const small = await fetchBytes(visitor, `/file/${item.file}/picture.jpg?size=web`);
	assert.equal(small.hash, item.web.sha256);
	assert.equal(small.type, 'image/webp');
	const whole = await fetchBytes(visitor, `/file/${item.file}/picture.jpg`);
	assert.equal(whole.hash, sha256(item.original));
	const { body } = await visitor.text(`/i/${item.accession}`);
	// The page keeps room by the size of the original, which has the same shape.
	assert.match(body, /picture\.jpg\?size=web"[^>]* width="4000" height="3000"/);
});

test('web copies: a picture without one falls back to the original', async () => {
	const item = await add(ada, { web: false });
	await publish(item.id);
	assert.equal((await fetchBytes(visitor, `/file/${item.file}/x?size=web`)).hash, sha256(item.original));
});

test('web copies: they open to exactly the people the file opens to', async () => {
	const item = await add(ada);
	const path = `/file/${item.file}/x?size=web`;
	assert.equal((await visitor.get(path)).status, 404, 'a draft');
	assert.equal((await cass.get(path)).status, 404, 'a draft someone else added');
	assert.equal((await ada.get(path)).status, 200);
	await publish(item.id, { record_access: 'public', file_access: 'circle', file_circle: FAMILIES });
	assert.equal((await visitor.get(path)).status, 404, 'a file for a circle');
	assert.equal((await family.get(path)).status, 200);
	await ada.form(`/desk/items/${item.id}?/withdraw`, { tombstone: '' });
	assert.equal((await family.get(path)).status, 404, 'withdrawn');
});

test('web copies: what reads an iPhone’s picture comes from this archive, with its license', async () => {
	const folder = '_app/immutable/workers';
	const built = new URL(`../../.svelte-kit/output/client/${folder}/`, import.meta.url);
	const [worker] = readdirSync(built).filter((name) => name.endsWith('.js'));
	const [program] = readdirSync(new URL('assets/', built)).filter((name) => name.endsWith('.wasm'));
	for (const name of [worker, `assets/${program}`]) {
		const got = await fetchBytes(visitor, `/${folder}/${name}`);
		assert.equal(got.status, 200, name);
		assert.equal(got.hash, sha256(readFileSync(new URL(name, built))), name);
	}
	assert.match((await fetchBytes(visitor, `/${folder}/${worker}`)).type, /javascript/, 'or the browser refuses to run it');
	assert.match((await visitor.text('/licenses/libheif.txt')).body, /GNU LESSER GENERAL PUBLIC LICENSE/);
});

test('web copies: a scanned page and an iPhone’s picture wait on the Scans page until they have one', async () => {
	const fixture = (name) => unique(readFileSync(new URL(`../fixtures/pictures/${name}`, import.meta.url)));
	for (const [name, mime] of [['g4_orientation_6.tif', 'image/tiff'], ['turned.heic', 'image/heic']]) {
		const item = await add(ada, { original: fixture(name), mime, name, web: false });
		const waits = async () => (await ada.text('/desk/scans')).body.includes(item.accession);
		assert.ok(await waits(), name);
		assert.equal((await ada.json(`/desk/api/files/${item.file}/web`, { width: 590, height: 88, web: await webCopy(ada) })).status, 200);
		assert.ok(!(await waits()), `${name} is done`);
		await publish(item.id);
		assert.equal((await fetchBytes(visitor, `/file/${item.file}/${name}?size=web`)).type, 'image/webp', name);
	}
});

test('places: a photograph that says where it was taken reaches visitors only as a copy that does not', async () => {
	const original = unique(withPlace(jpeg()));
	const item = await add(ada, { original, name: 'IMG_0042.jpg' });
	assert.match((await ada.text(`/desk/items/${item.id}`)).body, /This picture carries the place where it was taken/);
	await publish(item.id);
	for (const query of ['', '?download', '?size=web', '?size=full&copy=0']) {
		const got = await fetchBytes(visitor, `/file/${item.file}/IMG_0042.jpg${query}`);
		assert.equal(got.hash, item.web.sha256, `visitor, ${query || 'plain'}`);
	}
	assert.match((await fetchBytes(visitor, `/file/${item.file}/x?download`)).name, /IMG_0042\.webp/);
	assert.equal((await fetchBytes(ada, `/file/${item.file}/x`)).hash, sha256(original), 'a steward keeps the original');
	const page = await visitor.text(`/i/${item.accession}`);
	assert.match(page.body, /Download this picture/);
	const data = await visitor.text(`/i/${item.accession}/__data.json`);
	for (const body of [page.body, data.body]) {
		assert.doesNotMatch(body, /where it was taken|"location"/, 'visitors are not told why');
		assert.doesNotMatch(body, new RegExp(sha256(original)));
	}
});

test('places: with no copy to show, visitors get nothing, and it looks like a missing file', async () => {
	const item = await add(ada, { original: unique(withPlace(jpeg())), web: false });
	await publish(item.id);
	for (const query of ['', '?download', '?size=web']) assert.equal((await visitor.get(`/file/${item.file}/x${query}`)).status, 404, query);
	assert.match((await visitor.text(`/i/${item.accession}`)).body, /This picture cannot be shown yet/);
	// The server cannot tell whether a copy shows the same picture, so a second steward looks at it.
	const made = await ada.json(`/desk/api/files/${item.file}/web`, { width: 4000, height: 3000, web: await webCopy(ada) });
	assert.equal(made.status, 200, JSON.stringify(made.data));
	assert.equal(made.data.movedToReview, true);
	assert.equal((await visitor.get(`/file/${item.file}/x`)).status, 404);
	assert.match((await ben.text(`/desk/items/${item.id}`)).body, /Compare what visitors get with the original/);
	assert.notEqual((await ada.approve(`/desk/items/${item.id}`)).type, 'success', 'the same steward cannot approve it');
	assert.equal((await ben.approve(`/desk/items/${item.id}`)).type, 'success');
	assert.equal((await visitor.get(`/file/${item.file}/x`)).status, 200);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM event WHERE target_id = '${item.id}' AND action = 'item.web_copy_made'`)[0].n, 1);
});

test('places: the server looks for itself, whatever name or type the file came with', async () => {
	const item = await add(ada, { original: unique(withPlace(jpeg())), mime: 'application/octet-stream', name: 'notes.bin', web: false });
	await publish(item.id);
	assert.equal((await visitor.get(`/file/${item.file}/notes.bin?download`)).status, 404);
	assert.equal(sql(`SELECT location FROM file WHERE id = '${item.file}'`)[0].location, 1);
});

test('places: a video that says where it was made is held back, and the Desk says so', async () => {
	const original = unique(movie({ notes: [placeNotes.short] }));
	const item = await add(ada, { original, mime: 'video/quicktime', name: 'IMG_0043.mov', web: false, title: 'A porch video' });
	assert.match((await ada.text(`/desk/items/${item.id}`)).body, /This recording carries the place where it was made/);
	await publish(item.id);
	assert.equal((await visitor.get(`/file/${item.file}/IMG_0043.mov`)).status, 404);
	assert.match((await visitor.text(`/i/${item.accession}`)).body, /The stewards are keeping this file back for now/);
	assert.match((await ben.text('/desk/scans')).body, new RegExp(`Kept back[\\s\\S]*${item.accession}`));
	assert.match((await ben.text('/desk')).body, /Visitors cannot open/);
	await ada.form(`/desk/items/${item.id}?/original`, { file: item.file, open: '1' });
	await ben.approve(`/desk/items/${item.id}`);
	assert.equal((await fetchBytes(visitor, `/file/${item.file}/IMG_0043.mov`)).hash, sha256(original));
});

test('places: a steward can open the original, a second one agrees, and one can take it back', async () => {
	const original = unique(withPlace(jpeg()));
	const item = await add(ada, { original });
	await publish(item.id);
	const refused = await cass.form(`/desk/items/${item.id}?/original`, { file: item.file, open: '1' });
	assert.notEqual(refused.type, 'success');
	const opened = await ada.form(`/desk/items/${item.id}?/original`, { file: item.file, open: '1' });
	assert.equal(opened.value.movedToReview, true);
	assert.equal(status(item.id), 'review');
	assert.equal((await visitor.get(`/file/${item.file}/x`)).status, 404);
	assert.notEqual((await ada.approve(`/desk/items/${item.id}`)).type, 'success', 'the same steward cannot approve it');
	await ben.approve(`/desk/items/${item.id}`);
	assert.equal((await fetchBytes(visitor, `/file/${item.file}/x`)).hash, sha256(original));
	await ben.form(`/desk/items/${item.id}?/original`, { file: item.file, open: '0' });
	assert.equal(status(item.id), 'published');
	assert.equal((await fetchBytes(visitor, `/file/${item.file}/x`)).hash, item.web.sha256);
});

test('web copies: one that still carries a place is refused, and so is one nobody sent', async () => {
	const item = await add(ada, { web: false });
	const dirty = unique(withPlace(jpeg()));
	const web = { sha256: await upload(ada, dirty, 'image/jpeg'), width: 100, height: 100 };
	assert.equal((await ada.json(`/desk/api/files/${item.file}/web`, { width: 1, height: 1, web })).status, 422);
	const file = { sha256: await upload(ada, unique(jpeg()), 'image/jpeg'), name: 'a.jpg', web };
	assert.equal((await ada.json('/desk/api/items', { collectionId: HARBOR, title: 'x', kind: 'photograph', file })).status, 422);
	const borrowed = { ...web, sha256: item.web?.sha256 ?? sha256('never sent') };
	assert.equal((await ada.json(`/desk/api/files/${item.file}/web`, { width: 1, height: 1, web: borrowed })).status, 400);
	assert.equal((await cass.json(`/desk/api/files/${item.file}/web`, { width: 1, height: 1 })).status, 404, 'someone else’s draft');
	assert.equal((await visitor.json(`/desk/api/files/${item.file}/web`, {})).status, 303);
});

test('web copies: replacing the picture visitors see takes a second steward', async () => {
	const item = await add(ada, { original: unique(Buffer.from('II*\0not really')), mime: 'image/tiff', name: 'plate.tif', web: false });
	await publish(item.id);
	assert.match((await visitor.text(`/i/${item.accession}`)).body, /cannot be shown yet|Browsers cannot show/);
	const chosen = await ada.json(`/desk/api/files/${item.file}/web`, { width: 900, height: 600, web: await webCopy(ada), chosen: true });
	assert.equal(chosen.data.movedToReview, true);
	assert.equal(status(item.id), 'review');
	assert.equal(sql(`SELECT width FROM file WHERE id = '${item.file}'`)[0].width, 4000, 'the size recorded is the original’s');
});

test('pages: several scans become one item, in order, and can be moved', async () => {
	const files = [];
	for (const n of [1, 2, 3]) files.push({ sha256: await upload(ada, unique(jpeg()), 'image/jpeg'), name: `letter-${n}.jpg`, width: 800, height: 1000 });
	const made = await ada.json('/desk/api/items', { collectionId: HARBOR, title: 'A letter in three pages', kind: 'letter', files });
	assert.equal(made.status, 200, JSON.stringify(made.data));
	const names = () => sql(`SELECT name FROM file WHERE item_id = '${made.data.id}' AND role = 'original' ORDER BY sort`).map((row) => row.name);
	assert.deepEqual(names(), ['letter-1.jpg', 'letter-2.jpg', 'letter-3.jpg']);
	const third = sql(`SELECT id FROM file WHERE item_id = '${made.data.id}' AND name = 'letter-3.jpg'`)[0].id;
	const words = await ada.json(`/desk/api/files/${third}/words`, { source: 'typed', pages: [{ page: 1, body: 'Zephyrine sends her regards' }] });
	assert.equal(words.status, 200, JSON.stringify(words.data));
	await publish(made.data.id);

	const { body } = await visitor.text(`/i/${made.data.accession}?page=3`);
	assert.match(body, /Picture 3 of 3/);
	assert.match(body, /<a href="\/file\/[^"]+\/letter-3\.jpg"/);
	assert.doesNotMatch(body, /<a href="\/file\/[^"]+\/letter-1\.jpg"/, 'one page at a time');
	assert.match(body, new RegExp(`href="/i/${made.data.accession}\\?page=2"`), 'the links work without JavaScript');
	const text = await visitor.text(`/i/${made.data.accession}/text`);
	assert.match(text.body, /id="p3"[\s\S]*Zephyrine/);
	assert.match(text.body, /typed out by a person/);
	assert.match((await visitor.text('/search?q=Zephyrine')).body, new RegExp(`/i/${made.data.accession}\\?[^"]*page=3`), 'a hit opens the right page');

	const moved = await ada.form(`/desk/items/${made.data.id}?/move`, { file: third, step: '-1' });
	assert.equal(moved.value.movedToReview, true, 'a new order is a change like any other');
	assert.deepEqual(names(), ['letter-1.jpg', 'letter-3.jpg', 'letter-2.jpg']);
	assert.equal(sql(`SELECT page FROM search WHERE item_id = '${made.data.id}' AND scope = 'file'`)[0].page, 2);
});

test('words: software reading is marked as such until a steward checks it', async () => {
	const item = await add(ada, { title: 'A printed notice' });
	const read = await ada.json(`/desk/api/files/${item.file}/words`, { source: 'machine', pages: [{ page: 1, body: 'Quillfeather and Sons, Printers' }], finished: true });
	assert.equal(read.status, 200, JSON.stringify(read.data));
	await publish(item.id, { record_access: 'public', file_access: 'circle', file_circle: FAMILIES });
	assert.doesNotMatch((await visitor.text('/search?q=Quillfeather')).body, new RegExp(item.accession), 'search follows the file’s access');
	assert.match((await family.text('/search?q=Quillfeather')).body, new RegExp(item.accession));
	assert.match((await family.text(`/i/${item.accession}`)).body, /read by software and may contain mistakes/);
	assert.match((await family.text(`/i/${item.accession}/text`)).body, /read by software and may contain mistakes/);
	assert.equal((await visitor.text(`/i/${item.accession}/text`)).status, 404);
	assert.equal((await ada.form(`/desk/items/${item.id}?/wordsChecked`, { file: item.file })).type, 'success');
	const after = (await family.text(`/i/${item.accession}/text`)).body;
	assert.match(after, /a steward has checked/);
	assert.doesNotMatch(after, /may contain mistakes/);
	assert.doesNotMatch((await family.text(`/i/${item.accession}`)).body, /may contain mistakes/);
});

test('words: software never replaces what a person typed, and new words on a published item are reviewed', async () => {
	const item = await add(ada);
	const path = `/desk/api/files/${item.file}/words`;
	await ada.json(path, { source: 'typed', pages: [{ page: 1, body: 'Typed by hand' }] });
	const again = await ada.json(path, { source: 'machine', pages: [{ page: 1, body: 'Tvped bv hqnd' }], finished: true });
	assert.equal(again.data.saved, 0);
	const row = sql(`SELECT passage.body, passage.source, file.text_source FROM passage JOIN file ON file.id = passage.file_id WHERE file.id = '${item.file}'`);
	assert.deepEqual(row, [{ body: 'Typed by hand', source: 'typed', text_source: 'typed' }]);
	await publish(item.id);
	const changed = await ada.json(path, { source: 'typed', pages: [{ page: 1, body: 'Typed by hand, again' }] });
	assert.equal(changed.data.movedToReview, true);
	assert.equal(status(item.id), 'review');
});

test('words: a contributor may type out their own draft and nobody else’s', async () => {
	const own = await add(cass);
	const words = { source: 'typed', pages: [{ page: 1, body: 'My own page' }] };
	assert.equal((await cass.json(`/desk/api/files/${own.file}/words`, words)).status, 200);
	assert.equal((await cass.text(`/desk/items/${own.id}/words`)).status, 200);
	const other = await add(ada);
	assert.equal((await cass.json(`/desk/api/files/${other.file}/words`, words)).status, 404);
	assert.equal((await cass.text(`/desk/items/${other.id}/words`)).status, 404);
	assert.equal((await visitor.get(`/desk/items/${own.id}/words`)).status, 303);
	assert.equal((await cass.get('/desk/scans')).status, 404, 'the whole list is for stewards');
	assert.equal((await ada.text('/desk/scans')).status, 200);
});

test('describing a picture: the description is used, and stays with the picture', async () => {
	const item = await add(ada, { title: 'Porch' });
	const fields = { title: 'Porch', kind: 'photograph', language: 'en', rights: 'CNE', alt_text: 'Two women SENTINELALT on a porch' };
	assert.equal((await ada.form(`/desk/items/${item.id}?/save`, fields)).type, 'success');
	await publish(item.id);
	assert.match((await visitor.text(`/i/${item.accession}`)).body, /alt="Two women SENTINELALT on a porch"/);
	// Closing the picture takes effect at once, without a second steward.
	await ada.form(`/desk/items/${item.id}?/access`, { record_access: 'public', file_access: 'stewards' });
	assert.equal(status(item.id), 'published');
	for (const path of [`/i/${item.accession}`, `/i/${item.accession}/__data.json`]) {
		const { body } = await visitor.text(path);
		assert.match(body, /Porch/);
		assert.doesNotMatch(body, /SENTINELALT/, 'someone who cannot open the picture is not told what it shows');
	}
});

test('safekeeping: web copies are counted, exported, and deleted with their item', async () => {
	const item = await add(ada);
	let shelf = await ada.text('/desk/safekeeping');
	const count = () => Number((shelf.body.match(/<p>\s*(?:<!--.*?-->)*(\d+) files?,/) ?? [])[1]);

	const before = count();
	assert.ok(before > 0);
	const token = `images-export-${Date.now()}`;
	sql(`INSERT INTO export_token (token_hash, id, collection_id, created_at, expires_at) VALUES ('${sha256(token)}', '${sha256(token).slice(0, 20)}', '${HARBOR}', ${Date.now()}, ${Date.now() + 600000})`);
	const headers = { authorization: `Bearer ${token}` };
	const manifest = await (await visitor.get('/api/export/manifest', headers)).json();
	const copy = manifest.files.find((file) => file.sha256 === item.web.sha256);
	assert.equal(copy.role, 'web_copy');
	assert.equal(copy.file_id, item.file);
	const exported = await visitor.get(`/api/export/file/${item.web.sha256}`, headers);
	assert.equal(sha256(Buffer.from(await exported.arrayBuffer())), item.web.sha256);

	await ada.form(`/desk/items/${item.id}?/withdraw`, { tombstone: '' });
	await ben.signIn('confirm');
	const gone = await ben.form(`/desk/items/${item.id}?/destroy`);
	assert.equal(gone.type, 'redirect', JSON.stringify(gone.value));
	assert.equal(sql(`SELECT COUNT(*) AS n FROM blob WHERE sha256 IN ('${item.web.sha256}', '${sha256(item.original)}')`)[0].n, 0);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM rendition WHERE sha256 = '${item.web.sha256}'`)[0].n, 0);
	shelf = await ada.text('/desk/safekeeping');
	assert.equal(count(), before - 2, 'the original and its copy');
});
