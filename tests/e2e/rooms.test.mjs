// Rooms to walk through, and scanned objects: who may see them, how they are reviewed, and what is refused.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';

const visitor = anonymous();
const DEMO = '/c/harbor-street-mill/exhibits/fed-by-the-second-kitchen';
const SENTINELS = /SENTINEL-(TITLE|SUMMARY)|SENTINELQUOTE|appears only for|is not published yet|never forgave the Pruitts|HS-009[0134]|demoplacesecret/;
const BOBBIN = readFileSync(new URL('../../samples/harbor-street/mill-bobbin.glb', import.meta.url));

let made = 0;
/** A published exhibit of its own, so that no other test is disturbed. */
function exhibit(slug, { room = 0, items = ['HS-0003'] } = {}) {
	const id = `roomtest${String(++made).padStart(12, '0')}`;
	sql(`INSERT INTO exhibit (id, collection_id, slug, title, access, status, room, created_at, updated_at, published_at) VALUES ('${id}', '${HARBOR}', '${slug}', 'Room test ${made}', 'public', 'published', ${room}, 1, 1, 1);
		INSERT INTO exhibit_block (id, exhibit_id, sort, kind, layout) VALUES ('b${id}', '${id}', 0, 'gallery', 'wall');
		${items.map((accession, sort) => `INSERT INTO exhibit_entry (block_id, sort, item_id) SELECT 'b${id}', ${sort}, id FROM item WHERE accession = '${accession}';`).join('\n')}`);
	return { id, path: `/c/harbor-street-mill/exhibits/${slug}` };
}
const save = (person, { id }, title, more = {}, items = ['HS-0003']) =>
	person.form(`/desk/exhibits/${id}?/save`, { title, access: 'public', look: 'light', blocks: JSON.stringify([{ kind: 'gallery', layout: 'wall', entries: items.map((accession) => ({ accession })) }]), ...more });
const statusOf = ({ id }) => sql(`SELECT status, room, room_size FROM exhibit WHERE id = '${id}'`)[0];

async function put(person, data, mime = 'application/octet-stream') {
	const sha = sha256(data);
	const response = await fetch(`${ORIGIN}/desk/api/blob?sha256=${sha}&mime=${encodeURIComponent(mime)}&step=single`, { method: 'PUT', headers: person.headers({ origin: ORIGIN, 'content-type': mime }), body: data });
	assert.ok(response.status < 300, `upload gave ${response.status}`);
	return sha;
}
async function addScan(person, data, name) {
	const sha = await put(person, data);
	const { status, data: item } = await person.json('/desk/api/items', { collectionId: HARBOR, title: `Scan ${name}`, kind: 'object', file: { sha256: sha, name, pages: null, textState: 'none', passages: [], thumbSha256: null, width: null, height: null, web: null } });
	assert.equal(status, 200);
	const [file] = sql(`SELECT file.id, file.location, file_view.kind AS view FROM file LEFT JOIN file_view ON file_view.file_id = file.id WHERE file.item_id = '${item.id}' AND role = 'original'`);
	return { ...item, file };
}
const publish = (id) => sql(`UPDATE item SET status = 'published', record_access = 'public', file_access = 'public', published_at = 1 WHERE id = '${id}'`);
/** The bobbin with something more in its list of contents. */
function altered(change) {
	const size = BOBBIN.readUInt32LE(12);
	const json = JSON.parse(BOBBIN.subarray(20, 20 + size).toString());
	change(json);
	const text = Buffer.from(JSON.stringify(json));
	const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
	const head = Buffer.from(BOBBIN.subarray(0, 20));
	head.writeUInt32LE(BOBBIN.length - size + padded.length, 8);
	head.writeUInt32LE(padded.length, 12);
	return Buffer.concat([head, padded, BOBBIN.subarray(20 + size)]);
}

test('leaks: a room shows only what the exhibit’s page shows', async () => {
	for (const path of [`${DEMO}/room`, `${DEMO}/room/__data.json`]) {
		const { status, body } = await visitor.text(path);
		assert.equal(status, 200, path);
		assert.doesNotMatch(body, SENTINELS, path);
	}
	const { body } = await visitor.text(`${DEMO}/room`);
	assert.match(body, new RegExp(`<link rel="canonical" href="[^"]*${DEMO}"`));
	assert.match(body, /How a church committee/, 'the words are there before any script runs');
	assert.match((await visitor.text(DEMO)).body, new RegExp(`href="${DEMO}/room"[^>]*>Walk through this exhibit`));
	assert.match((await visitor.text(`${DEMO}?room=no`)).body, /The room could not open in this browser/);
});

test('leaks: the room of a hidden exhibit looks like nothing at all', async () => {
	const same = (body) => body.replace(/nonce="[^"]*"|\/exhibits\/[a-z-]+/g, '');
	const missing = await visitor.text('/c/harbor-street-mill/exhibits/nothing-here/room');
	assert.equal(missing.status, 404);
	sql("UPDATE exhibit SET room = 1 WHERE slug LIKE 'sentinel-%'");
	for (const slug of ['sentinel-draft', 'sentinel-stewards', 'sentinel-circle']) {
		const { status, body } = await visitor.text(`/c/harbor-street-mill/exhibits/${slug}/room`);
		assert.equal(status, 404, slug);
		assert.equal(same(body), same(missing.body), slug);
	}
	const cousin = await member('Room Outsider', { roles: [] });
	assert.equal((await cousin.get('/desk/exhibits/demoexhibit000000001/preview/room')).status, 404);
});

test('security: rooms and scans need nothing more from the security policy', async () => {
	const policy = (await visitor.get(`${DEMO}/room`)).headers.get('content-security-policy');
	assert.match(policy, /connect-src 'self';/);
	assert.doesNotMatch(policy, /'unsafe-eval'|https?:/);
});

test('the switch: off means no room and no link, and turning it on is reviewed like any other change', async () => {
	const one = exhibit('room-switch');
	const off = await visitor.get(`${one.path}/room`);
	assert.equal(off.status, 303);
	assert.equal(off.headers.get('location'), one.path);
	assert.doesNotMatch((await visitor.text(one.path)).body, /Walk through this exhibit/);

	const ana = await steward('Ana Roomer');
	const saved = await save(ana, one, 'Room test, open', { room: 'true', room_size: 'real', slug: 'room-switch' });
	assert.equal(saved.type, 'success');
	assert.equal(saved.value.movedToReview, true);
	assert.deepEqual({ ...statusOf(one) }, { status: 'review', room: 1, room_size: 'real' });
	assert.equal((await visitor.get(`${one.path}/room`)).status, 404, 'hidden until someone else has looked');
	assert.equal((await ana.get(`/desk/exhibits/${one.id}/preview/room`)).status, 200, 'and a steward can walk through it first');

	sql(`UPDATE exhibit SET status = 'published' WHERE id = '${one.id}'`);
	assert.equal((await visitor.get(`${one.path}/room`)).status, 200);
	assert.match((await visitor.text(one.path)).body, /Walk through this exhibit/);

	// An older page that knows nothing of rooms leaves the choice alone.
	await save(ana, one, 'Room test, open', { slug: 'room-switch' });
	assert.equal(statusOf(one).room, 1);
});

test('sizes: confirmed by a steward, reviewed everywhere they are used, and never half a size', async () => {
	const [one, other, plain] = [exhibit('room-size', { room: 1, items: ['HS-0010'] }), exhibit('room-size-too', { room: 1, items: ['HS-0010'] }), exhibit('room-size-plain', { items: ['HS-0010'] })];
	const ben = await steward('Ben Sizer');
	const page = await ben.text(`/desk/exhibits/${one.id}`);
	assert.equal(page.status, 200);

	for (const bad of [[{ accession: 'HS-0010', height: 200, width: null }], [{ accession: 'HS-0010', height: -1, width: 5 }], [{ accession: 'HS-0010', height: 1.5, width: 5 }], 'x']) {
		assert.equal((await save(ben, one, 'Sizes', { room: 'true', slug: 'room-size', sizes: JSON.stringify(bad) }, ['HS-0010'])).type, 'failure', JSON.stringify(bad));
	}
	assert.equal(statusOf(one).status, 'published', 'a refused change hides nothing');

	const saved = await save(ben, one, 'Sizes', { room: 'true', slug: 'room-size', sizes: JSON.stringify([{ accession: 'HS-0010', height: 203, width: 254 }]) }, ['HS-0010']);
	assert.equal(saved.type, 'success');
	assert.deepEqual({ ...sql("SELECT height_mm, width_mm FROM item WHERE accession = 'HS-0010'")[0] }, { height_mm: 203, width_mm: 254 });
	assert.equal(statusOf(one).status, 'review');
	assert.equal(statusOf(other).status, 'review', 'another room with the same picture is looked at again');
	assert.equal(statusOf(plain).status, 'published', 'a page that shows no sizes is left alone');
	assert.equal(saved.value.alsoHidden.length, 1);

	// A change while someone is reviewing counts, so they cannot approve what they have not seen.
	const [before] = sql(`SELECT revision FROM exhibit WHERE id = '${other.id}'`);
	await save(ben, one, 'Sizes', { room: 'true', slug: 'room-size', sizes: JSON.stringify([{ accession: 'HS-0010', height: 210, width: 254 }]) }, ['HS-0010']);
	assert.ok(sql(`SELECT revision FROM exhibit WHERE id = '${other.id}'`)[0].revision > before.revision);

	sql(`UPDATE exhibit SET status = 'published' WHERE id = '${one.id}'`);
	assert.match((await visitor.text(`${one.path}/__data.json`)).body, /"model"/);
	assert.doesNotMatch((await visitor.text(`${plain.path}/__data.json`)).body, /"model"/, 'an exhibit with no room is exactly as it was');
});

test('scans: known by ending and first bytes, whatever type the browser gave', async () => {
	const cam = await steward('Cam Scanner');
	const scan = await addScan(cam, altered((json) => (json.asset.note = 'one')), 'Lunch pail.GLB');
	assert.equal(scan.file.view, 'model');
	assert.equal(scan.file.location, 0);
	publish(scan.id);
	const page = await visitor.text(`/i/${scan.accession}`);
	assert.match(page.body, /Turn it around/);
	assert.match(page.body, /Download the scan/);
	const file = await visitor.get(`/file/${scan.file.id}/x.glb`);
	assert.equal(file.status, 200);
	assert.equal(file.headers.get('content-type'), 'application/octet-stream');
	assert.match(file.headers.get('content-disposition'), /^attachment/);
	assert.equal(file.headers.get('x-content-type-options'), 'nosniff');

	const pretender = await addScan(cam, Buffer.from('<script>alert(1)</script> not a scan'), 'pretender.glb');
	assert.equal(pretender.file.view, null);
	publish(pretender.id);
	assert.doesNotMatch((await visitor.text(`/i/${pretender.accession}`)).body, /Turn it around/);

	// In a room it stands on a plinth, and one that is too large leaves its picture there instead.
	const room = exhibit('room-scan', { room: 1, items: [scan.accession] });
	assert.match((await visitor.text(`${room.path}/room/__data.json`)).body, new RegExp(scan.file.id));
	sql(`UPDATE blob SET size = 27000000 WHERE sha256 = (SELECT sha256 FROM file WHERE id = '${scan.file.id}')`);
	assert.doesNotMatch((await visitor.text(`${room.path}/room/__data.json`)).body, new RegExp(scan.file.id));
	const large = (await visitor.text(`/i/${scan.accession}`)).body;
	assert.match(large, /too large to show here/);
	assert.match(large, /Download the scan/);
	assert.doesNotMatch(large, /Turn it around/);
});

test('scans: one that says where it was made is for stewards only until they say otherwise', async () => {
	const dee = await steward('Dee Scanner');
	const scan = await addScan(dee, altered((json) => (json.asset.extras = { latitude: 33.7, longitude: -84.4 })), 'porch.glb');
	assert.equal(scan.file.location, 1);
	publish(scan.id);
	assert.equal((await visitor.get(`/file/${scan.file.id}/x`)).status, 404);
	assert.doesNotMatch((await visitor.text(`/i/${scan.accession}`)).body, /Turn it around|Download the scan/);
	const room = exhibit('room-held', { room: 1, items: [scan.accession] });
	assert.doesNotMatch((await visitor.text(`${room.path}/room/__data.json`)).body, new RegExp(scan.file.id));
	assert.equal((await dee.get(`/file/${scan.file.id}/x`)).status, 200);
});

test('scans: the still picture and the front are a steward’s to choose, and are reviewed', async () => {
	const eve = await steward('Eve Scanner');
	const scan = await addScan(eve, altered((json) => (json.asset.note = 'two')), 'spool.glb');
	const still = await put(eve, readFileSync(new URL('../../samples/harbor-street/mill-bobbin.webp', import.meta.url)), 'image/webp');
	publish(scan.id);
	const address = `/desk/api/files/${scan.file.id}/still`;
	const outsider = await member('Still Outsider', { roles: [] });
	assert.ok((await outsider.json(address, { facing: 90, sha256: still })).status >= 400);
	assert.equal((await visitor.json(address, { facing: 90, sha256: still })).status, 303, 'sent to sign in');
	assert.deepEqual({ ...sql(`SELECT facing, (SELECT thumb_file_id FROM item WHERE id = '${scan.id}') AS thumb FROM file_view WHERE file_id = '${scan.file.id}'`)[0] }, { facing: 0, thumb: null }, 'and nothing changed');
	assert.equal((await eve.json(address, { facing: 'north', sha256: still })).status, 400);
	assert.equal((await eve.json(address, { facing: 90, sha256: 'a'.repeat(64) })).status, 400);
	assert.equal((await eve.json('/desk/api/files/demofile000000000003/still', { facing: 90, sha256: still })).status, 400, 'a letter has no front');
	const { status, data } = await eve.json(address, { facing: -90, sha256: still });
	assert.equal(status, 200);
	assert.equal(data.movedToReview, true);
	assert.equal(sql(`SELECT facing FROM file_view WHERE file_id = '${scan.file.id}'`)[0].facing, 270);
	assert.ok(sql(`SELECT thumb_file_id FROM item WHERE id = '${scan.id}'`)[0].thumb_file_id);
});
