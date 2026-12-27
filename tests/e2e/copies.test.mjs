// The promise that nobody can lose their archive: a copy goes out, comes back in
// somewhere else, and nothing is missing, open or changed. Also the nightly copy
// at another company, and the key on paper.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createProbe } from 'node:net';
import { resolveObjectURL } from 'node:buffer';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { checkCopy, makeCopy } from '../../src/lib/client/copy.ts';
import { bringIn, readFound } from '../../src/lib/client/restore.ts';
import { findCopy } from '../../src/lib/client/shelf.ts';
import { COPY_TABLES } from '../../src/lib/shared/copy/tables.ts';
import { anonymous, ORIGIN, Person } from '../support/client.mjs';
import { HARBOR, member, sha256, sql, steward } from '../support/helpers.mjs';
import { selfHosted, startServer } from '../support/server.mjs';

const visitor = anonymous();
const SECRETS = /SENTINEL|appears only for|is not published yet|must not reach search|never forgave the Pruitts|12\.3456|45\.6789|0\.0049|0\.0023/;

/** Says only the words that got out, and not the whole page around them. */
const clean = (text, where) => {
	const at = text.search(SECRETS);
	assert.ok(at < 0, `leak in ${where}: …${text.slice(Math.max(0, at - 160), at + 80)}…`);
};

const freePort = () =>
	new Promise((resolve) => {
		const probe = createProbe().listen(0, '127.0.0.1', () => {
			const { port } = probe.address();
			probe.close(() => resolve(port));
		});
	});

const keeper = await steward('Kay Keeper');

async function keyFrom(person, collection) {
	assert.equal((await person.signIn('confirm')).status, 200);
	const { status, data } = await person.json('/desk/api/copy-key', { collection });
	assert.equal(status, 200, JSON.stringify(data));
	return data.token;
}

/** What the page does, without the page. */
async function copyOf(from, person, collection, scope = 'everything') {
	const key = await keyFrom(person, collection);
	const made = await makeCopy({ from, key, scope, folder: null, name: 'The copy', onProgress: () => {} });
	assert.deepEqual(made.refused, []);
	const files = await Promise.all(made.downloads.map(async (one) => new File([await resolveObjectURL(one.url).arrayBuffer()], one.name)));
	return { made, shelf: await findCopy(files) };
}

// One of each newer thing, tied both to what is open and to what is not.
const [HIDDEN, CLOSED_FILE, OPEN] = ['demoitem000000000090', 'demoitem000000000092', 'demoitem000000000001'];
const [place] = sql(`SELECT id FROM place WHERE collection_id = '${HARBOR}' AND status = 'published' AND access = 'public' LIMIT 1`);
const [picture] = sql(`SELECT file.id FROM file WHERE item_id = '${OPEN}' AND role = 'original' LIMIT 1`);
sql(`INSERT INTO item_link (id, item_id, other_id, kind, created_at) VALUES ('copylink1', '${OPEN}', '${HIDDEN}', 'with', 1), ('copylink2', '${OPEN}', 'demoitem000000000002', 'part', 1);
	INSERT INTO finding_aid (id, collection_id, scope, creator, status, created_at, updated_at) VALUES ('copyguide1', '${HARBOR}', 'Wage books & letters', 'The families', 'published', 1, 1) ON CONFLICT DO NOTHING;
	INSERT INTO series_note (collection_id, slug, name, description, updated_at) VALUES ('${HARBOR}', 'copy-hidden', 'SENTINEL series', 'SENTINEL words', 1);
	INSERT INTO tour (id, collection_id, slug, title, status, access, travel, credits, created_at, updated_at) VALUES ('copytour1', '${HARBOR}', 'copy-tour', 'Copy tour', 'published', 'public', 'drive', 'Thanks', 1, 1);
	INSERT INTO tour_stop (id, tour_id, sort, place_id, landmark, onward, sources, voice_item_id, voice_start_s) VALUES ('copystop1', 'copytour1', 0, '${place.id}', 'The gate', 'Turn left', 'HS-0090' || char(10) || 'HS-0001', '${CLOSED_FILE}', 4);
	INSERT INTO tour_picture (stop_id, sort, role, item_id, caption, zoom) VALUES ('copystop1', 0, 'then', '${OPEN}', 'The gate in 1893', 1.25), ('copystop1', 1, 'picture', '${HIDDEN}', 'SENTINEL caption', 1);
	INSERT INTO file_view (file_id, kind, degrees_h, degrees_v) VALUES ('${picture.id}', 'around', 240, 58);
	INSERT INTO street_map (id, collection_id, tour_id, points, body, drawn_at) VALUES ('copystreet1', '${HARBOR}', 'copytour1', '[{"id":"nowhere","lat":1,"lng":2}]', '{"names":["SENTINEL street"]}', 1);
	INSERT INTO tour_route (tour_id, points, legs, drawn_at) VALUES ('copytour1', '[{"id":"nowhere","lat":12.3456,"lng":45.6789}]', '[]', 1);
	INSERT INTO old_map (id, collection_id, tour_id, item_id, corners, created_at, updated_at) SELECT 'copyold' || row_number() OVER (ORDER BY accession), '${HARBOR}', 'copytour1', id, '[[-84.39,33.76],[-84.38,33.76],[-84.38,33.75],[-84.39,33.75]]', 1, 1 FROM item WHERE accession IN ('HS-0002', 'HS-0090') AND collection_id = '${HARBOR}'`);
after(() =>
	sql(`DELETE FROM item_link WHERE id LIKE 'copylink%'; DELETE FROM finding_aid WHERE id = 'copyguide1'; DELETE FROM series_note WHERE slug = 'copy-hidden';
		DELETE FROM tour WHERE id = 'copytour1'; DELETE FROM file_view WHERE file_id = '${picture.id}'; DELETE FROM street_map WHERE id = 'copystreet1'`)
);

let whole;

test('copies: a copy made in the browser is complete, and checking it finds every kind of damage', async () => {
	const { made, shelf } = await copyOf(ORIGIN, keeper, HARBOR);
	whole = shelf;
	assert.match(made.mark, /^[0-9a-f]{64}$/);
	assert.ok(shelf.has('START-HERE.html') && shelf.has('READ-ME.txt'));
	const sound = await checkCopy(shelf, () => {});
	assert.deepEqual([sound.changed, sound.missing, sound.extra], [[], [], 0]);
	assert.ok(sound.checked > 30);
	const [picture] = [...shelf.keys()].filter((path) => path.endsWith('.jpg') || path.endsWith('.webp') || path.endsWith('.png'));
	const [text] = [...shelf.keys()].filter((path) => path.endsWith('items.csv'));
	const harmed = new Map(shelf);
	harmed.delete(picture);
	harmed.set(text, { size: 3, open: async () => new Blob(['bad']) });
	harmed.set('data/new.txt', { size: 3, open: async () => new Blob(['new']) });
	const found = await checkCopy(harmed, () => {});
	assert.deepEqual([found.changed, found.missing, found.extra], [[text], [picture], 1]);
});

test('copies: no contact detail, key or passkey is in one', async () => {
	const text = await (await whole.get('data/catalog/storywell-export.json').open()).text();
	for (const [name, column] of [['deposit', 'depositor_contact'], ['request', 'contact'], ['request', 'name'], ['interview', 'narrator_contact']]) {
		for (const row of sql(`SELECT ${column} AS value FROM ${name} WHERE ${column} != ''`)) assert.ok(!text.includes(JSON.stringify(row.value)), `${name}.${column} is in the copy`);
	}
	assert.doesNotMatch(text, /token_hash|code_hash|public_key/);
});

test('copies: the copy for visitors holds nothing a visitor could not see', async () => {
	const { shelf } = await copyOf(ORIGIN, keeper, HARBOR, 'public');
	assert.ok(shelf === null, 'it has no list of fingerprints, so it is never mistaken for a complete one');
	const key = await keyFrom(keeper, HARBOR);
	const copy = await (await fetch(`${ORIGIN}/api/export/public`, { headers: { authorization: `Bearer ${key}` } })).json();
	assert.ok(copy.items.length > 5 && copy.files.length > 5);
	for (const [key, value] of Object.entries(copy)) clean(JSON.stringify(value), key);
	for (const item of copy.items) assert.equal((await visitor.text(`/i/${item.accession}`)).status, 200, item.accession);
	const open = new Set(sql(`SELECT accession FROM item WHERE status = 'published' AND record_access = 'public' AND collection_id = '${HARBOR}'`).map((row) => row.accession));
	assert.deepEqual(new Set(copy.items.map((item) => item.accession)), open);

	assert.deepEqual(copy.links.map((link) => link.id).filter((id) => id.startsWith('copylink')), ['copylink2']);
	const [stop] = copy.tour_stops.filter((one) => one.tour_id === 'copytour1');
	assert.deepEqual([stop.landmark, stop.voice_item_id, stop.voice_start_s, stop.sources], ['The gate', null, null, 'HS-0001']);
	assert.deepEqual(copy.tour_pictures.filter((one) => one.stop_id === 'copystop1').map((one) => one.caption), ['The gate in 1893']);
	assert.deepEqual(copy.old_maps.map((one) => [one.tour_id, one.accession]), [['copytour1', 'HS-0002']], 'a closed map is not in it');
	assert.ok(!copy.tour_routes.some((one) => one.tour_id === 'copytour1'), 'no way to draw between hidden places');
	assert.equal(copy.guides[0].scope, 'Wage books & letters');

	assert.ok(copy.gatherings.length > 0 && copy.gathering_notes.length > 3);
	for (const gathering of copy.gatherings) {
		const page = await visitor.text(`/c/harbor-street-mill/gatherings/${gathering.slug}`);
		assert.equal(page.status, 200, gathering.slug);
		for (const note of copy.gathering_notes.filter((one) => one.gathering_id === gathering.id)) assert.ok(page.body.replaceAll('&amp;', '&').includes(note.body.slice(0, 40)), note.body);
	}
	for (const column of ['who', 'due_on', 'access', 'contribution_id']) assert.ok(!copy.gathering_notes.some((note) => column in note), column);
	assert.ok(!copy.permissions && !copy.permits && !copy.contributions && !copy.uses);
	assert.ok(!copy.items.some((item) => 'basis_note' in item || 'permission_id' in item));
});

test('copies: other archives can read one, in Dublin Core and EAD', async () => {
	const read = async (name) => (await whole.get(`data/catalog/${name}`).open()).text();
	const dublin = await read('dublin-core.csv');
	assert.match(dublin, /^dcterms:identifier,dcterms:title/);
	assert.match(dublin, /Seen by: /, 'what is not open says so');
	const guide = await read('guide-ead.xml');
	assert.match(guide, /<scopecontent><head>What is in it<\/head><p>Wage books &amp; letters<\/p>/);
	assert.match(guide, /<unittitle>Wage book, spinning room, 1893<\/unittitle>/);
	const room = await (await whole.get('data/reading room/archive.js').open()).text();
	assert.match(room, /"guide":\{"parts"/);
	assert.match(room, /"gatherings":\[\{"title"/);
	assert.match(room, /For the group only\./);
	assert.match(room, /With permission from/);
});

test('copies: only a steward who has just confirmed can make one', async () => {
	const helper = await member('Cora Contributor', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
	await helper.signIn('confirm');
	assert.equal((await helper.json('/desk/api/copy-key', { collection: HARBOR })).status, 404);
	assert.equal((await visitor.json('/desk/api/copy-key', { collection: HARBOR })).status === 200, false);
	for (const path of ['start', 'part?list=items', 'public', 'manifest']) assert.equal((await fetch(`${ORIGIN}/api/export/${path}`)).status, 401, path);
});

// The other archive.
const scratch = mkdtempSync(join(tmpdir(), 'storywell-copies-'));
const other = await startServer({ port: await freePort(), state: join(scratch, 'state') });
after(() => {
	other.stop();
	rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
process.env.STORYWELL_URL = other.origin;
const There = await import('../support/client.mjs?there');
const heir = new There.Person('Hana Heir');
const guest = There.anonymous();

const road = (person, fail = () => false) => ({
	get: async (path) => JSON.parse((await person.text(path)).body),
	post: async (path, body) => {
		const { status, data } = await person.json(path, body);
		if (status !== 200) throw new Error(data.message ?? String(status));
		return data;
	},
	upload: async (path, blob, sha, mime) => {
		if (fail()) throw new Error('The connection dropped.');
		const response = await fetch(`${other.origin}${path}?step=single&sha256=${sha}&mime=${encodeURIComponent(mime)}`, { method: 'PUT', body: blob, headers: person.headers({ origin: other.origin }) });
		assert.equal(response.status, 200, await response.text());
	}
});

test('coming back: a new archive can be set up for a copy, with no empty collection in it', async () => {
	const result = await heir.setup('The New Home', '', { bringing: true });
	assert.equal(result.status, 200, JSON.stringify(result.data));
	assert.equal((await heir.text('/desk/bring-in')).status, 200);
	assert.equal((await guest.text('/desk/bring-in')).status === 200, false);
});

test('coming back: a copy cut short shows visitors nothing, and goes on where it stopped', async () => {
	const found = await readFound(whole);
	assert.deepEqual(found.missing, []);
	await heir.signIn('confirm');
	let sent = 0;
	const first = road(heir, () => false);
	const upload = first.upload;
	first.upload = async (...all) => {
		if (sent >= 5) throw Object.assign(new (await import('../../src/lib/client/send.ts')).Refused('stopped here'));
		sent++;
		return upload(...all);
	};
	await assert.rejects(bringIn(first, whole, found, null, () => {}), /stopped here/);
	assert.equal((await guest.text('/i/HS-0001')).status, 404);
	const page = await heir.text('/desk/bring-in');
	assert.match(page.body, /Not finished/);

	const id = /id:"([0-9a-z]+)",collection_id/.exec(page.body)?.[1];
	assert.ok(id, 'the page knows which one it was');
	const again = road(heir);
	let count = 0;
	const send = again.upload;
	again.upload = (...all) => (count++, send(...all));
	const result = await bringIn(again, whole, found, id, () => {});
	assert.equal(count, found.files - 5, 'what had arrived is not sent twice');
	assert.deepEqual([result.lost, result.left], [[], 0]);
	assert.equal(result.items, found.items);
});

test('coming back: what goes out again is the same as what came in', async () => {
	const { shelf } = await copyOf(other.origin, heir, HARBOR);
	const read = async (one) => JSON.parse(await (await one.get('data/catalog/storywell-export.json').open()).text());
	const [before, now] = [await read(whole), await read(shelf)];
	for (const table of COPY_TABLES) {
		if (['event', 'earlier_event', 'collection'].includes(table.name)) continue;
		const plain = (rows) =>
			rows
				.map((row) => {
					const out = { ...row };
					// People stay behind, and a version number counts changes in one archive.
					for (const column of [...(table.people ?? []), 'revision', 'approved_revision']) delete out[column];
					return JSON.stringify(out);
				})
				.sort();
		assert.deepEqual(plain(now[table.key]), plain(before[table.key]), table.key);
		for (const column of table.people ?? []) for (const row of now[table.key]) assert.equal(row[column], null, `${table.key}.${column}`);
	}
	assert.equal(now.earlier_events.length, before.events.length + (before.earlier_events?.length ?? 0));
	assert.ok(now.earlier_events.every((one) => one.sound === 1), 'every entry of the history still matches its seal');
	const files = (one) => [...one.keys()].filter((path) => path.startsWith('data/files/')).sort();
	assert.deepEqual(files(shelf), files(whole), 'every file is in the same place in the new copy');
});

test('coming back: what was public is public, and what was private is private', async () => {
	assert.equal((await guest.text('/i/HS-0001')).status, 200);
	for (const accession of ['HS-0090', 'HS-0091', 'HS-0093']) assert.equal((await guest.text(`/i/${accession}`)).status, 404, accession);
	for (const path of ['/', '/c/harbor-street-mill', '/search?q=SENTINELTEXTSTEWARDS', '/i/HS-0011', '/i/HS-0011/__data.json', '/c/harbor-street-mill/exhibits', '/c/harbor-street-mill/tours/canal-row-walk', '/oai?verb=ListRecords&metadataPrefix=oai_dc']) {
		const { status, body } = await guest.text(path);
		assert.equal(status, 200, path);
		clean(body.replaceAll('SENTINELTEXTSTEWARDS', ''), path);
	}
	const [heard, was] = await Promise.all([other.origin, ORIGIN].map(async (origin) => sha256(Buffer.from(await (await fetch(`${origin}/file/demofileinterview001/x`)).arrayBuffer()))));
	assert.equal(heard, was, 'visitors hear the recording with its private part silenced');
	assert.match((await guest.text('/search?q=kitchen')).body, /HS-0011/, 'search works');
	assert.match((await heir.text('/desk/history')).body, /earlier entries/);
});

test('coming back: a second time is refused, and so is a copy that was tampered with', async () => {
	const found = await readFound(whole);
	await heir.signIn('confirm');
	await assert.rejects(bringIn(road(heir), whole, found, null, () => {}), /already in this archive/);

	// Another archive's collection, whose items claim the numbers used here.
	const start = (more) => heir.json('/desk/api/restore', { version: 3, schema: 1, scope: 'everything', exported_at: '', address: '', collection: { id: 'anothercollection001', title: 'Other', slug: 'other', prefix: 'HS', created_at: 1 }, numbers: [], ...more });
	assert.match((await start({ numbers: ['HS-0001'] })).data.message, /HS-0001 is already used/);
	assert.match((await start({ schema: 999 })).data.message, /newer Storywell/);
	assert.match((await start({ scope: 'public' })).data.message, /copy for visitors/);
	const made = await start({});
	assert.equal(made.status, 200, JSON.stringify(made.data));
	const step = (body) => heir.json(`/desk/api/restore/${made.data.id}`, body);
	const item = { id: 'intruderitem00000001', collection_id: HARBOR, accession: 'XX-0001', title: 'In', status: 'published', source_url: 'javascript:alert(1)', created_at: 1, updated_at: 1 };
	const mixed = await step({ step: 'rows', list: 'items', rows: [item], made: '2026-06-01T00:00:00.000Z' });
	assert.equal(mixed.status, 409, 'a step from another copy of the same collection');
	assert.match(mixed.data.message, /different copy/);
	assert.equal((await step({ step: 'rows', list: 'items', rows: [item] })).data.saved, 1);
	const [{ sha256: known }] = sql(`SELECT sha256 FROM file WHERE id = 'demofile000000000090'`);
	const file = { id: 'intruderfile00000001', item_id: item.id, sha256: known, name: 'x', role: 'original', created_at: 1 };
	assert.equal((await step({ step: 'rows', list: 'files', rows: [file] })).data.saved, 0, 'naming a file by its fingerprint does not open it');
	assert.equal((await step({ step: 'rows', list: 'subjects', rows: [{ item_id: before(whole), subject: 'planted' }] })).data.saved, 0, 'a row cannot join an item of another collection');
	for (const list of ['members', 'member', 'setting', 'collection']) assert.equal((await step({ step: 'rows', list, rows: [{ id: 'x' }] })).status, 400, list);
	assert.equal((await guest.text('/i/XX-0001')).status, 404, 'nothing opens before the end');
	const cancelled = await fetch(`${other.origin}/desk/api/restore/${made.data.id}`, { method: 'DELETE', headers: heir.headers({ origin: other.origin }) });
	assert.equal(cancelled.status, 200);
	assert.equal((await step({ step: 'finish' })).status, 404);
	const text = (await heir.text('/desk/settings')).body;
	assert.doesNotMatch(text, />Other </);
});
/** Any item of the collection that is already there. */
const before = () => sql(`SELECT id FROM item WHERE collection_id = '${HARBOR}' LIMIT 1`)[0].id;

test('nightly copy: everything goes to another company, whole, and only what is new goes again', async () => {
	const kept = new Map();
	let puts = 0;
	let spoil = '';
	const store = createServer(async (request, response) => {
		const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
		const say = (status, code) => response.writeHead(status).end(code ? `<Error><Code>${code}</Code></Error>` : '');
		if (!request.headers.authorization?.includes('Credential=goodkey/')) return say(403, 'InvalidAccessKeyId');
		if (request.method === 'PUT') {
			const parts = [];
			for await (const part of request) parts.push(part);
			const body = Buffer.concat(parts);
			if (createHash('sha256').update(body).digest('hex') !== request.headers['x-amz-content-sha256']) return say(400, 'XAmzContentSHA256Mismatch');
			if (Number(request.headers['content-length']) !== body.length) return say(411, 'MissingContentLength');
			kept.set(path, body);
			puts++;
			return say(200);
		}
		if (request.method === 'DELETE') return kept.delete(path), say(204);
		if (!kept.has(path)) return say(404, 'NoSuchKey');
		response.writeHead(200).end(path === spoil ? Buffer.from('spoiled') : kept.get(path));
	});
	await new Promise((resolve) => store.listen(0, '127.0.0.1', resolve));
	try {
		const endpoint = `http://127.0.0.1:${store.address().port}`;
		const fields = { collection: HARBOR, company: 'other', endpoint, bucket: 'the-bucket', folder: 'harbor', keyId: 'goodkey', secret: 'very secret' };
		await keeper.signIn('confirm');
		const wrong = await keeper.form('/desk/safekeeping/nightly?/save', { ...fields, keyId: 'badkey' });
		assert.match(wrong.value.problem, /did not recognize the key/);
		// A computer of its own may reach a drive in the same building, which often has no certificate.
		const open = (await keeper.form('/desk/safekeeping/nightly?/save', { ...fields, endpoint: 'http://storage.invalid' })).value.problem;
		assert.match(open, selfHosted ? /could not be reached/ : /https/);
		const saved = await keeper.form('/desk/safekeeping/nightly?/save', fields);
		assert.equal(saved.type, 'success', JSON.stringify(saved.result));
		assert.equal(kept.size, 0, 'the test file was removed');
		assert.doesNotMatch(JSON.stringify(sql('SELECT * FROM second_home')), /very secret/);

		const send = async () => {
			for (let n = 0; n < 60; n++) {
				const { data } = await keeper.json('/desk/api/second-home', { collection: HARBOR });
				assert.equal(data.problem, '');
				if (data.whole) return data;
			}
			assert.fail('it never finished');
		};
		await send();
		const shelf = new Map([...kept].map(([path, body]) => [path.replace('/the-bucket/harbor/', ''), { size: body.length, open: async () => new Blob([body]) }]));
		for (const path of shelf.keys()) if (path.startsWith('catalog by month/')) shelf.delete(path);
		const checked = await checkCopy(shelf, () => {});
		assert.deepEqual([checked.changed, checked.missing, checked.extra], [[], [], 0], 'it is the same complete copy');
		assert.deepEqual((await readFound(shelf)).missing, []);

		assert.match(await (await shelf.get('data/reading room/look.css').open()).text(), /url\(data:font\/woff2;base64,d09GMg/, 'the page looks like the archive without the internet');

		const all = puts;
		await send();
		assert.equal(puts, all, 'nothing is sent twice');

		// A file that comes back wrong is sent again.
		const [{ path }] = sql(`SELECT path FROM second_home_file WHERE path LIKE 'data/files/%' LIMIT 1`);
		sql(`UPDATE second_home_file SET read_at = CASE WHEN path = '${path}' THEN NULL ELSE ${Date.now()} END`);
		spoil = `/the-bucket/harbor/${path}`;
		await send();
		spoil = '';
		await send();
		assert.equal(puts, all + 1);

		// One that is deleted here stays there for a month.
		sql(`INSERT INTO second_home_file (collection_id, path, sha256, size, stored_at, gone_at) VALUES ('${HARBOR}', 'data/files/old.jpg', 'x', 1, 1, 1), ('${HARBOR}', 'data/files/recent.jpg', 'x', 1, 1, ${Date.now()})`);
		kept.set('/the-bucket/harbor/data/files/old.jpg', Buffer.from('x'));
		kept.set('/the-bucket/harbor/data/files/recent.jpg', Buffer.from('x'));
		sql(`UPDATE second_home SET catalog_mark = ''`);
		await send();
		assert.equal(kept.has('/the-bucket/harbor/data/files/old.jpg'), false);
		assert.equal(kept.has('/the-bucket/harbor/data/files/recent.jpg'), true);

		const page = (await keeper.text('/desk/safekeeping/nightly')).body;
		assert.match(page, /Everything is there/);
		assert.doesNotMatch(page, /very secret/);
	} finally {
		await keeper.form('/desk/safekeeping/nightly?/forget', { collection: HARBOR });
		store.closeAllConnections();
		store.close();
	}
	assert.equal(sql('SELECT * FROM second_home').length, 0);
});

test('safe key: it lets somebody in after three days, unless a steward says no', async () => {
	await keeper.signIn('confirm');
	const make = async () => (await keeper.form('/desk/safekeeping/key?/make', { collection: HARBOR, where: 'The safe', whole: 'yes' })).value;
	const { code, whole: installation } = await make();
	assert.match(code, /^SAFE(-[A-Z0-9]{5}){4}$/);
	assert.equal(installation, false, 'only the owner can promise the installation');
	assert.doesNotMatch(JSON.stringify(sql('SELECT * FROM safe_key')), new RegExp(code.slice(5, 10)));

	const use = async (name, typed) => {
		const person = new Person(name);
		const form = await person.form('/recover', { code: typed });
		if (form.type !== 'redirect') return { person, refused: true };
		const joined = await person.join(form.result.location.split('/').pop());
		assert.equal(joined.status, 200, JSON.stringify(joined.data));
		return { person };
	};
	assert.equal((await use('Wrong Wanda', 'SAFE-AAAAA-AAAAA-AAAAA-AAAAA')).refused, true);

	const { person: thief } = await use('Theo Thief', code.toLowerCase().replaceAll('-', ' '));
	assert.notEqual((await thief.text(`/desk/items?c=${HARBOR}`)).status, 200, 'nothing opens at once');
	assert.match((await thief.text('/account')).body, /You used the safe key/);
	const notice = (await keeper.text('/desk')).body;
	assert.match(notice, /Theo Thief has used the safe key/);
	const [{ id }] = sql('SELECT id FROM safe_key_use');
	assert.equal((await thief.form('/desk/safekeeping/key?/letIn', { use: id })).type === 'success', false);
	assert.equal((await thief.form('/desk/safekeeping/key?/stop', { use: id })).type === 'success', false);
	assert.equal((await keeper.form('/desk/safekeeping/key?/stop', { use: id })).type, 'success');
	sql('UPDATE safe_key_use SET opens_at = 1');
	assert.notEqual((await thief.text(`/desk/items?c=${HARBOR}`)).status, 200);
	assert.equal((await use('Theo Again', code)).refused, true, 'a key that was used by a stranger is over');

	const owners = () => sql('SELECT COUNT(*) AS n FROM member WHERE is_owner = 1')[0].n;
	const before = owners();
	const next = await make();
	const { person: heiress } = await use('Ivy Heiress', next.code);
	sql(`UPDATE safe_key_use SET opens_at = 1 WHERE stopped_at IS NULL`);
	await heiress.text('/account');
	assert.equal((await heiress.text(`/desk/items?c=${HARBOR}`)).status, 200, 'after the wait they look after the archive');
	assert.equal((await use('Late Lou', next.code)).refused, true, 'a key works once');
	assert.equal(owners(), before, 'the installation did not change hands');
});

test('safe key: it ends when the steward who made it leaves', async () => {
	const leaver = await steward('Lou Leaver');
	await leaver.signIn('confirm');
	const { code } = (await leaver.form('/desk/safekeeping/key?/make', { collection: HARBOR, where: 'x' })).value;
	sql(`DELETE FROM collection_role WHERE member_id = (SELECT id FROM member WHERE name = 'Lou Leaver')`);
	assert.notEqual((await leaver.form('/recover', { code })).type, 'redirect');
	assert.match((await keeper.text('/desk/safekeeping')).body, /Make one/);
});

test('safekeeping: the list says what is missing, and the accounts sheet goes with a copy', async () => {
	const page = (await keeper.text('/desk/safekeeping')).body;
	for (const line of ['Two stewards can sign in', 'Each of them has a second way in', 'The accounts are written down']) assert.match(page, new RegExp(line));
	assert.equal((await keeper.form('/desk/safekeeping/accounts?/save', { running: 'Cloudflare', hosting_email: 'archive@harbor.example', domain_renews: '2027-05-01' })).type, 'success');
	const ics = await keeper.text('/desk/safekeeping/reminders.ics');
	assert.match(ics.body, /DTSTART;VALUE=DATE:20270501/);
	const { shelf } = await copyOf(ORIGIN, keeper, HARBOR);
	assert.match(await (await shelf.get('data/catalog/storywell-export.json').open()).text(), /archive@harbor\.example/);
	assert.equal((await visitor.text('/desk/safekeeping/reminders.ics')).status === 200, false);
	const contributor = await member('Cal Contributor', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
	assert.equal((await contributor.text('/desk/safekeeping/accounts')).status, 404);
});
