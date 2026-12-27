// One tool for different people: starting points, own fields, series, parts
// that can be turned off, and how the archive presents itself.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anonymous, ORIGIN, Person } from '../support/client.mjs';
import { HARBOR, sha256, sql } from '../support/helpers.mjs';

async function member(name, grants) {
	const token = `starting-${name.replace(/\W/g, '')}`;
	const hash = sha256(token);
	sql(`INSERT INTO invite (token_hash, id, kind, grants, created_at, expires_at) VALUES ('${hash}', '${hash.slice(0, 20)}', 'join', '${JSON.stringify(grants)}', 0, ${Date.now() + 86400000})`);
	const person = new Person(name);
	const joined = await person.join(token);
	assert.equal(joined.status, 200, `${name}: ${JSON.stringify(joined.data)}`);
	return person;
}
const steward = (name) => member(name, { roles: [{ collectionId: HARBOR, role: 'steward' }] });

const visitor = anonymous();
const site = '/c/harbor-street-mill';
const YES = { rights: 'on', people: 'on', harm: 'on', accuracy: 'on' };
const quote = (value) => String(value).replaceAll("'", "''");

let ana;
let ben;
let cal;
let owner;

test('people: two stewards, a contributor and the owner', async () => {
	ana = await steward('Ana Fields');
	ben = await steward('Ben Fields');
	cal = await member('Cal Contributor', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
	owner = await member('Oona Owner', { circles: [] });
	sql("UPDATE member SET is_owner = 1 WHERE name = 'Oona Owner'");
});

/** What the item editor sends for an item as it stands, with some boxes changed. */
function editorForm(id, changes = {}) {
	const [item] = sql(`SELECT * FROM item WHERE id = '${id}'`);
	const subjects = sql(`SELECT subject FROM item_subject WHERE item_id = '${id}' ORDER BY subject`).map((row) => row.subject);
	const boxes = ['title', 'title_as_found', 'kind', 'summary', 'description', 'creator', 'publisher', 'date_text', 'language', 'place', 'source', 'source_url', 'rights', 'rights_holder', 'rights_note', 'content_note', 'series', 'local_id'];
	return { ...Object.fromEntries(boxes.map((key) => [key, item[key]])), subjects: subjects.join(', '), ...changes };
}
const itemId = (accession) => sql(`SELECT id FROM item WHERE accession = '${accession}'`)[0].id;
const status = (id) => sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status;
const field = (label) => sql(`SELECT * FROM field WHERE label = '${quote(label)}'`)[0];

/** Saves an item and has the second steward approve it again. */
async function editAndApprove(id, changes) {
	const saved = await ana.form(`/desk/items/${id}?/save`, editorForm(id, changes));
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	assert.equal(status(id), 'review', 'new public words wait for a second steward');
	const approved = await ben.approve(`/desk/items/${id}`);
	assert.equal(approved.type, 'success', JSON.stringify(approved.result));
}

test('fields: a museum’s usual ones are offered, and each is private unless it says otherwise', async () => {
	// Other test files add fields to the same sample collection, some with the same names.
	sql(`DELETE FROM field WHERE collection_id = '${HARBOR}'`);
	await ana.form('/desk/settings?/starting', { collection: HARBOR, kind: 'museum' });
	const added = await ana.form('/desk/settings?/suggestedFields', { collection: HARBOR, suggest: ['medium', 'credit_line', 'location', 'insurance_value'] });
	assert.equal(added.type, 'success', JSON.stringify(added.result));
	const own = await ana.form('/desk/settings?/addField', { collection: HARBOR, label: 'Curator’s note' });
	assert.equal(own.type, 'success');
	assert.deepEqual(
		sql(`SELECT label, shown FROM field WHERE collection_id = '${HARBOR}' ORDER BY sort`).map((row) => [row.label, row.shown]),
		[['Medium', 1], ['Credit line', 1], ['Location in the building', 0], ['Insurance value', 0], ['Curator’s note', 0]]
	);
	const again = await ana.form('/desk/settings?/addField', { collection: HARBOR, label: 'medium' });
	assert.equal(again.type, 'failure', 'two fields cannot share a name');
});

test('fields: people outside the collection cannot touch them', async () => {
	const stranger = await member('Sid Stranger', { roles: [{ collectionId: 'another', role: 'steward' }] }).catch(() => null);
	const { id } = field('Medium');
	for (const person of [cal, owner, visitor, stranger].filter(Boolean)) {
		for (const [action, extra] of [['saveField', { label: 'X', shown: '1' }], ['removeField', {}], ['agreeField', {}], ['moveField', { by: 'up' }]]) {
			const result = await person.form(`/desk/settings?/${action}`, { field: id, ...extra });
			assert.notEqual(result.type, 'success', `${person.name} ${action}`);
		}
	}
	assert.equal(field('Medium').label, 'Medium');
});

const SECRET = /SENTINELSHELF|SENTINELVALUE|SENTINELNOTE/;
let item;

test('fields: public ones appear on the item, and changing them takes a second steward', async () => {
	item = itemId('HS-0001');
	await editAndApprove(item, {
		[`own_${field('Medium').id}`]: 'Pencil on ruled paper',
		[`own_${field('Credit line').id}`]: 'Gift of the Allen family',
		[`own_${field('Location in the building').id}`]: 'SENTINELSHELF nine',
		[`own_${field('Insurance value').id}`]: 'SENTINELVALUE four hundred',
		[`own_${field('Curator’s note').id}`]: 'SENTINELNOTE ask the cousin',
		series: 'Wage books, 1889-1901',
		local_id: '1994.12.3'
	});
	const page = await visitor.text('/i/HS-0001');
	assert.match(page.body, /Pencil on ruled paper/);
	assert.match(page.body, /Gift of the Allen family/);
	assert.match(page.body, /Object number/);
	assert.match(page.body, /1994\.12\.3/);
	assert.match(page.body, /\/c\/harbor-street-mill\/series\/wage-books-1889-1901/);
	assert.doesNotMatch(page.body, SECRET);
});

test('fields: a change to a private one is saved at once, and the item stays up', async () => {
	const saved = await ana.form(`/desk/items/${item}?/save`, editorForm(item, { [`own_${field('Location in the building').id}`]: 'SENTINELSHELF ten' }));
	assert.equal(saved.type, 'success');
	assert.equal(status(item), 'published');
	assert.equal(sql(`SELECT value FROM item_field WHERE item_id = '${item}' AND field_id = '${field('Location in the building').id}'`)[0].value, 'SENTINELSHELF ten');
	const [event] = sql("SELECT detail FROM event WHERE action = 'item.edited' ORDER BY seq DESC LIMIT 1");
	assert.match(event.detail, /"location"/, 'the history says which field changed');
	assert.doesNotMatch(event.detail, SECRET, 'the history does not repeat what it says');
});

const everywhere = [
	'/',
	'/collections',
	site,
	`${site}?view=list`,
	`${site}?view=time`,
	`${site}?series=wage-books-1889-1901`,
	`${site}/series`,
	`${site}/series/wage-books-1889-1901`,
	`${site}/names`,
	`${site}/findings`,
	`${site}/about`,
	`${site}/stories`,
	`${site}/places`,
	`${site}/catalog.csv`,
	'/i/HS-0001',
	'/i/HS-0001/text',
	'/search?q=SENTINELSHELF',
	'/search?q=SENTINELVALUE',
	'/search?q=four+hundred',
	'/search?q=1994.12.3',
	'/oai?verb=ListRecords&metadataPrefix=oai_dc',
	'/oai?verb=ListIdentifiers&metadataPrefix=oai_dc',
	'/sitemap.xml',
	...['/', '/i/HS-0001/', `${site}/`, `${site}/series/`, `${site}/series/wage-books-1889-1901/`, '/search/', '/collections/'].map((path) => `${path}__data.json`),
	'/search/__data.json?q=four+hundred'
];

async function nothingPrivate(who) {
	for (const path of everywhere) {
		const { body, status: code } = await who.text(path);
		assert.ok(code < 500, `${path} gave ${code}`);
		// A search page repeats what was typed, so only words that were not typed count as a leak.
		const shown = path.includes('q=SENTINEL') ? body.replaceAll(/SENTINEL(SHELF|VALUE)(?! (nine|ten|four))/g, '') : body;
		assert.doesNotMatch(shown, SECRET, `${who.name} at ${path}`);
		assert.doesNotMatch(body, /Location in the building|Insurance value|Curator’s note/, `${who.name} sees a private field’s name at ${path}`);
	}
}

test('leaks: private fields never leave the Desk, on any page, search or feed', async () => {
	await nothingPrivate(visitor);
	await nothingPrivate(owner);
	const found = await visitor.text('/search?q=four+hundred');
	assert.doesNotMatch(found.body, /\/i\/HS-0001/, 'a private value does not even bring up the item');
});

test('leaks: public pages leave private fields out for stewards too', async () => {
	await nothingPrivate(ana);
});

test('fields: public ones are found in search and sent to the spreadsheet and other libraries', async () => {
	assert.match((await visitor.text('/search?q=ruled+paper')).body, /\/i\/HS-0001/);
	assert.match((await visitor.text('/search?q=1994.12.3')).body, /\/i\/HS-0001/);
	const csv = (await visitor.text(`${site}/catalog.csv`)).body.split('\n');
	assert.match(csv[0], /object_number,series,"Medium","Credit line"$/);
	assert.match(csv.find((line) => line.includes('HS-0001')), /"1994\.12\.3","Wage books, 1889-1901","Pencil on ruled paper","Gift of the Allen family"$/);
	const record = (await visitor.text(`/oai?verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:${new URL(ORIGIN).hostname}:HS-0001`)).body;
	assert.match(record, /<dc:format>Pencil on ruled paper<\/dc:format>/);
	assert.match(record, /<dc:relation>Wage books, 1889-1901<\/dc:relation>/);
	assert.doesNotMatch(record, SECRET);
});

test('fields: stewards search private ones on the Desk, and contributors cannot', async () => {
	assert.match((await ana.text('/desk/items?q=SENTINELVALUE')).body, /HS-0001/);
	const { data } = await (async () => {
		const bytes = Buffer.from('contributed page');
		const hash = sha256(bytes);
		await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=text/plain&step=single`, { method: 'PUT', headers: cal.headers({ origin: ORIGIN, 'content-type': 'text/plain' }), body: bytes });
		return cal.json('/desk/api/items', { collectionId: HARBOR, title: 'Cal’s find', kind: 'newspaper', series: 'Clippings', creator: 'The Alder Falls Post', file: { sha256: hash, name: 'find.txt' } });
	})();
	assert.ok(data.id, JSON.stringify(data));
	const [made] = sql(`SELECT kind, series, creator FROM item WHERE id = '${data.id}'`);
	assert.deepEqual({ ...made }, { kind: 'newspaper', series: 'Clippings', creator: 'The Alder Falls Post' });

	const shelf = field('Location in the building');
	await ana.form(`/desk/items/${data.id}?/save`, editorForm(data.id, { [`own_${shelf.id}`]: 'SENTINELSHELF back room' }));
	const editor = await cal.text(`/desk/items/${data.id}`);
	assert.equal(editor.status, 200);
	assert.match(editor.body, /Medium/);
	assert.doesNotMatch(editor.body, /SENTINELSHELF|Location in the building/);
	assert.doesNotMatch((await cal.text('/desk/items?q=back+room')).body, /Cal’s find/);

	await cal.form(`/desk/items/${data.id}?/save`, editorForm(data.id, { [`own_${shelf.id}`]: 'overwritten', [`own_${field('Medium').id}`]: 'Newsprint' }));
	const values = Object.fromEntries(sql(`SELECT field.key, value FROM item_field JOIN field ON field.id = field_id WHERE item_id = '${data.id}'`).map((row) => [row.key, row.value]));
	assert.deepEqual(values, { medium: 'Newsprint', location: 'SENTINELSHELF back room' });
});

test('fields: showing a private one takes a second steward, and hides nothing meanwhile', async () => {
	const note = field('Curator’s note');
	const asked = await ana.form('/desk/settings?/saveField', { field: note.id, label: 'Curator’s note', help: '', shown: '1' });
	assert.equal(asked.value?.asked, true, JSON.stringify(asked.result));
	assert.equal(status(item), 'published');
	assert.doesNotMatch((await visitor.text('/i/HS-0001')).body, SECRET);
	assert.match((await ben.text('/desk')).body, /Curator’s note/, 'it waits in the queue');
	assert.match((await ben.text('/desk/settings')).body, /SENTINELNOTE ask the cousin/, 'the second steward can read what would be shown');

	/** Reads what is waiting and answers yes to that version of it. */
	const agree = async (person) => {
		const { body } = await person.text('/desk/settings');
		const seen = body.match(new RegExp(`name="field" value="${note.id}"[^>]*>\\s*(?:<!--[^>]*-->\\s*)*<input[^>]*name="seen" value="(\\d+)"`))?.[1] ?? '';
		return person.form('/desk/settings?/agreeField', { field: note.id, seen });
	};
	const alone = await agree(ana);
	assert.equal(alone.type, 'failure', 'the one who asked cannot agree');

	// Someone who changes the words becomes the one who asked.
	await ben.form(`/desk/items/${item}?/save`, editorForm(item, { [`own_${note.id}`]: 'Ask the cousin in Mobile' }));
	assert.equal((await agree(ben)).type, 'failure');
	const agreed = await agree(ana);
	assert.equal(agreed.type, 'success', JSON.stringify(agreed.result));
	assert.match((await visitor.text('/i/HS-0001')).body, /Ask the cousin in Mobile/);
	assert.match((await visitor.text('/search?q=cousin+Mobile')).body, /\/i\/HS-0001/);
	const [event] = sql("SELECT detail FROM event WHERE action = 'field.shown_to_visitors' ORDER BY seq DESC LIMIT 1");
	assert.match(event.detail, /"items":1/);
	assert.doesNotMatch(event.detail, /cousin/);
});

test('fields: hiding one takes one steward and is instant, in search and feeds as well', async () => {
	const note = field('Curator’s note');
	await ana.form('/desk/settings?/saveField', { field: note.id, label: 'Curator’s note', help: '', shown: '0' });
	assert.doesNotMatch((await visitor.text('/i/HS-0001')).body, /cousin in Mobile/);
	assert.doesNotMatch((await visitor.text('/search?q=cousin+Mobile')).body, /\/i\/HS-0001/);
	assert.doesNotMatch((await visitor.text(`${site}/catalog.csv`)).body, /cousin/);
	assert.doesNotMatch((await visitor.text('/oai?verb=ListRecords&metadataPrefix=oai_dc')).body, /cousin/);
});

test('fields: order, names, and removing one that is in use', async () => {
	const credit = field('Credit line');
	await ana.form('/desk/settings?/moveField', { field: credit.id, by: 'up' });
	await ana.form('/desk/settings?/saveField', { field: credit.id, label: 'Given by', help: '', shown: '1' });
	const page = (await visitor.text('/i/HS-0001')).body;
	assert.ok(page.indexOf('Given by') > 0 && page.indexOf('Given by') < page.indexOf('Medium'));

	const value = field('Insurance value');
	// Joining counts as a recent passkey touch, so let that one grow old.
	sql('UPDATE session SET verified_at = 0');
	const hasty = await ana.form('/desk/settings?/removeField', { field: value.id });
	assert.equal(hasty.type, 'failure', 'deleting what is written on items needs a passkey');
	await ana.signIn('confirm');
	assert.equal((await ana.form('/desk/settings?/removeField', { field: value.id })).type, 'success');
	assert.equal(sql(`SELECT COUNT(*) AS n FROM item_field WHERE field_id = '${value.id}'`)[0].n, 0);
	assert.doesNotMatch((await ana.text('/desk/items?q=SENTINELVALUE')).body, /HS-0001/);
});

test('export: the full copy holds every own field, private ones included', async () => {
	const hash = sha256('export-starting');
	const columns = sql('PRAGMA table_info(export_token)').map((column) => column.name);
	const known = { token_hash: hash, collection_id: HARBOR, created_at: 0, expires_at: Date.now() + 1e6, id: hash.slice(0, 20), label: 'test' };
	const use = columns.filter((name) => name in known);
	sql(`INSERT INTO export_token (${use.join(', ')}) VALUES (${use.map((name) => (typeof known[name] === 'number' ? known[name] : `'${known[name]}'`)).join(', ')})`);
	const manifest = await (await fetch(`${ORIGIN}/api/export/manifest`, { headers: { authorization: 'Bearer export-starting' } })).json();
	assert.ok(manifest.fields.some((row) => row.label === 'Location in the building' && row.shown === 0));
	assert.ok(manifest.item_fields.some((row) => row.value === 'SENTINELSHELF ten'));
});

test('series: a filter, a list and an address to share, with nothing private in them', async () => {
	const one = await visitor.text(`${site}/series/wage-books-1889-1901`);
	assert.equal(one.status, 200);
	assert.match(one.body, /\/i\/HS-0001/);
	assert.equal((await visitor.text(`${site}/series/clippings`)).status, 404, 'a series of drafts looks missing');
	assert.doesNotMatch((await visitor.text(`${site}/series`)).body, /Clippings/);
	const filtered = (await visitor.text(`${site}?view=list&series=wage-books-1889-1901`)).body;
	assert.match(filtered, /\/i\/HS-0001/);
	assert.doesNotMatch(filtered, /href="\/i\/HS-0002"/);
	assert.match((await visitor.text(`${site}?series=clippings`)).body, /Nothing matches those choices/);
});

test('settings: an unticked part is saved as off, and its pages are gone', async () => {
	const base = { collection: HARBOR, title: 'Harbor Street Mill', listed: 'on', second_review: 'on', parts: '1' };
	const people = sql(`SELECT id FROM person WHERE collection_id = '${HARBOR}' AND status = 'published' AND living = 0 LIMIT 1`)[0].id;
	const claim = sql(`SELECT id FROM finding WHERE collection_id = '${HARBOR}' AND status = 'published' LIMIT 1`)[0].id;
	const place = sql(`SELECT id FROM place WHERE collection_id = '${HARBOR}' AND status = 'published' AND access = 'public' LIMIT 1`)[0].id;
	assert.equal((await visitor.text(`/n/${people}`)).status, 200);
	const kept = sql(`SELECT summary, statement, language_note, features FROM collection WHERE id = '${HARBOR}'`)[0];

	const saved = await ana.form('/desk/settings?/collection', { ...base, summary: kept.summary, statement: kept.statement, language_note: kept.language_note });
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	assert.deepEqual(JSON.parse(sql(`SELECT features FROM collection WHERE id = '${HARBOR}'`)[0].features), {
		exhibits: false, stories: false, gatherings: false, places: false, interviews: false, names: false, findings: false
	});
	for (const path of [`${site}/names`, `${site}/gatherings`, `${site}/learning`, `${site}/findings`, `${site}/stories`, `${site}/places`, `${site}/tours/canal-row-walk`, `/n/${people}`, `/f/${claim}`, `/p/${place}`]) {
		assert.equal((await visitor.text(path)).status, 404, path);
	}
	for (const path of ['/desk/gatherings', '/desk/names', '/desk/findings', '/desk/stories', '/desk/places', '/desk/places/markers/print', '/desk/interviews/new', `/desk/names/${people}`, `/desk/findings/${claim}`, `/desk/places/${place}`]) {
		assert.equal((await ana.text(path)).status, 404, path);
	}
	const front = (await visitor.text(site)).body;
	assert.doesNotMatch(front, /\/names"|\/findings"|\/stories"|\/places"/);
	assert.doesNotMatch((await visitor.text('/i/HS-0001')).body, /href="\/(n|f)\//, 'links from items go too');
	assert.doesNotMatch((await visitor.text('/search?q=Allen')).body, /href="\/n\//);
	assert.doesNotMatch((await ana.text('/desk/add')).body, /interviews\/new/);
	assert.match((await visitor.text('/m/millgate')).body, /harbor-street-mill/, 'a sign still leads to the collection');
	assert.equal((await visitor.text('/i/HS-0011')).status, 200, 'an interview already published stays as an item');

	const [event] = sql("SELECT detail FROM event WHERE action = 'collection.edited' ORDER BY seq DESC LIMIT 1");
	assert.match(event.detail, /"names":"off"/);

	// Everything comes back as it was.
	await ana.form('/desk/settings?/collection', { ...base, summary: kept.summary, statement: kept.statement, language_note: kept.language_note, exhibits: 'on', stories: 'on', places: 'on', interviews: 'on', names: 'on', findings: 'on' });
	for (const path of [`/n/${people}`, `/f/${claim}`, `/p/${place}`]) assert.equal((await visitor.text(path)).status, 200, path);
});

test('charter: an example cannot be saved with its blanks still in it', async () => {
	const before = sql(`SELECT answers_to FROM collection WHERE id = '${HARBOR}'`)[0].answers_to;
	const refused = await ana.form('/desk/settings?/charter', { collection: HARBOR, answers_to: 'The [board or committee] of the Mill Museum.', collects: '', declines: '', decides: '' });
	assert.equal(refused.type, 'failure');
	assert.match(refused.value.problem, /\[board or committee\]/);
	assert.equal(refused.value.typed.answers_to, 'The [board or committee] of the Mill Museum.', 'what was typed is not lost');
	assert.equal(sql(`SELECT answers_to FROM collection WHERE id = '${HARBOR}'`)[0].answers_to, before);
	assert.match((await ana.text('/desk/settings')).body, /See an example/);
});

test('starting points: an artist can choose to publish alone, and the history says so', async () => {
	const made = await owner.form('/desk/settings?/newCollection', { title: 'Oona Prints', kind: 'artist', review: 'one', self_steward: 'on' });
	assert.equal(made.type, 'success', JSON.stringify(made.result));
	const [collection] = sql("SELECT * FROM collection WHERE title = 'Oona Prints'");
	assert.equal(collection.kind, 'artist');
	assert.equal(collection.second_review, 0);
	assert.equal(JSON.parse(collection.features).names, false);
	assert.match(sql(`SELECT detail FROM event WHERE action = 'collection.created' AND collection_id = '${collection.id}'`)[0].detail, /"second_review":0/);

	const desk = (await owner.text(`/desk?c=${collection.id}`)).body;
	assert.match(desk, /Add a first body of work/);
	assert.match(desk, /Add a credit line/);
	assert.doesNotMatch(desk, /Invite a second steward/, 'someone who chose to work alone is not sent to find a second person');

	const now = Date.now();
	sql(`INSERT INTO item (id, collection_id, accession, title, status, created_by, series, rights_holder, created_at, updated_at, record_access, file_access) VALUES ('oonaitem000000000001', '${collection.id}', 'OP-9001', 'Pool hall', 'draft', NULL, 'Auburn Avenue', 'Oona Owner', ${now}, ${now}, 'public', 'public')`);
	const sent = await owner.form('/desk/items/oonaitem000000000001?/submit', YES);
	assert.equal(sent.type, 'success', JSON.stringify(sent.result));
	assert.equal(status('oonaitem000000000001'), 'published');
	assert.match((await visitor.text(`/c/${collection.slug}/series/auburn-avenue`)).body, /Pool hall/);
	assert.match((await visitor.text(`/c/${collection.slug}/series`)).body, /Bodies of work/);
	assert.match((await visitor.text(`/c/${collection.slug}/about`)).body, /One person can publish here/);
});

test('starting points: for a museum, two people always start out agreeing', async () => {
	await owner.form('/desk/settings?/newCollection', { title: 'Oona Museum', kind: 'museum', review: 'one', self_steward: 'on' });
	const [collection] = sql("SELECT * FROM collection WHERE title = 'Oona Museum'");
	assert.equal(collection.second_review, 1);
	const desk = (await owner.text(`/desk?c=${collection.id}`)).body;
	assert.match(desk, /Bring in your catalog/);
	assert.match(desk, /Let your website show your exhibits/);
	assert.match(desk, /Invite a second steward/);
});

test('starting points: changing it later deletes nothing, and moves parts only if asked', async () => {
	const features = () => JSON.parse(sql(`SELECT features FROM collection WHERE id = '${HARBOR}'`)[0].features);
	const before = features();
	await ana.form('/desk/settings?/starting', { collection: HARBOR, kind: 'oral-history' });
	assert.deepEqual(features(), before);
	assert.match((await ana.text('/desk')).body, /Record a test interview|Queue/);
	await ana.form('/desk/settings?/starting', { collection: HARBOR, kind: 'community', usual_parts: 'on' });
	assert.equal(features().findings, true);
	assert.equal((await ana.form('/desk/settings?/starting', { collection: HARBOR, kind: 'nonsense' })).type, 'failure');
	assert.ok(sql(`SELECT COUNT(*) AS n FROM field WHERE collection_id = '${HARBOR}'`)[0].n >= 4);
});

// A one-pixel PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function look(person, fields, logo) {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.append(key, value);
	if (logo) body.append('logo', new File([logo.bytes], logo.name, { type: logo.type }));
	const response = await fetch(`${ORIGIN}/desk/look?/save`, { method: 'POST', headers: person.headers({ origin: ORIGIN, 'x-sveltekit-action': 'true', accept: 'application/json' }), body });
	return response.json();
}

test('look: a museum shows its own logo and a way back to its website', async () => {
	assert.notEqual((await look(ana, { home_url: 'evil.example.org' })).type, 'success', 'only the owner');
	const svg = await look(owner, {}, { bytes: '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', name: 'logo.png', type: 'image/png' });
	assert.equal(svg.type, 'failure', 'a drawing is refused, whatever it is called');
	assert.equal((await look(owner, { home_url: 'javascript:alert(1)' })).type, 'failure');

	const saved = await look(owner, { home_url: 'www.yourmuseum.example', front: 'wall', logo_width: '120', logo_height: '40' }, { bytes: PNG, name: 'logo.png', type: 'image/png' });
	assert.equal(saved.type, 'success', JSON.stringify(saved));
	const { body } = await visitor.text('/');
	assert.match(body, /href="https:\/\/www\.yourmuseum\.example\/"[^>]*>yourmuseum\.example</);
	const address = body.match(/\/logo\/[0-9a-f]{64}/)[0];
	const picture = await fetch(ORIGIN + address);
	assert.equal(picture.status, 200);
	assert.equal(picture.headers.get('content-type'), 'image/png');
	assert.match(picture.headers.get('content-security-policy'), /sandbox/);
	assert.deepEqual(Buffer.from(await picture.arrayBuffer()), PNG);
	assert.equal((await fetch(`${ORIGIN}/logo/${'0'.repeat(64)}`)).status, 404);

	await look(owner, { home_url: '', front: 'wall', remove_logo: 'on' });
	assert.equal((await fetch(ORIGIN + address)).status, 404);
	assert.doesNotMatch((await visitor.text('/')).body, /\/logo\/|yourmuseum/);
});

test('look: the home page opens with the wall, the list, or an exhibit anyone may see', async () => {
	await look(owner, { front: 'collections' });
	const list = (await visitor.text('/')).body;
	assert.match(list, /Harbor Street Mill/);
	assert.doesNotMatch(list, /href="\/i\//);

	const now = Date.now();
	sql(`INSERT INTO exhibit (id, collection_id, slug, title, access, status, created_at, updated_at) VALUES ('startexhibit00000001', '${HARBOR}', 'first-shift', 'First shift', 'public', 'draft', ${now}, ${now})`);
	assert.equal((await look(owner, { front: 'exhibit:startexhibit00000001' })).type, 'failure', 'a draft cannot greet visitors');
	sql("UPDATE exhibit SET status = 'published' WHERE id = 'startexhibit00000001'");
	assert.equal((await look(owner, { front: 'exhibit:startexhibit00000001' })).type, 'success');
	const home = await visitor.get('/');
	assert.equal(home.status, 307);
	assert.equal(home.headers.get('location'), '/c/harbor-street-mill/exhibits/first-shift');
	assert.equal((await visitor.text('/collections')).status, 200, 'the list is still one step away');

	sql("UPDATE exhibit SET status = 'draft' WHERE id = 'startexhibit00000001'");
	assert.equal((await visitor.text('/')).status, 200, 'when it is taken down, the home page still opens');
	await look(owner, { front: 'wall' });
	sql("DELETE FROM exhibit WHERE id = 'startexhibit00000001'");
});

test('desk: a page about one item belongs to that item’s collection, wherever it is opened from', async () => {
	sql("INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('secondcollection0001', 'aaa-second', 'ZZ', 'AAA second', 1)");
	const both = await member('Bo Both', { roles: ['secondcollection0001', HARBOR].map((collectionId) => ({ collectionId, role: 'steward' })) });
	const chosen = async (path) => /<option value="(\w+)"[^>]* selected/.exec(await (await both.get(path)).text())?.[1];
	assert.equal(await chosen('/desk?c=secondcollection0001'), 'secondcollection0001');
	const [item] = sql(`SELECT id FROM item WHERE accession = 'HS-0003'`);
	assert.equal(await chosen(`/desk/items/${item.id}`), HARBOR);
	assert.equal(await chosen(`/desk/items/${item.id}/words?c=secondcollection0001`), HARBOR);
	assert.equal(await chosen('/desk/items'), HARBOR, 'and the next page stays there');
	sql("DELETE FROM collection_role WHERE collection_id = 'secondcollection0001'; DELETE FROM collection WHERE id = 'secondcollection0001'");
});
