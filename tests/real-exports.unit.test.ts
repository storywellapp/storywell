// Pieces of real exports, from the programs and museums themselves. Where the
// license did not allow a piece to be kept here, a look-alike has the same
// structure and invented words. See tests/fixtures/import/real/SOURCES.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gatherPictures, type Piece } from '../src/lib/shared/bring/gather.ts';
import { readList } from '../src/lib/shared/bring/read-list.ts';
import { buildPlan, DEFAULT_CHOICES, FIELD_LIMIT, guessColumns, keepTogether, MOST_FIELDS, newFieldLabel, TOGETHER, toSent } from '../src/lib/shared/import.ts';
import { findLocation, LOCATION, readerFor, whatItSays } from '../src/lib/shared/photo.ts';

const real = (name: string) => new Uint8Array(readFileSync(new URL(`fixtures/import/real/${name}`, import.meta.url)));
const bytes = (text: string) => new TextEncoder().encode(text);

async function bring(name: string, data = real(name)) {
	const list = await readList(name, data);
	const { sheet } = list.tables[0];
	const columns = guessColumns(sheet, []);
	const goes = Object.fromEntries(columns.map((column) => [column.heading, column.useStandard ? `new:${column.standard}` : column.target]));
	return { list, sheet, columns, goes, rows: buildPlan(sheet, columns, DEFAULT_CHOICES, []).add, plan: buildPlan(sheet, columns, DEFAULT_CHOICES, []) };
}
/** The few columns that matter, by where they went. */
const of = (goes: Record<string, string>, ...headings: string[]) => headings.map((heading) => goes[heading]);

test('museum lists: the number on the object wins over the number of the row', async () => {
	assert.deepEqual(of((await bring('moma.csv')).goes, 'Title', 'Artist', 'AccessionNumber', 'ObjectID', 'ImageURL', 'DateAcquired'), ['title', 'creator', 'local_id', 'new', 'file', 'new:acquired_date']);
	assert.deepEqual(of((await bring('met.csv')).goes, 'Object Number', 'Object ID', 'Artist Display Name', 'Object Date', 'Link Resource'), ['local_id', 'new', 'creator', 'date_text', 'source_url']);
	assert.deepEqual(of((await bring('tate.csv')).goes, 'accession_number', 'id', 'dateText', 'title'), ['local_id', 'new', 'date_text', 'title']);
	const nga = await bring('nga.csv');
	assert.deepEqual(of(nga.goes, 'accessionnum', 'objectid', 'displaydate'), ['local_id', 'new', 'date_text']);
	assert.deepEqual(nga.plan.long, [], 'a long provenance comes in whole');
	const saam = await bring('tms.csv', bytes('ObjectID,objectnumber,Title,dated\n25,1983.114.3,Sutton Place,1932\n26,1983.114.4,Pier,1933'));
	assert.deepEqual(of(saam.goes, 'ObjectID', 'objectnumber', 'dated'), ['new', 'local_id', 'date_text']);
	const vam = await bring('va.csv', bytes('"accessionNumber","objectType","_primaryTitle","_primaryPlace","_primaryMaker__name","_primaryDate"\n"W.2-1995","Chair","","London","Ada Moss","1890"'));
	assert.deepEqual(Object.values(vam.goes), ['local_id', 'kind', 'skip', 'place', 'creator', 'date_text']);
	assert.equal(vam.rows[0].values.title, 'Chair, W.2-1995');
});

test('JSON: one record on each line, records far inside, and words with their own labels', async () => {
	const nmah = await bring('smithsonian.jsonl');
	assert.equal(nmah.rows.length, 3);
	assert.equal(nmah.rows[0].values.title, 'Model 1960');
	assert.equal(nmah.sheet.headings.includes('Object Name'), true);
	const cut = new TextDecoder().decode(real('smithsonian.jsonl')).slice(0, -500);
	const short = await bring('nmah.txt', bytes(cut));
	assert.deepEqual([short.rows.length, short.list.notes.length], [2, 1]);
	await assert.rejects(readList('cut.json', bytes('{"data":[{"title":"Quilt"},{"tit')), /cut short/);
	const cma = await bring('cleveland.json');
	assert.deepEqual([cma.rows.length, ...of(cma.goes, 'Accession_number', 'Creators', 'Creation_date')], [2, 'local_id', 'creator', 'date_text']);
	const internetArchive = await bring('search.json', bytes('{"responseHeader":{"status":0,"params":{"fl":"title"}},"response":{"numFound":9,"docs":[{"identifier":"a1","title":"Duck","subject":["Film","School"]},{"identifier":"a2","title":"Cover"}]}}'));
	assert.deepEqual(internetArchive.rows.map((row) => [row.values.local_id, row.values.title, row.subjects.length]), [['a1', 'Duck', 2], ['a2', 'Cover', 0]]);
	const one = await bring('film_meta.xml', bytes('<?xml version="1.0"?><metadata><identifier>film1</identifier><title>Duck</title><date>1951</date></metadata>'));
	assert.deepEqual([one.rows[0].values.title, one.rows[0].values.date_text], ['Duck', '1951']);
	const dpla = await bring('dpla.json', bytes('{"count":1,"docs":[{"@id":"http://dp.la/api/items/1","id":"1","isShownAt":"https://example.org/1","sourceResource":{"@id":"x","title":["Kittens"],"date":[{"displayDate":"19th century"}],"creator":["Moss"]}},{"id":"2","sourceResource":{"title":["Cats"]}}]}'));
	assert.deepEqual([dpla.rows[0].values.title, dpla.rows[0].values.date_text, dpla.rows[0].values.creator, dpla.rows[0].values.local_id], ['Kittens', '19th century', 'Moss', '1']);
});

test('FileMaker: names of fields first, then rows of values', async () => {
	const { list, sheet } = await bring('filemaker.xml');
	assert.equal(list.format, 'filemaker');
	assert.deepEqual([sheet.headings, sheet.rows[0].cells], [['Vorname', 'Nachname', 'Abteilung'], ['Johann', 'Schmidt', 'Konstruktion']]);
});

test('CONTENTdm and Omeka: files, addresses and what each program adds for itself', async () => {
	const dizzy = await bring('contentdm.txt');
	assert.deepEqual(of(dizzy.goes, 'Reference URL', 'CONTENTdm file name', 'CONTENTdm number', 'Format', 'Date created'), ['source_url', 'file', 'skip', 'skip', 'skip']);
	assert.equal(dizzy.rows[0].values.kind, 'photograph');
	const omeka = await bring('omeka-classic-export.csv');
	assert.deepEqual(of(omeka.goes, 'Dublin Core:Title', 'Dublin Core:Identifier', 'Item URI', 'Item Type Metadata:Original Format', 'featured'), ['title', 'local_id', 'source_url', 'new:medium', 'skip']);
	const xml = '<itemContainer xmlns="http://omeka.org/schemas/omeka-xml/v5"><item itemId="7"><elementSetContainer><elementSet><elementContainer><element><name>Title</name><elementTextContainer><elementText><text>Bridge</text></elementText></elementTextContainer></element><element><name>Identifier</name><elementTextContainer><elementText><text>#3308</text></elementText></elementTextContainer></element><element><name>Format</name><elementTextContainer><elementText><text>4" X 6" Color Print</text></elementText></elementTextContainer></element></elementContainer></elementSet></elementSetContainer></item><item itemId="8"><elementSetContainer><elementSet><elementContainer><element><name>Title</name><elementTextContainer><elementText><text>Farm</text></elementText></elementTextContainer></element></elementContainer></elementSet></elementSetContainer></item></itemContainer>';
	const mixed = await bring('browse.xml', bytes(xml));
	assert.deepEqual(mixed.rows.map((row) => row.values.local_id), ['#3308', '8'], 'an item without its own number keeps the one Omeka gave');
	assert.equal(mixed.goes.Format, 'new', 'a size is not a kind of thing');
	await assert.rejects(readList('page.html', bytes('<!DOCTYPE html><html><body class="omeka"><a href="/items/show/3">One</a></body></html>')), /output=omeka-xml/);
	await assert.rejects(readList('page.html', bytes('<!DOCTYPE html><html><body><p>Hello</p></body></html>')), /no table/);
});

test('ArchivesSpace: its sheets for digital objects, accessions and many things at once', async () => {
	const digital = await bring('archivesspace-digital-objects.csv');
	assert.deepEqual(of(digital.goes, 'digital_object_id', 'digital_object_title', 'file_version_file_uri_1'), ['local_id', 'title', 'file']);
	const bulk = await bring('archivesspace-bulk-import.csv');
	assert.deepEqual([bulk.rows.length, bulk.rows[0].values.title, bulk.rows[0].values.series], [1, 'A subseries', 'The first series'], 'the rows of codes and names are not things');
	const accession = await bring('accessions.csv', bytes('accession_title,accession_id_1,accession_id_2,accession_accession_date\nMoss papers,2012,015,2012-04-01\nPark papers,2012,016,2012-05-01'));
	assert.deepEqual(accession.rows.map((row) => row.values.local_id), ['2012-015', '2012-016']);
});

test('AtoM: what a thing is inside of becomes its series', async () => {
	const { rows, list, sheet } = await bring('atom.csv', bytes('legacyId,parentId,identifier,title,levelOfDescription,scopeAndContent,subjectAccessPoints,eventActors,eventDates,culture\n1,,F1,Moss family,Fonds,About them,,,,en\n2,1,S1,Letters,Series,,,,,en\n3,2,L1,Letter home,Item,From the front,War|Mail,NULL|Ada Moss,1943,en'));
	assert.deepEqual(rows.map((row) => row.values), [{ kind: 'object', local_id: 'L1', title: 'Letter home', description: 'From the front', creator: 'Ada Moss', date_text: '1943', series: 'Moss family / Letters' }]);
	assert.deepEqual(rows[0].subjects, ['War', 'Mail']);
	assert.equal(sheet.headings.includes('culture'), false);
	assert.match(list.tables[0].sheet.notes.join(' '), /2 series and collections became the Series/);
});

test('DSpace: a column for each language is one column', async () => {
	const { rows, goes } = await bring('dspace.csv', bytes('id,collection,dc.title[en_US],dc.title[],dc.contributor.author[],dc.date.issued[],dc.identifier.uri\n1,1813/47,Soil,,"Brace, A.||Moss, B.",2017,http://hdl.handle.net/1\n2,1813/47,,Seeds,,2018,http://hdl.handle.net/2'));
	assert.deepEqual(rows.map((row) => row.values.title), ['Soil', 'Seeds']);
	assert.equal(rows[0].values.creator, 'Brace, A.; Moss, B.');
	assert.deepEqual([goes['dc.identifier.uri'], goes['dc.date.issued']], ['source_url', 'date_text']);
});

test('PastPerfect: a donor’s town is private, noughts are nothing, and object names are not titles', async () => {
	const accession = await bring('accession.xml', bytes('<?xml version="1.0"?><VFPData><export><accessno>1997.1</accessno><addname>Ada Moss</addname><address1>4 Elm</address1><city>Walnut Creek</city><state>CA</state><zip>94596</zip><descrip>Four books</descrip><circum>0.0000000000</circum></export><export><accessno>1997.2</accessno><addname>Bo Park</addname><city>Cheney</city><state>WA</state><descrip>A quilt</descrip><circum>0.0000000000</circum></export></VFPData>'));
	assert.deepEqual(of(accession.goes, 'city', 'state', 'accessno', 'circum'), ['new', 'new', 'local_id', undefined]);
	assert.equal(accession.columns.every((column) => column.target !== 'new' || !column.newShown), true);
	const objects = await bring('objects.csv', bytes('ACCESSNO,CAPTION,OBJECTID,OBJNAME,TITLE,ORIGIN\n5,8921,8921,Broom,,California\n5,8869,8869,Arrow,,California'));
	assert.deepEqual([objects.goes.CAPTION, objects.goes.OBJECTID, objects.rows[0].values.title], ['skip', 'local_id', 'Broom, 8921']);
	assert.equal(guessColumns({ headings: ['Title', 'City', 'State'], rows: [{ n: 2, cells: ['x', 'Atlanta', 'Georgia'] }], notes: [] }, [])[1].target, 'place', 'without an address beside it, a city is a place');
});

test('MARC: packed records, records about names, and several addresses in one', async () => {
	const field = (tag: string, words: string) => ({ tag, words: `${words}\x1e` });
	const pack = (fields: { tag: string; words: string }[], kind = 'a') => {
		let at = 0;
		const list = fields.map(({ tag, words }) => { const size = bytes(words).length; const entry = `${tag}${String(size).padStart(4, '0')}${String(at).padStart(5, '0')}`; at += size; return entry; }).join('') + '\x1e';
		const base = 24 + list.length;
		return `${String(base + at + 1).padStart(5, '0')}n${kind}m a22${String(base).padStart(5, '0')} a 4500${list}${fields.map((one) => one.words).join('')}\x1d`;
	};
	const { list, rows } = await bring('koha.mrc', bytes(pack([field('001', '440'), field('245', '10\x1faCafé pictures /\x1fcAda Moss.'), field('650', ' 0\x1faCommunism |z Georgia.'), field('856', '40\x1fuhttps://example.org/1'), field('856', '40\x1fuhttps://example.org/2')]) + pack([field('100', '1 \x1faMoss, Ada')], 'z')));
	assert.deepEqual([list.format, rows.length, rows[0].values.title, rows[0].subjects], ['marc', 1, 'Café pictures', ['Communism--Georgia']]);
	assert.deepEqual([rows[0].values.source_url, rows[0].values.description], ['https://example.org/1', 'Web address: https://example.org/2']);
	assert.match(list.notes.join(' '), /about a name or a subject/);
	await assert.rejects(readList('names.mrc', bytes(pack([field('100', '1 \x1faMoss, Ada')], 'z'))), /list of names or subjects/);
});

const block = (mark: number, data: Uint8Array) => Uint8Array.from([0xff, mark, (data.length + 2) >> 8, (data.length + 2) & 255, ...data]);
const jpeg = (...parts: Uint8Array[]) => new Blob([Uint8Array.from([0xff, 0xd8]), ...parts.map((part) => part as Uint8Array<ArrayBuffer>), Uint8Array.from([0xff, 0xda, 0, 2, 0xff, 0xd9])]);
const xmp = (inside: string) => block(0xe1, bytes(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description ${inside}</rdf:Description></rdf:RDF></x:xmpmeta>`));
const iptc = (...parts: [number, string][]) => {
	const data = Uint8Array.from(parts.flatMap(([kind, words]) => [0x1c, 2, kind, 0, bytes(words).length, ...bytes(words)]));
	return block(0xed, Uint8Array.from([...bytes('Photoshop 3.0\0'), ...bytes('8BIM'), 4, 4, 0, 0, 0, 0, 0, data.length, ...data]));
};

test('a street or an address typed into a photograph counts, and empty boxes, cities and countries do not', async () => {
	const look = async (blob: Blob) => findLocation(readerFor(blob), blob.size);
	for (const [name, blob] of Object.entries({
		'a street in the older way': jpeg(iptc([5, 'Porch'], [92, '14 Elm Street'])),
		'a street beside other facts': jpeg(xmp('Iptc4xmpCore:Location="14 Elm Street">')),
		'a street as a part of its own': jpeg(xmp('><Iptc4xmpCore:Location>14 Elm Street</Iptc4xmpCore:Location>')),
		'a place inside a list': jpeg(xmp('><Iptc4xmpExt:LocationCreated><rdf:Bag><rdf:li rdf:parseType="Resource"><Iptc4xmpExt:Sublocation>Elm Street</Iptc4xmpExt:Sublocation></rdf:li></rdf:Bag></Iptc4xmpExt:LocationCreated>')),
		'a photographer’s own address': jpeg(xmp('><Iptc4xmpCore:CreatorContactInfo Iptc4xmpCore:CiAdrExtadr="14 Elm Street"/>'))
	})) assert.equal(await look(blob), LOCATION.typed, name);
	for (const [name, blob] of Object.entries({
		'a country': jpeg(iptc([101, 'United States'], [95, 'Georgia'])),
		'a city in the older way': jpeg(iptc([90, 'Decatur'])),
		'a city': jpeg(xmp('photoshop:City="Decatur">')),
		'an empty street': jpeg(xmp('Iptc4xmpCore:Location="" photoshop:State="Georgia">')),
		'an empty part before a full one': jpeg(xmp('><Iptc4xmpCore:Location></Iptc4xmpCore:Location><photoshop:State>Georgia</photoshop:State>')),
		'a closed part': jpeg(xmp('><Iptc4xmpCore:Location/><photoshop:State>Georgia</photoshop:State>')),
		'a caption that names a city': jpeg(iptc([120, 'A porch in Decatur']))
	})) assert.equal(await look(blob), LOCATION.none, name);
	assert.equal(await look(jpeg(iptc([92, '14 Elm Street']), xmp('exif:GPSLatitude="33,45N">'))), LOCATION.found, 'coordinates matter more');
	assert.equal(whatItSays('image/jpeg', LOCATION.typed), 'Somebody typed a place into this picture, such as a street or an address.');
});

test('more columns than a collection can have fields: the emptiest go together, privately, each under its heading', () => {
	const headings = ['Title', ...Array.from({ length: 90 }, (_, n) => `Box ${n}`)];
	const sheet = { headings, rows: [1, 2, 3].map((n) => ({ n, cells: headings.map((heading, index) => (index === 0 ? `Cup ${n}` : index < 6 || n === 1 ? `${heading} words` : '')) })), notes: [] };
	const columns = keepTogether(guessColumns(sheet, []), []);
	const labels = new Set(columns.filter((column) => column.target === 'new').map(newFieldLabel));
	assert.ok(labels.size <= MOST_FIELDS && labels.has(TOGETHER) && labels.has('Box 0'));
	assert.equal(columns.some((column) => column.newLabel === TOGETHER && column.newShown), false);
	assert.equal(columns.some((column) => column.target === 'skip'), false, 'nothing is lost');
	const ids = Object.fromEntries(columns.flatMap((column, index) => (column.target === 'new' ? [[index, newFieldLabel(column)]] : [])));
	const [first] = toSent(buildPlan(sheet, columns, DEFAULT_CHOICES, []).add, 'a'.repeat(22), ids, headings);
	assert.match(first.fields[TOGETHER], /Box 88: Box 88 words; Box 89: Box 89 words/);
	// The next list finds that field already there, and a full collection takes no more.
	const own = [{ id: 'f1', label: TOGETHER, shown: 0 }, ...Array.from({ length: 30 }, (_, n) => ({ id: `g${n}`, label: `Old ${n}`, shown: 0 }))];
	const next = keepTogether(guessColumns(sheet, own as never), own as never);
	assert.equal(next.filter((column) => column.target === 'field:f1').length, 90 - 9);
	assert.deepEqual(keepTogether(guessColumns({ ...sheet, headings: headings.slice(0, 10) }, []), []).some((column) => column.newLabel === TOGETHER), false, 'a short list is left as it is');
	const long = { headings, rows: [{ n: 1, cells: headings.map(() => 'x'.repeat(300)) }], notes: [] };
	const cut = buildPlan(long, keepTogether(guessColumns(long, []), []), DEFAULT_CHOICES, []).long;
	assert.ok(cut.some((cell) => cell.heading === TOGETHER && cell.length > FIELD_LIMIT && !cell.moved), 'what will be cut short is said first');
});

/** A ZIP with its files packed as they are, which is enough to look inside one. */
function zipOf(files: [string, Uint8Array][]): Uint8Array {
	const parts: number[] = [], list: number[] = [];
	const n = (value: number, size: number) => Array.from({ length: size }, (_, at) => Math.floor(value / 256 ** at) & 255);
	for (const [name, data] of files) {
		const words = [...bytes(name)];
		const about = [...n(20, 2), ...n(0x800, 2), ...n(0, 2), ...n(0, 4), ...n(0, 4), ...n(data.length, 4), ...n(data.length, 4), ...n(words.length, 2), ...n(0, 2)];
		list.push(...n(0x02014b50, 4), ...n(20, 2), ...about, ...n(0, 2), ...n(0, 2), ...n(0, 2), ...n(0, 4), ...n(parts.length, 4), ...words);
		parts.push(...n(0x04034b50, 4), ...about, ...words, ...data);
	}
	return Uint8Array.from([...parts, ...list, ...n(0x06054b50, 4), ...n(0, 4), ...n(files.length, 2), ...n(files.length, 2), ...n(list.length, 4), ...n(parts.length, 4), ...n(0, 2)]);
}

test('a ZIP inside a ZIP is opened too, and system files are left out', async () => {
	const inner = zipOf([['Porch/one.jpg', bytes('one')], ['Porch/two.jpg', bytes('two')]]);
	const outer = new File([zipOf([['Box/Photo.JPG', bytes('A')], ['Box/photo.jpg', bytes('b')], ['Box/more.zip', inner], ['__MACOSX/Box/._Photo.JPG', bytes('x')], ['Box/Thumbs.db', bytes('x')]]) as Uint8Array<ArrayBuffer>], 'scans.zip');
	const piece: Piece = { path: 'scans.zip', name: 'scans.zip', size: outer.size, open: async () => outer };
	const { pictures } = await gatherPictures([piece]);
	assert.deepEqual(pictures.map((one) => one.path), ['Box/Photo.JPG', 'Box/photo.jpg', 'Box/more/Porch/one.jpg', 'Box/more/Porch/two.jpg']);
	assert.equal(await (await pictures[3].open()).text(), 'two');
	assert.equal(await (await pictures[0].open()).text(), 'A', 'names that differ only in their capitals stay apart');
});
