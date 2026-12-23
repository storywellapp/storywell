import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { toCsv, type CatalogRow } from '../src/lib/server/catalog.ts';
import { featureOn } from '../src/lib/server/features.ts';
import { fieldKey } from '../src/lib/server/fields.ts';
import { cleanHomeUrl, pictureType } from '../src/lib/server/look.ts';
import { dublinCore } from '../src/lib/server/oai.ts';
import { recordRows, reindexRecords, reindexTranslated } from '../src/lib/server/record-search.ts';
import { toMatch } from '../src/lib/server/search.ts';
import { FEATURES } from '../src/lib/shared/features.ts';
import { groupSeries, seriesSlug } from '../src/lib/shared/series.ts';
import { kindGroups, STARTING_KEYS, STARTING_POINTS, startingPoint, unfilledBlank } from '../src/lib/shared/starting-points.ts';
import { dcmiType, isKind, KIND_GROUPS, KINDS } from '../src/lib/shared/vocab.ts';

test('starting points: each one is complete, and an unknown one falls back to a community', () => {
	for (const key of STARTING_KEYS) {
		const start = STARTING_POINTS[key];
		assert.equal(start.key, key);
		assert.deepEqual(Object.keys(start.features).sort(), [...FEATURES].sort());
		assert.ok(start.kinds.every(isKind), key);
		assert.equal(new Set(start.fields.map((field) => field.key)).size, start.fields.length);
	}
	assert.equal(startingPoint('something newer').key, 'community');
	assert.equal(startingPoint(null).key, 'community');
});

test('starting points: only people who often work alone are asked about publishing alone', () => {
	assert.deepEqual(STARTING_KEYS.filter((key) => STARTING_POINTS[key].mayPublishAlone), ['artist', 'family']);
});

test('starting points: every example has a blank, so none can be saved unread', () => {
	for (const key of STARTING_KEYS) {
		for (const [part, text] of Object.entries(STARTING_POINTS[key].examples)) assert.ok(unfilledBlank(text), `${key} ${part}`);
	}
	assert.equal(unfilledBlank('We answer to the coalition.'), null);
	assert.equal(unfilledBlank('Letters [some damaged] from the mill'), null, 'a steward’s own brackets are fine');
});

test('starting points: values that could cause harm start private', () => {
	for (const key of STARTING_KEYS) {
		for (const field of STARTING_POINTS[key].fields) {
			if (/value|price|location|condition|acquired|original|lent/i.test(`${field.key} ${field.label}`)) assert.equal(field.shown, false, field.label);
		}
	}
});

test('kinds: each is in exactly one group, and the likeliest come first', () => {
	const grouped = KIND_GROUPS.flatMap((group) => group.kinds);
	assert.deepEqual([...grouped].sort(), KINDS.map(([key]) => key).sort());
	assert.equal(new Set(grouped).size, grouped.length);
	for (const key of STARTING_KEYS) {
		const groups = kindGroups(key);
		assert.equal(groups.flatMap((group) => group.kinds).length, KINDS.length);
		assert.equal(groups[0].kinds[0].value, STARTING_POINTS[key].kinds[0]);
	}
});

test('kinds: libraries get a broad type they share, or none', () => {
	assert.equal(dcmiType('print'), 'StillImage');
	assert.equal(dcmiType('textile'), 'PhysicalObject');
	assert.equal(dcmiType('music'), 'Sound');
	assert.equal(dcmiType('newspaper'), 'Text');
	assert.equal(dcmiType('other'), null);
	assert.equal(dcmiType('unheard-of'), null);
});

test('series: one address for small differences in typing', () => {
	assert.equal(seriesSlug('Auburn Avenue, 1978-1984'), 'auburn-avenue-1978-1984');
	assert.equal(seriesSlug('Auburn Avenue 1978–1984'), 'auburn-avenue-1978-1984');
	assert.equal(seriesSlug('Église & École'), 'eglise-ecole');
	assert.equal(seriesSlug('奥本大道'), '奥本大道');
	assert.equal(seriesSlug('***'), '***');
	assert.deepEqual(groupSeries([{ series: 'Box 1', n: 2 }, { series: 'Box 2', n: 1 }, { series: 'box 1', n: 5 }]), [
		{ slug: 'box-1', name: 'box 1', names: ['Box 1', 'box 1'], n: 7 },
		{ slug: 'box-2', name: 'Box 2', names: ['Box 2'], n: 1 }
	]);
});

test('search: object numbers are found by their parts', () => {
	assert.equal(toMatch('1994.12.3'), '"1994 12 3"*');
	assert.equal(toMatch('2001/4 mill'), '"2001 4"* "mill"*');
});

test('fields: a name becomes a plain key', () => {
	assert.equal(fieldKey('Où est l’original?'), 'ou_est_l_original');
	assert.equal(fieldKey('奥本'), 'field');
});

test('logo: only real pictures are accepted, whatever they call themselves', () => {
	assert.equal(pictureType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), 'image/png');
	assert.equal(pictureType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
	assert.equal(pictureType(new TextEncoder().encode('RIFF1234WEBPVP8 ')), 'image/webp');
	assert.equal(pictureType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')), null);
	assert.equal(pictureType(new Uint8Array()), null);
});

test('main website: only ordinary web addresses', () => {
	assert.equal(cleanHomeUrl(''), '');
	assert.equal(cleanHomeUrl('www.example.org'), 'https://www.example.org/');
	assert.equal(cleanHomeUrl('http://example.org/visit'), 'http://example.org/visit');
	for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://user:pass@example.org', 'localhost', 'not a site']) {
		assert.equal(cleanHomeUrl(bad), null, bad);
	}
});

const row = (over: Partial<CatalogRow> = {}): CatalogRow => ({
	id: 'i1', accession: 'HS-0001', title: 'Loom', summary: '', creator: '', publisher: '', date_text: '', kind: 'object', language: '', place: '',
	source: '', rights: 'CNE', local_id: '1994.12.3', series: 'Weave room', updated_at: 0, status: 'published', slug: 'hs', collection_title: 'HS', ...over
});

test('catalog: the spreadsheet gains the organization’s own columns, safely quoted', () => {
	const own = { columns: [{ key: 'medium', label: '=Medium' }], byItem: new Map([['i1', [{ key: 'medium', label: '=Medium', value: 'Iron, oak' }]]]) };
	const [head, line] = toCsv([row()], 'https://a.example', own).split('\n');
	assert.ok(head.endsWith(`url,subject,format,rights_uri,thumbnail,object_number,series,"'=Medium"`), head);
	assert.ok(line.endsWith('"1994.12.3","Weave room","Iron, oak"'), line);
});

test('catalog: other libraries get the broad type, the object number and own fields', () => {
	const xml = dublinCore({ ...row(), description: '', rights_holder: '', rights_note: '', embed_sites: '[]' }, [], [], [
		{ key: 'medium', label: 'Medium', value: 'Iron & oak' },
		{ key: 'credit_line', label: 'Credit line', value: 'Gift of the Allens' }
	], 'oai_dc', 'https://a.example', 'The Archive');
	for (const part of ['<dc:type>PhysicalObject</dc:type>', '<dc:format>Iron &amp; oak</dc:format>', '<dc:description>Credit line: Gift of the Allens</dc:description>', '<dc:identifier>1994.12.3</dc:identifier>', '<dc:relation>Weave room</dc:relation>']) {
		assert.ok(xml.includes(part), part);
	}
});

/** Runs the app's own SQL on a real database. */
function database() {
	const db = new DatabaseSync(':memory:');
	const folder = new URL('../migrations/', import.meta.url);
	for (const name of readdirSync(folder).filter((one) => one.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(name, folder), 'utf8'));
	db.exec(`INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('c', 'c', 'C', 'C', 0);
		INSERT INTO item (id, collection_id, accession, title, status, record_access, local_id, series, created_at, updated_at) VALUES ('i', 'c', 'C-1', 'Loom', 'published', 'public', '1994.12.3', 'Weave room', 0, 0);
		INSERT INTO field (id, collection_id, key, label, shown) VALUES ('open', 'c', 'medium', 'Medium', 1), ('shut', 'c', 'shelf', 'Shelf', 0);
		INSERT INTO item_field (item_id, field_id, value) VALUES ('i', 'open', 'cast iron'), ('i', 'shut', 'basement');`);
	const run = (statement: unknown) => {
		const { sql, params } = statement as { sql: string; params: string[] };
		db.prepare(sql).run(...params);
	};
	const d1 = { prepare: (sql: string) => ({ bind: (...params: string[]) => ({ sql, params }) }) } as unknown as D1Database;
	const scopes = (word: string) =>
		(db.prepare('SELECT scope FROM search WHERE search MATCH ?').all(word) as { scope: string }[]).map((found) => found.scope);
	return { db, d1, run, scopes };
}

test('search table: private fields are kept apart from what visitors can find', () => {
	const { d1, run, scopes, db } = database();
	recordRows(d1, 'item.id = ?', ['i']).forEach(run);
	assert.deepEqual(scopes('iron'), ['record']);
	assert.deepEqual(scopes('weave'), ['record']);
	assert.deepEqual(scopes('"1994 12 3"'), ['record']);
	assert.deepEqual(scopes('basement'), ['desk']);

	db.exec("UPDATE field SET shown = 0 WHERE id = 'open'");
	reindexRecords(d1, 'c').forEach(run);
	assert.deepEqual(scopes('iron'), ['desk']);
	assert.deepEqual(scopes('loom').sort(), ['desk', 'record'], 'no row is left behind or doubled');
});

test('search table: a translation is found once it is published, and only while the record has the words it was made from', () => {
	const { d1, run, scopes, db } = database();
	db.exec(`UPDATE item SET summary = 'Used by Ruth Odom.' WHERE id = 'i';
		INSERT INTO translation (id, collection_id, item_id, lang, status, created_at, updated_at) VALUES ('t', 'c', 'i', 'es', 'draft', 0, 0);
		INSERT INTO translation_part (translation_id, original, words) VALUES ('t', 'Loom', 'Telar'), ('t', 'Used by Ruth Odom.', 'Lo usó Ruth Odom.'), ('t', 'Something older.', 'Algo secreto.');`);
	const again = () => reindexTranslated(d1, 'i').forEach(run);
	again();
	assert.deepEqual(scopes('telar'), []);
	db.exec("UPDATE translation SET status = 'published'");
	again();
	again();
	assert.deepEqual(scopes('telar'), ['translation']);
	assert.deepEqual(scopes('uso'), ['translation'], 'without the mark on the letter');
	assert.deepEqual(scopes('secreto'), [], 'the record never had, or no longer has, those words');
	assert.deepEqual({ ...db.prepare("SELECT title, page FROM search WHERE scope = 'translation'").get() }, { title: 'Telar', page: 'es' });

	db.exec("UPDATE item SET summary = 'A name was taken out here.'");
	reindexRecords(d1, 'c').forEach(run);
	assert.deepEqual(scopes('telar'), ['translation']);
	assert.deepEqual(scopes('uso'), []);
	db.exec("UPDATE item SET status = 'withdrawn'");
	reindexRecords(d1, 'c').forEach(run);
	assert.deepEqual(scopes('telar'), []);
});

test('parts: a part is on unless it was turned off, even if the setting is unreadable', () => {
	const { db } = database();
	const on = () => (db.prepare(`SELECT ${featureOn('item', 'names')} AS yes FROM item`).get() as { yes: number }).yes;
	assert.equal(on(), 1);
	db.exec(`UPDATE collection SET features = '{"names":false}'`);
	assert.equal(on(), 0);
	db.exec(`UPDATE collection SET features = '{"names":true}'`);
	assert.equal(on(), 1);
	db.exec(`UPDATE collection SET features = 'not json'`);
	assert.equal(on(), 1);
});
