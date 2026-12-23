// Reading what other programs export. The files in tests/fixtures/import are
// invented and shaped like the real ones; make.mjs there writes them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { gather, gatherPictures, pieceOf } from '../src/lib/shared/bring/gather.ts';
import { fromXmp, plainDate, readPhotoWords, readSidecar } from '../src/lib/shared/bring/photo-words.ts';
import { groupPictures, picturesSheet, sidecarOf } from '../src/lib/shared/bring/pictures.ts';
import { PROGRAM_GROUPS, PROGRAMS } from '../src/lib/shared/bring/programs.ts';
import { readList, readPasted } from '../src/lib/shared/bring/read-list.ts';
import { sampleCsv, SAMPLES, sampleXlsx } from '../src/lib/shared/bring/samples.ts';
import { cleanPath, listZip, unzipOne } from '../src/lib/shared/bring/unzip.ts';
import { parseXml } from '../src/lib/shared/bring/xml.ts';
import { readCsv } from '../src/lib/shared/csv.ts';
import { asLastTime, buildPlan, choicesFrom, DEFAULT_CHOICES, guessColumns } from '../src/lib/shared/import.ts';
import { matchFiles } from '../src/lib/shared/match-files.ts';
import { readerFor } from '../src/lib/shared/photo.ts';

const file = (name: string) => new Uint8Array(readFileSync(new URL(`fixtures/import/${name}`, import.meta.url)));
const bytes = (text: string) => new TextEncoder().encode(text);
const fileOf = (name: string, data: Uint8Array | string) => new File([data as BlobPart], name);

/** The first table, its columns as they would be guessed, and every row as it would be brought in. */
async function bring(name: string, options = {}) {
	const list = await readList(name, file(name), options);
	const { sheet } = list.tables[0];
	const columns = guessColumns(sheet, []);
	const plan = buildPlan(sheet, columns, { ...DEFAULT_CHOICES }, []);
	const goes = Object.fromEntries(columns.map((column) => [column.heading, column.useStandard ? `new:${column.standard}` : column.target]));
	return { list, sheet, columns, goes, plan, rows: plan.add };
}

test('PastPerfect 5: the web page it calls Excel/HTML, with whole descriptions and picture names', async () => {
	const { list, goes, rows } = await bring('pastperfect-5.htm');
	assert.deepEqual([list.format, list.letters, rows.length], ['html', 'windows-1252', 3]);
	assert.deepEqual(rows[0].values.creator, 'Müller Studio');
	assert.ok(rows[0].values.description!.length > 500, 'nothing is cut at 254 letters');
	assert.deepEqual(rows[0].files, ['200322.jpg']);
	assert.deepEqual(rows[0].subjects, ['Mills', 'Workers']);
	assert.equal(rows[2].values.local_id, '1994.10.10');
	assert.equal(rows[1].values.title, 'Cup, 2003.2.3', 'no title is made from the object name');
	assert.deepEqual([goes.HOMELOC, goes.RECFROM, goes.CATBY], ['new:location', 'new:lent_by', 'skip']);
});

test('PastPerfect 5: further pictures end in -2 and -3, and numbers lose their dots', () => {
	const item = (id: string, local_id: string, names: string[] = []) => ({ id, accession: `HM-${id}`, local_id, names });
	const items = [item('1', '2003.2.2', ['200322.jpg']), item('2', '2003.2.3')];
	const matches = matchFiles(['001/200322.jpg', '001/200322-2.jpg', '001/200323.jpg', '001/200323-2.jpg', '001/other-2.jpg'], items);
	assert.deepEqual(matches.map((match) => [match.state, match.itemId]), [['matched', '1'], ['matched', '1'], ['doubtful', '2'], ['doubtful', '2'], ['unmatched', null]]);
});

test('PastPerfect 5: the database table with its long texts, and what is said when they are missing', async () => {
	const partner = [{ name: 'PASTPERFECT-5.FPT', bytes: async () => file('pastperfect-5.fpt') }];
	const { list, rows } = await bring('pastperfect-5.dbf', { beside: partner });
	assert.equal(rows.length, 3);
	assert.ok(rows[0].values.description!.length > 500);
	assert.equal(rows[0].values.creator, 'Müller Studio');
	assert.match(list.notes.join(' '), /One record that somebody had deleted/);
	const alone = await readList('pastperfect-5.dbf', file('pastperfect-5.dbf'));
	assert.match(alone.notes.join(' '), /DESCRIP are missing.*pastperfect-5\.dbt or pastperfect-5\.fpt/);
});

test('PastPerfect 5: plain XML gives the same three things', async () => {
	const { list, rows } = await bring('pastperfect-5.xml');
	assert.equal(list.format, 'xml');
	assert.deepEqual(rows.map((row) => row.values.local_id), ['2003.2.2', '2003.2.3', '1994.10.10']);
	assert.deepEqual(rows[0].subjects, ['Mills', 'Workers']);
});

test('CatalogIt, Artwork Archive, Airtable and CONTENTdm: numbers, pictures and private details', async () => {
	const catalogit = await bring('catalogit.csv');
	assert.deepEqual([catalogit.rows[0].values.local_id, catalogit.rows[0].values.title, catalogit.rows[0].values.date_text], ['2016.4.1', 'Lunch pail', '1930s']);
	assert.deepEqual(catalogit.rows[0].files, ['2016.4.1-1.jpg', '2016.4.1-2.jpg']);
	assert.deepEqual([catalogit.goes['Acquired from'], catalogit.goes.Location], ['new:lent_by', 'new:location']);

	const artwork = await bring('artwork-archive.csv');
	assert.deepEqual(artwork.rows[0].files, ['Low Tide Morning.jpg'], 'the name at the end of an address, without its code');
	assert.equal(artwork.goes.Price, 'new:price');
	assert.equal(artwork.columns.find((column) => column.heading === 'Price')!.newShown, false, 'a price starts private');

	const airtable = await bring('airtable.csv');
	assert.deepEqual(airtable.rows[0].files, ['porch front.jpg', 'porch back.jpg']);
	assert.deepEqual(airtable.rows[0].subjects, ['Houses', 'Porches']);

	const contentdm = await bring('contentdm.txt');
	assert.deepEqual([contentdm.rows[0].values.title, contentdm.rows[0].values.rights, contentdm.rows[0].files[0]], ['Ferry landing in winter', 'NoC-US', '7.jp2']);
});

test('subjects: a comma typed inside one stays, and a comma with no space after it parts them', async () => {
	const plan = (cells: string[]) => {
		const sheet = readCsv(bytes(`Title,Tags\n${cells.map((cell, i) => `Thing ${i},"${cell}"`).join('\n')}`));
		return buildPlan(sheet, guessColumns(sheet, []), DEFAULT_CHOICES, []).add.map((row) => row.subjects);
	};
	assert.deepEqual(plan(['Houses,Porches', 'Church']), [['Houses', 'Porches'], ['Church']]);
	assert.deepEqual(plan(['Moss, Ada', 'a,b']), [['Moss, Ada'], ['a,b']], 'one comma with a space means people typed names');
});

test('Omeka: Classic as CSV, XML and JSON, and S as JSON', async () => {
	const csv = await bring('omeka-classic.csv');
	assert.deepEqual([csv.rows[0].values.title, csv.rows[0].values.local_id, csv.rows[0].files[0]], ['Strike notice', 'om-41', '5d1c.jpg']);
	assert.deepEqual(csv.rows[0].subjects, ['Strikes', 'mill', 'strike']);

	const xml = await bring('omeka-classic.xml');
	assert.equal(xml.list.format, 'omeka');
	assert.deepEqual([xml.rows[0].values.title, xml.rows[0].values.local_id, xml.rows[0].values.description], ['Launching the “Ruth”', 'OM-12', 'The whole street came down.']);
	assert.deepEqual([xml.rows[0].files, xml.rows[1].files], [['9a1b.jpg'], ['9a1c.jpg']]);

	const json = await bring('omeka-classic.json');
	assert.deepEqual([json.rows[0].values.title, json.rows[0].values.description, json.rows[0].subjects[0]], ['Launching the “Ruth”', 'The whole street came down.', 'boats']);

	const s = await bring('omeka-s.json');
	assert.equal(s.list.format, 'omeka-s');
	assert.deepEqual([s.rows[0].values.title, s.rows[0].values.rights, s.rows[0].values.date_text, s.rows[0].subjects.slice(0, 2)], ['Oyster shed', 'InC', '1948', ['Oysters', 'Sheds']]);
	const kept = s.columns.find((column) => /neighbor/.test(column.samples[0] ?? ''))!;
	assert.deepEqual([kept.heading, kept.target, kept.newShown], ['Provenance, not public in Omeka', 'new', false], 'what Omeka kept from the public stays apart');
});

test('eMuseum and other plain JSON: headings people can read', async () => {
	const { rows, goes } = await bring('emuseum.json');
	assert.deepEqual([rows[0].values.title, rows[0].values.local_id, rows[0].values.date_text], ['Harbor at Dusk', '1962.14', '1931']);
	assert.equal(goes['Display date'], 'date_text');
});

test('Dublin Core and OAI-PMH: addresses, more than one number, removed records and pages', async () => {
	const dc = await bring('dublin-core.xml');
	assert.equal(dc.list.format, 'dublin-core');
	assert.deepEqual([dc.rows[0].values.local_id, dc.rows[0].values.source_url, dc.rows[0].values.series, dc.rows[0].values.kind], ['fl-0007', 'https://harbor.example.org/7', 'Ellis photographs', 'photograph']);
	const oai = await bring('oai.xml');
	assert.deepEqual([oai.list.format, oai.rows.length], ['oai', 2]);
	assert.match(oai.list.notes.join(' '), /One|1 record was left out/);
	assert.match(oai.list.notes.join(' '), /only the first part of the list, which has 240 records/);
	await assert.rejects(readList('x.xml', bytes('<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/"><error code="badArgument">No such format</error></OAI-PMH>')), /only a message from the other website: “No such format”/);
});

test('MARCXML: names without their marks, subjects with their parts, and a date from the title', async () => {
	const { list, rows, goes } = await bring('marc.xml');
	assert.equal(list.format, 'marc');
	const [first, second] = rows;
	assert.deepEqual([first.values.title, first.values.creator, first.values.publisher, first.values.date_text, first.values.local_id, first.values.language], ['Sermons for the harbor', 'Moss, Ezra, 1840-1911', 'Calvary Press', '1887', 'BX 14 .C3', 'en']);
	assert.deepEqual(first.subjects.slice(0, 2), ['Sermons, American--19th century', 'Savannah (Ga.)--Church history']);
	assert.deepEqual([second.values.title, second.values.date_text], ['Sunday school records', '1902-1920']);
	assert.equal(goes['Shelf location'], 'new:location');
});

test('EAD 2002 and EAD3: series become series, what they hold becomes items, and restrictions are said', async () => {
	const old = await bring('archivesspace-ead2002.xml');
	assert.deepEqual(old.rows.map((row) => [row.values.title, row.values.series ?? '']), [['Letters to Ruth', 'Correspondence / Letters from Ada'], ['Postcards', 'Correspondence'], ['Family Bible', '']]);
	assert.equal(old.rows[0].values.date_text, '1943-1945', 'the date is not written twice');
	assert.equal(old.goes['Shelf location'], 'new:location');
	assert.equal(old.columns.find((column) => column.heading === 'Shelf location')!.samples[0], 'Box 1, Folder 3');
	assert.match(old.list.notes.join(' '), /1 thing has a restriction on access/);
	assert.match(old.list.notes.join(' '), /1 thing is marked as internal/);
	const three = await bring('archivesspace-ead3.xml');
	assert.deepEqual(three.rows.map((row) => row.values.title), ['Weaving room', 'Loose tally sheet']);
	assert.deepEqual([three.rows[0].values.date_text, three.rows[0].values.creator, three.rows[0].subjects[0]], ['1921-1923', 'Harbor Mill Company', 'Payrolls--Georgia']);
	assert.equal(three.columns.find((column) => column.heading === 'Extent')!.samples[0], '2 volumes');
	await assert.rejects(readList('x.xml', bytes('<ead><archdesc level="collection"><did><unittitle>All</unittitle></did></archdesc></ead>')), /lists nothing inside it/);
});

test('Excel: every sheet that can be seen, with the fullest first to be offered', async () => {
	const list = await readList('workbook-three-sheets.xlsx', file('workbook-three-sheets.xlsx'));
	assert.deepEqual(list.tables.map((table) => [table.name, table.sheet.rows.length]), [['Read me', 1], ['Objects', 3], ['Photographs', 1]]);
	assert.match(list.notes.join(' '), /One hidden sheet was not read/);
	const old = await readList('report.xls', bytes('<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Pieces"><Table><Row><Cell><Data ss:Type="String">Title</Data></Cell><Cell ss:Index="3"><Data ss:Type="String">Date</Data></Cell></Row><Row><Cell><Data ss:Type="String">Buoy</Data></Cell><Cell ss:Index="3"><Data ss:Type="DateTime">2022-02-09T00:00:00.000</Data></Cell></Row></Table></Worksheet></Workbook>'));
	assert.deepEqual(old.tables[0].sheet.rows[0].cells, ['Buoy', '2022-02-09']);
});

test('text: semicolons in Windows letters, Unicode text with and without its mark, and a list with no headings', async () => {
	const german = (await readList('a.csv', file('excel-semicolons-windows.csv'))).tables[0].sheet;
	assert.deepEqual(german.rows[0].cells, ['12', 'Großmutter', 'Grandmother’s “good” café cups', '1912']);
	assert.equal((await readList('a.txt', file('excel-unicode.txt'))).tables[0].sheet.rows[0].cells[1], 'Café Żywiec');
	assert.equal((await readList('a.txt', file('excel-unicode.txt').subarray(2))).tables[0].sheet.rows[0].cells[1], 'Café Żywiec');
	const bare = (await readList('a.csv', bytes('1.1,Anvil\n1.2,Tongs'), { headed: false })).tables[0].sheet;
	assert.deepEqual([bare.headings, bare.rows], [['Column A', 'Column B'], [{ n: 1, cells: ['1.1', 'Anvil'] }, { n: 2, cells: ['1.2', 'Tongs'] }]]);
});

test('Word: a table in a file, lines in a file, and what the clipboard holds', async () => {
	assert.deepEqual((await readList('a.docx', file('word-table.docx'))).tables[0].sheet.rows[1].cells, ['2', 'Photograph', 'Choir on the steps', 'about 1950']);
	const lines = (await readList('a.docx', file('word-lines.docx'))).tables[0].sheet;
	assert.deepEqual([lines.headings, lines.rows.length], [['Title'], 3]);
	const table = readPasted(new TextDecoder().decode(file('word-clipboard.html')), 'Box\tTitle').tables[0].sheet;
	assert.deepEqual(table.rows.map((row) => row.cells), [['Shoebox 1', 'Ada’s letters\nThree pages', '1943'], ['Shoebox 1', 'Ration book', '1944']], 'a cell that spans two rows counts for both');
	assert.deepEqual(readPasted('', 'Title\tDate\nCup\t1887').tables[0].sheet.rows[0].cells, ['Cup', '1887']);
	assert.deepEqual(readPasted('', '1. Baptism register\n2) Silver cup\n• 1902 choir photograph').tables[0].sheet.rows.map((row) => row.cells[0]), ['Baptism register', 'Silver cup', '1902 choir photograph']);
	assert.throws(() => readPasted('', '  '), /Nothing was found in what you pasted/);
});

test('files of the wrong kind: each message says what to press in the program it came from', async () => {
	const old = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]);
	const cases: [string, Uint8Array, RegExp][] = [
		['list.xls', old, /older Excel file.*Excel Workbook \(\.xlsx\)/],
		['list.doc', old, /older Word file.*\.docx/],
		['museum.accdb', bytes('\0\x01\0\0Standard ACE DB\0'), /External Data, then Excel/],
		['museum.fmp12', bytes('x'), /Export Records/],
		['list.pdf', bytes('%PDF-1.7'), /holds pages and not rows/],
		['list.numbers', bytes('PK'), /Export To, then Excel/],
		['list.csv', bytes(''), /empty/],
		['list.csv', bytes('\n\n'), /No rows were found/],
		['list.bin', bytes('abc\0\x01\x02 more \0\0'), /not a kind of list/],
		['list.xml', bytes('<a><b>cut sho'), /damaged or was cut short/],
		['list.json', bytes('[{"title": "x"'), /JSON file is damaged/]
	];
	for (const [name, data, words] of cases) await assert.rejects(readList(name, data), words, name);
});

test('hostile XML: words that grow are never made, and nesting, length and count have an end', async () => {
	const bomb = `<!DOCTYPE r [<!ENTITY a "ha"><!ENTITY b "${'&a;'.repeat(50)}"><!ENTITY c "${'&b;'.repeat(50)}"><!ENTITY f SYSTEM "file:///etc/passwd">]><r><row><title>&c;&f;</title><date>1</date></row><row><title>&amp;amp;</title><date>2</date></row></r>`;
	const { sheet } = (await readList('x.xml', bytes(bomb))).tables[0];
	assert.deepEqual(sheet.rows.map((row) => row.cells[0]), ['&c;&f;', '&amp;']);
	assert.throws(() => parseXml('<a>'.repeat(5000)), /nested too deeply/);
	assert.throws(() => parseXml(`<a ${'x'.repeat(300_000)}`), /longer than it should be/);
	assert.throws(() => parseXml('<a></b>'), /damaged/);
	const at = performance.now();
	for (const text of ['<!--'.repeat(200_000), '<'.repeat(500_000), '<table><tr><td>'.repeat(15), `<x a="${'&#x41'.repeat(40_000)}"/>`, '<script>'.repeat(100_000)]) {
		await readList('x.html', bytes(`<html>${text}`)).catch(() => {});
		await readList('x.xml', bytes(`<x>${text}</x>`)).catch(() => {});
	}
	assert.ok(performance.now() - at < 4000, 'none of them takes long');
});

test('hostile tables: huge spans, far away cells and made-up counts stop with a sentence', async () => {
	const wide = `<table>${'<tr><td rowspan=99999 colspan=99999>x</td></tr>'.repeat(9000)}</table>`;
	await assert.rejects(readList('x.htm', bytes(wide)), /more than can be read at once/);
	const table = file('pastperfect-5.dbf').slice();
	new DataView(table.buffer).setUint32(4, 4_000_000_000, true);
	await assert.rejects(readList('x.dbf', table), /damaged or was cut short/);
	const tiny = file('pastperfect-5.dbf').slice();
	new DataView(tiny.buffer).setUint16(10, 0, true);
	await assert.rejects(readList('x.dbf', tiny), /damaged/);
	const loops = file('pastperfect-5.fpt').slice().fill(0xff, 512);
	assert.equal((await readList('pastperfect-5.dbf', file('pastperfect-5.dbf'), { beside: [{ name: 'pastperfect-5.fpt', bytes: async () => loops }] })).tables[0].sheet.rows.length, 3);
});

/** A ZIP with one file whose sizes can be lied about. */
function oneFile(path: string, body: Uint8Array, said = body.length, flags = 0) {
	const small = deflateRawSync(body);
	const name = Buffer.from(path);
	const head = Buffer.alloc(30);
	head.writeUInt32LE(0x04034b50, 0);
	head.writeUInt16LE(name.length, 26);
	const entry = Buffer.alloc(46);
	entry.writeUInt32LE(0x02014b50, 0);
	entry.writeUInt16LE(flags, 8);
	entry.writeUInt16LE(8, 10);
	entry.writeUInt32LE(small.length, 20);
	entry.writeUInt32LE(said, 24);
	entry.writeUInt16LE(name.length, 28);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(1, 10);
	end.writeUInt32LE(46 + name.length, 12);
	end.writeUInt32LE(30 + name.length + small.length, 16);
	return new Blob([head, name, small, entry, name, end] as BlobPart[]);
}

test('hostile ZIP: paths that climb, sizes that lie, passwords, and too many files', async () => {
	assert.deepEqual(['../../etc/passwd', 'C:\\Users\\x\\a.jpg', '/a//./b.jpg', 'a/../b'].map(cleanPath), ['etc/passwd', 'Users/x/a.jpg', 'a/b.jpg', 'a/b']);
	const liar = oneFile('a.csv', new Uint8Array(5_000_000), 100);
	await assert.rejects(unzipOne(liar, (await listZip(liar))[0], 1e9), /damaged/, 'it stops as soon as it grows past its word');
	const large = oneFile('a.csv', new Uint8Array(1000), 4_000_000_000);
	await assert.rejects(unzipOne(large, (await listZip(large))[0], 200_000_000), /too large to open/);
	const locked = oneFile('a.csv', bytes('x'), 1, 1);
	await assert.rejects(unzipOne(locked, (await listZip(locked))[0], 100), /has a password/);
	await assert.rejects(listZip(new Blob(['PK nothing here'])), /damaged/);
	const many = new Uint8Array(await oneFile('a', bytes('x')).arrayBuffer());
	new DataView(many.buffer).setUint16(many.length - 12, 65_000, true);
	await assert.rejects(listZip(new Blob([many])), /more than 20,000 files/);
});

test('a ZIP with a list and its pictures is sorted by itself, and system files are left out', async () => {
	const found = await gather([pieceOf(fileOf('moss.zip', file('list-and-pictures.zip')), 'moss.zip')]);
	assert.deepEqual([found.lists.map((one) => one.name), found.pictures.map((one) => one.name), found.strays], [['catalog.csv'], ['2016.4.1-1.jpg', '2016.4.1-2.jpg', '2016.4.2.jpg'], 1]);
	const picture = await found.pictures[0].open();
	assert.deepEqual([...new Uint8Array(await picture.slice(0, 2).arrayBuffer())], [0xff, 0xd8]);
	const list = await readList('catalog.csv', new Uint8Array(await (await found.lists[0].open()).arrayBuffer()));
	assert.equal(list.tables[0].sheet.rows.length, 2);
	const wrong = await gather([pieceOf(fileOf('museum.accdb', 'x'), 'museum.accdb')]);
	assert.equal(wrong.lists.length, 1, 'one unknown file is taken as the list, so that its own message is shown');
});

const words = async (name: string) => readPhotoWords(readerFor(new Blob([file(`pictures/${name}`)])), file(`pictures/${name}`).length);

test('pictures: words from XMP, IPTC and EXIF, and never a place', async () => {
	assert.deepEqual(await words('Tidewater/low-tide-morning.jpg'), { title: 'Low Tide, Morning', caption: 'Oil on linen, 36 x 48 in.', creator: 'Ana Reyes', date: 'May 2019', taken: 'June 3, 2023', rights: '© Ana Reyes', keywords: ['tide', 'harbor'] });
	assert.deepEqual(await words('Tidewater/net-mender.jpg'), { title: 'Net Mender', caption: 'Linocut on paper. Edition of 25.', creator: 'Ana Reyes', date: 'November 2020', taken: '', rights: '© Ana Reyes', keywords: ['nets', 'work'] });
	const buoy = await words('Harbor/IMG_2231.jpg');
	assert.deepEqual([buoy.caption, buoy.creator, buoy.taken, buoy.title], ['Buoy for the ferry landing. Welded steel.', 'Ana Reyes', 'February 9, 2022', '']);
	const scan = await words('Harbor/letter-1943-p1.tif');
	assert.deepEqual([scan.caption, scan.taken, scan.date], ['Letter from Ada', '', ''], 'the day of a scan is not the date of a letter');
	for (const name of ['Tidewater/low-tide-morning.jpg', 'Tidewater/net-mender.jpg']) assert.doesNotMatch(JSON.stringify(await words(name)), /SENTINELCITY|33|84,/);
	assert.deepEqual(['18930000', '1893-03', '1893:03:14 10:00', '0000:00:00', 'soon'].map(plainDate), ['1893', 'March 1893', 'March 14, 1893', '', '']);
	assert.equal(readSidecar('a.jpg.json', '{"title":"a.jpg","description":"Porch in spring","geoData":{"latitude":33.7}}').caption, 'Porch in spring');
	assert.deepEqual(fromXmp('<x:xmpmeta xmlns:x="a"><broken'), {});
});

test('pictures: damaged and hostile files give nothing, and quickly', async () => {
	const at = performance.now();
	const good = file('pictures/Tidewater/low-tide-morning.jpg');
	for (let cut = 0; cut < Math.min(good.length, 4000); cut += 37) await readPhotoWords(readerFor(new Blob([good.slice(0, cut)])), cut);
	for (let turn = 0; turn < 150; turn++) {
		const spoiled = good.slice();
		for (let i = 0; i < 20; i++) spoiled[2 + ((turn * 7919 + i * 104729) % 4000)] = (turn * 31 + i * 17) % 256;
		await readPhotoWords(readerFor(new Blob([spoiled])), spoiled.length);
	}
	// A TIFF whose list points back at itself.
	const loop = new Uint8Array([0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x69, 0x87, 4, 0, 1, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0]);
	assert.deepEqual((await readPhotoWords(readerFor(new Blob([loop])), loop.length)).keywords, []);
	assert.ok(performance.now() - at < 5000);
});

test('pictures: fronts, backs and pages go together, and camera numbers do not', () => {
	const names = (paths: string[], way: 'guess' | 'apart' | 'folders' = 'guess') => groupPictures(paths.map((path) => ({ path })), way).map((group) => group.map((index) => paths[index].split('/').pop()));
	assert.deepEqual(names(['a/1994.12.3_back.jpg', 'a/1994.12.3_front.jpg', 'a/1994.12.4.jpg']), [['1994.12.3_front.jpg', '1994.12.3_back.jpg'], ['1994.12.4.jpg']]);
	assert.deepEqual(names(['letter-1943-p2.tif', 'letter-1943-p10.tif', 'letter-1943-p1.tif']), [['letter-1943-p1.tif', 'letter-1943-p2.tif', 'letter-1943-p10.tif']]);
	assert.deepEqual(names(['IMG_0001.jpg', 'IMG_0002.jpg', 'DSC 1.jpg', 'DSC 2.jpg']).length, 4);
	assert.deepEqual(names(['quilt.jpg', 'quilt-2.jpg', 'quilt-3.jpg']), [['quilt.jpg', 'quilt-2.jpg', 'quilt-3.jpg']]);
	assert.equal(names(Array.from({ length: 40 }, (_, i) => `picnic ${i + 1}.jpg`)).length, 40, 'forty of them are forty photographs');
	assert.deepEqual(names(['a/porch.jpg', 'b/porch.jpg']).length, 2, 'the same name in two folders is two things');
	assert.deepEqual(names(['beach.heic', 'beach.mov']).length, 1);
	assert.deepEqual(names(['x/a/1.jpg', 'x/a/2.jpg', 'x/b/1.jpg', 'x/loose.jpg'], 'folders'), [['1.jpg', '2.jpg'], ['1.jpg'], ['loose.jpg']]);
	assert.equal(names(['1994.12.3_front.jpg', '1994.12.3_back.jpg'], 'apart').length, 2);
	assert.equal(sidecarOf('A/Beach.jpg.supplemental-metadata.json', new Map([['a/beach.jpg', 4]])), 4);
	assert.equal(sidecarOf('a/beach.xmp', new Map([['a/beach.*', 2]])), 2);
});

test('pictures: a folder becomes a list, with the folders as series and the files kept apart by folder', async () => {
	const paths = ['Studio/Tidewater/low-tide-morning.jpg', 'Studio/Tidewater/net-mender.jpg', 'Studio/Harbor/IMG_2231.jpg', 'Studio/Harbor/1994.12.3_front.jpg', 'Studio/Harbor/1994.12.3_back.jpg', 'Studio/Harbor/letter-1943-p1.tif', 'Studio/Harbor/letter-1943-p2.tif'];
	const files = paths.map((path) => ({ path }));
	const inside = await Promise.all(paths.map((path) => words(path.replace('Studio/', ''))));
	const make = (cameraDates: boolean) => {
		const sheet = picturesSheet(files, groupPictures(files), inside, { folders: true, cameraDates });
		return buildPlan(sheet, guessColumns(sheet, []), { ...DEFAULT_CHOICES, defaultKind: 'photograph' }, []).add;
	};
	const rows = make(true);
	const byTitle = Object.fromEntries(rows.map((row) => [row.values.title, row]));
	assert.deepEqual(Object.keys(byTitle).sort(), ['Buoy for the ferry landing', 'Letter from Ada', 'Low Tide, Morning', 'Net Mender', 'Untitled, 1994.12.3']);
	assert.deepEqual([byTitle['Low Tide, Morning'].values.series, byTitle['Low Tide, Morning'].values.date_text, byTitle['Low Tide, Morning'].values.rights_note], ['Tidewater', 'May 2019', '© Ana Reyes']);
	assert.deepEqual(byTitle['Untitled, 1994.12.3'].files, ['Studio/Harbor/1994.12.3_front.jpg', 'Studio/Harbor/1994.12.3_back.jpg']);
	assert.equal(byTitle['Buoy for the ferry landing'].values.date_text, 'February 9, 2022');
	assert.equal(make(false).find((row) => row.values.title === 'Buoy for the ferry landing')!.values.date_text, undefined, 'a picture of a thing does not date the thing');
	assert.doesNotMatch(JSON.stringify(rows), /SENTINELCITY/);
	const two = matchFiles(['a/porch.jpg', 'b/porch.jpg'], [{ id: '1', accession: 'x-1', local_id: '', names: ['a/porch.jpg'] }, { id: '2', accession: 'x-2', local_id: '', names: ['b/porch.jpg'] }]);
	assert.deepEqual(two.map((match) => match.itemId), ['1', '2']);
});

test('sample sheets: every column has a place, in both forms, and numbers stay as typed', async () => {
	for (const sample of SAMPLES) {
		assert.equal(sample.rows.length, 3);
		const csv = await readList('s.csv', bytes(sampleCsv(sample)));
		const xlsx = await readList('s.xlsx', new Uint8Array(await sampleXlsx(sample).arrayBuffer()));
		assert.deepEqual(csv.tables[0].sheet.rows, xlsx.tables[0].sheet.rows);
		const columns = guessColumns(csv.tables[0].sheet, []);
		assert.deepEqual(columns.filter((column) => column.target === 'new' && !column.useStandard).map((column) => column.heading), sample.key === 'family' ? ['Who is in it'] : []);
		const plan = buildPlan(csv.tables[0].sheet, columns, DEFAULT_CHOICES, []);
		assert.deepEqual([plan.add.length, plan.kinds, plan.noTitle, plan.rights, plan.badDates], [3, [], [], [], []], sample.key);
	}
	assert.equal(SAMPLES[0].rows[1][0], '1994.12.10');
});

test('the next list from the same program starts with the choices of the last one', () => {
	const sheet = readCsv(bytes('OBJECTID,TITLE,FUND,HOMELOC,NEWCOL\n1,Cup,General,Case 3,x'));
	const first = guessColumns(sheet, []);
	first[2] = { ...first[2], target: 'skip' };
	first[1] = { ...first[1], target: 'summary' };
	const last = { columns: first.filter((column) => column.heading !== 'NEWCOL'), choices: { kinds: { Cup: 'object' }, existing: 'fill' as const, defaultKind: 'nonsense' } };
	const own = [{ id: 'f1', label: 'Where it is kept', shown: 0, standard: 'location' }];
	const { columns, same } = asLastTime(guessColumns(sheet, own), last, own);
	assert.deepEqual([columns.map((column) => column.target), same], [['local_id', 'summary', 'skip', 'field:f1', 'new'], 4]);
	const choices = choicesFrom(last);
	assert.deepEqual([choices.kinds, choices.existing, choices.defaultKind], [{ Cup: 'object' }, 'skip', 'object'], 'what to do with items already here is asked each time');
});

test('programs: every one is offered once, and the guide has the same steps and the same sources', () => {
	const offered = PROGRAM_GROUPS.flatMap((group) => group.keys);
	assert.deepEqual([...offered].sort(), PROGRAMS.map((program) => program.key).sort());
	const guide = readFileSync(new URL('../docs/importing.md', import.meta.url), 'utf8');
	for (const program of PROGRAMS) {
		assert.ok(guide.includes(`### ${program.label}\n`), `${program.label} has a part in docs/importing.md`);
		for (const words of [...program.list, ...program.pictures, ...(program.know ? [program.know] : [])]) assert.ok(guide.includes(words), `docs/importing.md says: ${words}`);
		for (const [, address] of program.sources) assert.ok(guide.includes(address), address);
		assert.doesNotMatch(JSON.stringify(program), /—|!/);
	}
});
