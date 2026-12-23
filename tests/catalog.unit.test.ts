import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import type { CatalogRow } from '../src/lib/server/catalog.ts';
import { dublinCore } from '../src/lib/server/oai.ts';
import { isTermUri, lookUpTerm } from '../src/lib/server/terms.ts';
import { NO_WORDS } from '../src/lib/shared/bring/photo-words.ts';
import { groupPictures, picturesSheet } from '../src/lib/shared/bring/pictures.ts';
import { dcmiType } from '../src/lib/shared/describe.ts';
import { DC_COLUMNS, dublinCoreCsv, FIELD_TERMS, rightsAddress, toDublinCore } from '../src/lib/shared/dublin-core.js';
import { buildEad, escapeXml } from '../src/lib/shared/ead.js';
import { GUIDE_PARTS, guideDefaults, missingParts } from '../src/lib/shared/finding-aid.js';
import { buildPlan, DEFAULT_CHOICES, guessColumns, languageCode, matchKind, matchRights, newFieldLabel, toSent, type Column } from '../src/lib/shared/import.ts';
import { linkChoice } from '../src/lib/shared/links.ts';
import { rightsPage, rightsUse } from '../src/lib/shared/rights.ts';
import { inGroups, STANDARD_FIELDS, STANDARD_GROUPS, standardField } from '../src/lib/shared/standard-fields.ts';
import { STARTING_KEYS, STARTING_POINTS } from '../src/lib/shared/starting-points.ts';
import { isRights, LICENSES, RIGHTS, rightsUri } from '../src/lib/shared/vocab.ts';

const PRIVATE = ['condition', 'location', 'insurance_value', 'lent_by', 'price', 'provenance', 'giver_conditions', 'release_form', 'acquired_date', 'accession_method', 'original_location', 'narrator_background'];

test('standard fields: each is complete, and what could cause harm starts private', () => {
	assert.equal(new Set(STANDARD_FIELDS.map((field) => field.key)).size, STANDARD_FIELDS.length);
	assert.equal(new Set(STANDARD_FIELDS.map((field) => field.label)).size, STANDARD_FIELDS.length);
	for (const field of STANDARD_FIELDS) {
		assert.ok(field.help.length > 10 && field.help.length <= 200, field.key);
		assert.ok(field.label.length <= 60, field.key);
		assert.ok((STANDARD_GROUPS as readonly string[]).includes(field.group), field.key);
		assert.doesNotMatch(`${field.label} ${field.help}`, /metadata|schema|taxonomy|controlled vocabulary/i);
		assert.equal(FIELD_TERMS[field.key] ?? null, field.dc, `${field.key} has one Dublin Core name`);
	}
	for (const key of PRIVATE) assert.equal(standardField(key)?.shown, false, key);
});

test('standard fields: a starting point switches on ten at most, each known by its standard name', () => {
	for (const key of STARTING_KEYS) {
		const { fields } = STARTING_POINTS[key];
		assert.ok(fields.length >= 4 && fields.length <= 10, `${key} has ${fields.length}`);
		for (const field of fields) if (field.standard) assert.equal(field.shown, standardField(field.standard)!.shown, `${key} ${field.key}`);
	}
	const grouped = inGroups([{ standard: 'price' }, { standard: '' }, { standard: 'medium' }]);
	assert.deepEqual(grouped.map((group) => group.label), ['The thing itself', 'Artwork', 'Your own fields']);
});

const column = (headings: string[], own: Parameters<typeof guessColumns>[1] = [], samples: string[] = []) =>
	guessColumns({ headings, rows: [{ n: 2, cells: headings.map((_, i) => samples[i] ?? 'x') }], notes: [] }, own);
const goes = (columns: Column[]) => Object.fromEntries(columns.map((one) => [one.heading, one.standard && one.target === 'new' ? `+${one.standard}` : one.target]));

test('import: the two sheets shown on the website go where it says they go', () => {
	assert.deepEqual(goes(column(['OBJECTID', 'TITLE', 'EARLYDATE', 'CREATOR', 'IMAGEFILE'], [], ['1994.12.3', 'Painting the wall', '1973', 'John H. White', '004\\1994123.JPG'])), { OBJECTID: 'local_id', TITLE: 'title', EARLYDATE: 'date_text', CREATOR: 'creator', IMAGEFILE: 'file' });
	assert.deepEqual(goes(column(['Number', 'What is it?', 'Title', 'When', 'Who took it', 'File'], [], ['31', 'slide', 'Talent show in the lot', 'summer 1973', 'John H. White', 'talent 31.jpg'])), {
		Number: 'local_id', 'What is it?': 'kind', Title: 'title', When: 'date_text', 'Who took it': 'creator', File: 'file'
	});
	assert.deepEqual(goes(column(['Where was it taken?', 'What we know about it'])), { 'Where was it taken?': 'place', 'What we know about it': 'description' });
	const files = ['balloon seller 47th st_front.jpg', 'balloon seller 47th st_back.jpg', 'lake meadows band.jpg'].map((path) => ({ path }));
	const groups = groupPictures(files);
	assert.deepEqual(groups, [[0, 1], [2]]);
	const sheet = picturesSheet(files, groups, files.map(() => NO_WORDS), {} as Parameters<typeof picturesSheet>[3]);
	assert.deepEqual(sheet.rows.map((row) => row.cells[sheet.headings.indexOf('Title')]), ['Balloon seller 47th st', 'Lake meadows band']);
});

test('import: an Artwork Archive sheet keeps its titles, and its descriptions stay descriptions', () => {
	const columns = column(['Piece Name', 'Inventory Number', 'Medium', 'Height', 'Description', 'Tags', 'Collections', 'Price', 'Provenance Info', 'Signed', 'Edition: Number', 'Edition: Total Pieces', 'Piece Image Filename or URL']);
	assert.deepEqual(goes(columns), {
		'Piece Name': 'title', 'Inventory Number': 'local_id', Medium: '+medium', Height: 'new', Description: 'description', Tags: 'subjects', Collections: 'series', Price: '+price',
		'Provenance Info': '+provenance', Signed: '+signature', 'Edition: Number': '+edition', 'Edition: Total Pieces': '+edition', 'Piece Image Filename or URL': 'file'
	});
	assert.ok(columns.every((one) => !one.newShown), 'nothing is shown to visitors unless someone ticks it');
	assert.ok(columns.filter((one) => one.standard).every((one) => one.useStandard), 'the standard field is offered, ticked');
	assert.equal(goes(column(['Description', 'Artist'])).Description, 'description', 'even with no title at all');
	const sheet = { headings: ['Piece Name', 'Edition: Number', 'Edition: Total Pieces'], rows: [{ n: 2, cells: ['Gravity', '3', '12'] }], notes: [] };
	const plan = buildPlan(sheet, guessColumns(sheet, []), DEFAULT_CHOICES, []);
	assert.equal(toSent(plan.add, 'a'.repeat(22), { 1: 'f', 2: 'f' }, sheet.headings)[0].fields.f, 'Edition: Number: 3; Edition: Total Pieces: 12');
});

test('import: PastPerfect codes, both Omekas, ArchivesSpace and CONTENTdm', () => {
	assert.deepEqual(goes(column(['OBJECTID', 'OBJNAME', 'TITLE', 'DESCRIP', 'PROVENANCE', 'CREDIT', 'RECFROM', 'HOMELOC', 'INSVALUE', 'DIMNOTES', 'INTVLENGTH', 'IMAGEFILE'])), {
		OBJECTID: 'local_id', OBJNAME: 'kind', TITLE: 'title', DESCRIP: 'description', PROVENANCE: '+provenance', CREDIT: '+credit_line', RECFROM: '+lent_by', HOMELOC: '+location',
		INSVALUE: '+insurance_value', DIMNOTES: '+dimensions', INTVLENGTH: '+running_time', IMAGEFILE: 'file'
	});
	assert.deepEqual(goes(column(['Dublin Core:Title', 'Dublin Core:Creator', 'Dublin Core:Contributor', 'Dublin Core:Format', 'Dublin Core:Relation'])), {
		'Dublin Core:Title': 'title', 'Dublin Core:Creator': 'creator', 'Dublin Core:Contributor': '+contributors', 'Dublin Core:Format': 'new', 'Dublin Core:Relation': '+related_items'
	});
	assert.deepEqual(goes(column(['dcterms:title', 'dcterms:created', 'dcterms:spatial', 'dcterms:isPartOf', 'dcterms:provenance', 'dcterms:bibliographicCitation', 'dcterms:rightsHolder'])), {
		'dcterms:title': 'title', 'dcterms:created': 'date_text', 'dcterms:spatial': 'place', 'dcterms:isPartOf': 'series', 'dcterms:provenance': '+provenance',
		'dcterms:bibliographicCitation': '+cite_as', 'dcterms:rightsHolder': 'rights_holder'
	});
	assert.deepEqual(goes(column(['Title (either or Date is *REQUIRED*)', 'Component Unique Identifier', 'Date(1) expression', 'Description Level *REQUIRED*', 'Top Container [indicator]'])), {
		'Title (either or Date is *REQUIRED*)': 'title', 'Component Unique Identifier': 'local_id', 'Date(1) expression': 'date_text', 'Description Level *REQUIRED*': 'skip', 'Top Container [indicator]': '+location'
	});
	assert.deepEqual(goes(column(['accession_title', 'accession_id_1', 'accession_content_description', 'accession_provenance'])), {
		accession_title: 'title', accession_id_1: 'local_id', accession_content_description: 'description', accession_provenance: '+provenance'
	});
	assert.deepEqual(goes(column(['Title', 'County', 'State', 'Record ID', 'Cite as'], [], ['A', 'Fulton', 'Georgia', 'geo-44', 'Courtesy'])), {
		Title: 'title', County: 'place', State: 'place', 'Record ID': 'local_id', 'Cite as': '+cite_as'
	});
	const kept = goes(column(['Title', 'Object ID', 'State', 'Record ID'], [], ['A', '1', 'active', '9']));
	assert.deepEqual([kept.State, kept['Record ID']], ['skip', 'skip'], 'bookkeeping is still left out');
});

test('import: a standard field that is on gets its columns, under whatever name', () => {
	const own = [{ id: 'f1', label: 'Made from', shown: 1, standard: 'medium' }, { id: 'f2', label: 'Theirs', shown: 1, standard: 'holder_number' }];
	assert.deepEqual(goes(column(['Title', 'Technique', 'Call number'], own)), { Title: 'title', Technique: 'field:f1', 'Call number': 'field:f2' });
	assert.equal(goes(column(['Title', 'Object ID', 'Call number']))['Call number'], '+holder_number', 'a second number is not lost');
	const [first] = column(['Provenance', 'Title']);
	assert.equal(newFieldLabel(first), 'Who had it before');
	assert.equal(newFieldLabel({ ...first, useStandard: false }), 'Provenance');
});

test('rights: twelve statements, seven licenses, one address for each', () => {
	assert.equal(RIGHTS.length, 12);
	assert.equal(LICENSES.length, 7);
	for (const [code] of [...RIGHTS, ...LICENSES]) {
		assert.ok(isRights(code));
		assert.equal(rightsUri(code), rightsAddress(code), code);
		assert.match(rightsUri(code), /^http:\/\/(rightsstatements\.org\/vocab|creativecommons\.org\/(licenses|publicdomain))\/[A-Za-z-]+\/\d\.0\/$/);
		assert.match(rightsPage(code), /^https:/);
		if (code !== 'CNE') assert.notEqual(rightsUse(code), rightsUse('CNE'), code);
	}
	assert.equal(rightsUri('CC-BY-NC-SA'), 'http://creativecommons.org/licenses/by-nc-sa/4.0/');
	for (const [words, code] of [['CC BY-NC 4.0', 'CC-BY-NC'], ['https://creativecommons.org/licenses/by-sa/4.0/', 'CC-BY-SA'], ['CC0', 'CC0'], ['Creative Commons BY', 'CC-BY'], ['In Copyright - EU Orphan Work', 'InC-OW-EU']]) {
		assert.equal(matchRights(words), code, words);
	}
	assert.equal(matchRights('https://creativecommons.org/publicdomain/mark/1.0/'), null, 'a mark is not a license');
});

test('kinds: what has three dimensions is sent out as a physical object', () => {
	for (const kind of ['object', 'sculpture', 'textile']) assert.equal(dcmiType(kind, ['image/jpeg']), 'PhysicalObject', kind);
	for (const [words, kind] of [['Bronze sculpture', 'sculpture'], ['Statue', 'sculpture'], ['Quilt', 'textile'], ['Furniture', 'object'], ['Painting', 'artwork']]) assert.equal(matchKind(words).kind, kind, words);
	assert.deepEqual([languageCode('Yoruba'), languageCode('en'), languageCode('Geechee')], ['yo', 'en', 'Geechee']);
});

const row = { id: 'i1', accession: 'HS-0001', title: 'Loom', summary: '', description: '', creator: '', publisher: '', date_text: '', kind: 'object', language: '', place: '', source: '', rights: 'CC-BY', local_id: '', series: '', updated_at: 0, status: 'published', slug: 'hs', collection_title: 'HS', rights_holder: '', rights_note: '', embed_sites: '[]' };

test('feeds: standard fields go out under their own words, and nothing is said about a language nobody wrote', () => {
	const own = [
		{ key: 'made_from', standard: 'medium', label: 'Made from', value: 'Oak' },
		{ key: 'covers', standard: 'years_covered', label: 'Years', value: '1940-1965' },
		{ key: 'x', standard: 'credit_line', label: 'Credit line', value: 'Gift' },
		{ key: 'medium_2', standard: '', label: 'Weather', value: 'Rain' }
	];
	const links = [{ link: 'l', label: 'Part of', dc: 'dcterms:isPartOf', id: 'i2', accession: 'HS-0002', title: 'SENTINEL', status: 'published' }];
	const simple = dublinCore(row as CatalogRow as never, ['Looms'], [], own, 'oai_dc', 'https://a.example', 'A', { links, terms: ['http://id.loc.gov/authorities/subjects/sh85078312'] });
	for (const part of ['<dc:format>Oak</dc:format>', '<dc:coverage>1940-1965</dc:coverage>', '<dc:description>Credit line: Gift</dc:description>', '<dc:description>Weather: Rain</dc:description>', '<dc:relation>https://a.example/i/HS-0002</dc:relation>', '<dc:type>PhysicalObject</dc:type>', 'http://creativecommons.org/licenses/by/4.0/']) assert.ok(simple.includes(part), `${part} in ${simple}`);
	assert.doesNotMatch(simple, /dc:language|dcterms:/);
	const fine = dublinCore(row as CatalogRow as never, ['Looms'], [], own, 'oai_qdc', 'https://a.example', 'A', { links, terms: ['http://id.loc.gov/authorities/subjects/sh85078312'] });
	for (const part of ['<dcterms:medium>Oak</dcterms:medium>', '<dcterms:temporal>1940-1965</dcterms:temporal>', '<dcterms:isPartOf>https://a.example/i/HS-0002</dcterms:isPartOf>', '<dc:subject>http://id.loc.gov/authorities/subjects/sh85078312</dc:subject>', '<dcterms:license>']) assert.ok(fine.includes(part), `${part} in ${fine}`);
});

test('Dublin Core spreadsheet: headings Omeka S knows, repeated values, and no formulas', () => {
	const made = toDublinCore(
		{ accession: 'HS-0001', title: '=Loom', summary: 'A loom.', description: 'A loom.', local_id: '1994.1', rights: 'CC-BY', series: 'Box 1' },
		{ url: 'https://a.example/i/HS-0001', collection: 'HS', subjects: ['Looms', 'Mills | Georgia'], facts: [{ label: 'Signed', value: 'Lower left', standard: 'signature' }], links: [{ dc: 'dcterms:hasPart', url: 'https://a.example/i/HS-0002' }] }
	);
	assert.equal(made['dcterms:subject'], 'Looms | Mills / Georgia');
	assert.equal(made['dcterms:identifier'], 'https://a.example/i/HS-0001 | HS-0001 | 1994.1');
	assert.equal(made['dcterms:description'], 'Signed: Lower left', 'the summary is not said twice');
	assert.equal(made['dcterms:license'], 'http://creativecommons.org/licenses/by/4.0/');
	assert.equal(made['dcterms:language'], undefined);
	assert.ok(Object.keys(made).every((key) => DC_COLUMNS.includes(key)));
	assert.ok(Object.values(FIELD_TERMS).every((term) => DC_COLUMNS.includes(term)));
	const csv = dublinCoreCsv([made, toDublinCore({ accession: 'HS-0002', title: 'B' })]);
	assert.match(csv, /^dcterms:identifier,dcterms:title,/);
	assert.ok(csv.includes(`"'=Loom"`));
	assert.equal(csv.trim().split('\r\n').length, 3);
	assert.equal(dublinCoreCsv([]), 'dcterms:title\r\n');
});

const full = Object.fromEntries(GUIDE_PARTS.map((part) => [part.key, `Words for <${part.key}> & more`]));
const ead = (over: Partial<Parameters<typeof buildEad>[0]> = {}) =>
	buildEad({
		guide: { ...full, dates: '1893-1947', extent: '48 photographs', languages: 'English, with some Yoruba', creator_kind: 'family' },
		collection: { title: 'Moss family papers', prefix: 'HS' },
		archive: 'Harbor Street Archive',
		url: 'https://a.example/c/hs/guide',
		made: '2026-12-22',
		series: [{ name: 'Letters & cards', description: 'One.\n\nTwo.', dates: '1893', extent: '2 letters', items: [{ number: '1994.1', title: 'A <letter>\u0000', date: 'about 1893', extent: '3 pages', dimensions: '9 x 7 in.', medium: 'Ink', language: 'en', description: 'To Ada.', use: 'In copyright', subjects: ['Mills'], url: 'https://a.example/i/HS-0001?a=1&b=2' }] }],
		items: [{ number: 'HS-0002', title: 'A chair', date: '' }],
		...over
	});
const BARE = { guide: {}, collection: { title: 'New', prefix: 'NEW' }, series: [], items: [] };

test('guide file: well formed, and what ArchivesSpace insists on is always there', () => {
	for (const [name, xml] of [['full', ead()], ['bare', ead(BARE)]] as const) {
		const checked = spawnSync('xmllint', ['--noout', '-'], { input: xml, encoding: 'utf8' });
		// Continuous integration may not have xmllint. The tags are balanced by hand as well.
		if (!checked.error) assert.equal(checked.status, 0, `${name}: ${checked.stderr}`);
		const open: string[] = [];
		for (const [, close, tag, , self] of xml.replace(/<\?[^>]*\?>/, '').matchAll(/<(\/?)([a-z0-9]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>/g)) {
			if (close) assert.equal(open.pop(), tag, name);
			else if (!self) open.push(tag);
		}
		assert.deepEqual(open, [], name);
		assert.match(xml, /<archdesc level="collection">/);
		assert.match(xml, /<physdesc><extent>\d+ /, `${name} has an amount that starts with a number`);
		assert.match(xml, /<langmaterial>.*<language langcode="[a-z]{3}">/);
		assert.match(xml, /<unitid>[^<]+<\/unitid>/);
	}
	const xml = ead();
	assert.match(xml, /<unitdate type="inclusive" normal="1893\/1947">1893-1947<\/unitdate>/);
	assert.match(xml, /<language langcode="eng">English<\/language>, with some <language langcode="yor">Yoruba<\/language>/);
	assert.match(xml, /<c01 level="series">[\s\S]*<c02 level="item">[\s\S]*<\/c02>\n<\/c01>\n<c01 level="item">/);
	assert.match(xml, /xlink:href="https:\/\/a\.example\/i\/HS-0001\?a=1&amp;b=2"/);
	assert.match(xml, /<famname>/);
	const bare = ead(BARE);
	assert.match(bare, /<unitdate>undated<\/unitdate>/);
	assert.match(bare, /<extent>0 items described online<\/extent>/);
	assert.match(bare, /<language langcode="und">/);
	assert.doesNotMatch(bare, /<descrules>|<dsc/);
	assert.equal(escapeXml('a\ud800b\u0007"'), 'ab&quot;');
});

test('guide: ten parts are required, and Storywell already knows three of them', () => {
	assert.equal(GUIDE_PARTS.filter((part) => part.required).length, 10);
	const defaults = guideDefaults({ title: 'HS', prefix: 'HS' }, 'A');
	assert.deepEqual(missingParts(null, defaults).map((part) => part.key), ['dates', 'extent', 'creator', 'scope', 'access', 'languages', 'description_rights']);
	assert.deepEqual(missingParts(full, defaults), []);
});

test('terms: only the words typed are sent, and only the Library’s own addresses are kept', async () => {
	let asked = '';
	const answer = (body: unknown, status = 200) => (async (url: string) => ((asked = String(url)), new Response(JSON.stringify(body), { status }))) as unknown as typeof fetch;
	const hits = [
		{ aLabel: 'Bearden, Romare, 1911-1988', uri: 'http://id.loc.gov/authorities/names/n50006433', more: { variantLabels: ['Bearden, Romy'] } },
		{ aLabel: 'Trap', uri: 'https://evil.example/authorities/names/n1' }
	];
	assert.deepEqual(await lookUpTerm('names', 'Bearden & co', answer({ hits })), [{ label: 'Bearden, Romare, 1911-1988', uri: 'http://id.loc.gov/authorities/names/n50006433', also: 'Bearden, Romy' }]);
	assert.equal(asked, 'https://id.loc.gov/authorities/names/suggest2?q=Bearden+%26+co&count=10&searchtype=keyword');
	assert.equal(await lookUpTerm('subjects', 'x', answer({}, 503)), null);
	assert.equal(await lookUpTerm('subjects', 'x', (async () => { throw new Error('down'); }) as unknown as typeof fetch), null);
	assert.ok(!isTermUri('http://id.loc.gov/authorities/names/n50006433"><script>'));
});

const migration = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8');

test('migration 8: old fields are recognized, English stays where it was, and links tell both reviewers', () => {
	const db = new DatabaseSync(':memory:');
	const files = readdirSync(new URL('../migrations/', import.meta.url)).filter((name) => name.endsWith('.sql')).sort();
	for (const name of files.filter((one) => one < '0007')) db.exec(migration(name));
	db.exec(`
		INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('c', 'c', 'C', 'C', 0);
		INSERT INTO field (id, collection_id, key, label, sort) VALUES ('a', 'c', 'medium', 'Medium', 1), ('b', 'c', 'original_kept', 'Kept', 2), ('d', 'c', 'who_has_it', 'Who', 3), ('e', 'c', 'shelf', 'Shelf', 4);
		INSERT INTO item (id, collection_id, accession, title, status, created_at, updated_at) VALUES ('i1', 'c', 'C-1', 'One', 'review', 0, 0), ('i2', 'c', 'C-2', 'Two', 'review', 0, 0), ('i3', 'c', 'C-3', 'Three', 'published', 0, 0);
	`);
	db.exec(migration('0008_catalog.sql'));
	assert.deepEqual(db.prepare('SELECT id, standard FROM field ORDER BY id').all().map((one) => ({ ...one })), [
		{ id: 'a', standard: 'medium' }, { id: 'b', standard: 'original_location' }, { id: 'd', standard: '' }, { id: 'e', standard: '' }
	]);
	assert.equal((db.prepare('SELECT usual_language FROM collection').get() as { usual_language: string }).usual_language, 'en');
	db.exec("INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('n', 'n', 'N', 'N', 0)");
	assert.equal((db.prepare("SELECT usual_language FROM collection WHERE id = 'n'").get() as { usual_language: string }).usual_language, '');
	const revisions = () => db.prepare('SELECT revision FROM item ORDER BY id').all().map((one) => (one as { revision: number }).revision);
	const before = revisions();
	db.exec("INSERT INTO item_link (id, item_id, other_id, kind, created_at) VALUES ('l', 'i1', 'i2', 'part', 0), ('m', 'i1', 'i3', 'with', 0)");
	assert.deepEqual(revisions(), [before[0] + 2, before[1] + 1, before[2]]);
	assert.throws(() => db.exec("INSERT INTO item_link (id, item_id, other_id, kind, created_at) VALUES ('s', 'i1', 'i1', 'with', 0)"), /CHECK/);
	db.exec("DELETE FROM item WHERE id = 'i2'");
	assert.equal(db.prepare('SELECT COUNT(*) AS n FROM item_link').get()!.n, 1);
	db.exec("INSERT INTO finding_aid (id, collection_id, status, created_at, updated_at) VALUES ('g', 'c', 'review', 0, 0); INSERT INTO series_note (collection_id, slug, name, updated_at) VALUES ('c', 'box-1', 'Box 1', 0)");
	assert.equal(db.prepare('SELECT revision FROM finding_aid').get()!.revision, 1, 'a changed series is a changed guide');
	assert.equal(linkChoice('part', true).label, 'Has part');
});
