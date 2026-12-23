import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync, crc32 } from 'node:zlib';
import { cleanCell, guessSeparator, parseCells, readCsv, toSheet } from '../src/lib/shared/csv.ts';
import { buildPlan, DEFAULT_CHOICES, guessColumns, inBatches, matchKind, matchRights, rowId, toSent, type Column } from '../src/lib/shared/import.ts';
import { inOrder, isStray, matchFiles } from '../src/lib/shared/match-files.ts';
import { readXlsx } from '../src/lib/shared/xlsx.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const targets = (columns: Column[]) => Object.fromEntries(columns.map((column) => [column.heading, column.target]));

test('csv: quotes, doubled quotes, separators and line breaks inside a cell', () => {
	const { records } = parseCells('a,b,c\r\n"one, two","she said ""yes""","line 1\nline 2"\r\n1,,3', ',');
	assert.deepEqual(records, [['a', 'b', 'c'], ['one, two', 'she said "yes"', 'line 1\nline 2'], ['1', '', '3']]);
});

test('csv: the last cell and the last row are never lost', () => {
	assert.deepEqual(parseCells('a,b,', ',').records, [['a', 'b', '']]);
	assert.deepEqual(parseCells('a,b\nc,"d"', ',').records, [['a', 'b'], ['c', 'd']]);
	assert.deepEqual(parseCells('a\n\nb\n', ',').records, [['a'], [''], ['b']]);
});

test('csv: quotation marks that are part of the words stay', () => {
	assert.deepEqual(parseCells('12" ruler,"Big House" quilt,5\' 2"', ',').records, [['12" ruler', '"Big House" quilt', '5\' 2"']]);
	assert.equal(parseCells('a,"b\nc,d', ',').unclosed, true);
});

test('csv: finds commas, semicolons, tabs and bars', () => {
	assert.equal(guessSeparator('a,b,c\n1,2,3'), ',');
	assert.equal(guessSeparator('Title;Date;Place\n"Smith, John";1893;"Atlanta, Georgia"\n"Doe, Ann";1894;"Macon, Georgia"'), ';');
	assert.equal(guessSeparator('a\tb, c\td\n1\t2, 3\t4'), '\t');
	assert.equal(guessSeparator('a|b\n1|2'), '|');
	assert.equal(guessSeparator('Title\nOne\nTwo'), ',');
});

test('csv: reads UTF-8 with a mark, Windows letters and Excel’s Unicode text', () => {
	const marked = readCsv(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes('Title,Date\nCafé,1893')]));
	assert.deepEqual([marked.headings[0], marked.rows[0].cells[0], marked.letters], ['Title', 'Café', 'utf-8']);
	const windows = readCsv(new Uint8Array([...bytes('Title,Date\nCaf'), 0xe9, 0x20, 0x93, 0x78, 0x94, ...bytes(',1893')]));
	assert.deepEqual([windows.rows[0].cells[0], windows.letters], ['Café “x”', 'windows-1252']);
	const utf16 = readCsv(new Uint8Array([0xff, 0xfe, ...Buffer.from('Title\tDate\nCafé\t1893', 'utf16le')]));
	assert.deepEqual([utf16.rows[0].cells, utf16.separator], [['Café', '1893'], '\t']);
	const mac = readCsv(new Uint8Array([...bytes('Title,Date\nCaf'), 0x8e, ...bytes(',1893')]), 'macintosh');
	assert.equal(mac.rows[0].cells[0], 'Café');
});

test('csv: a title above the headings, blank rows, repeated and missing headings', () => {
	const sheet = readCsv(bytes('Inventory 2019,,,\n\nTitle,Subject,Subject,\nQuilt,Textiles,Family,kept\n,,,\nChair,,,\n'));
	assert.deepEqual(sheet.headings, ['Title', 'Subject', 'Subject (2)', 'Column D']);
	assert.deepEqual(sheet.rows.map((row) => row.n), [4, 6]);
	assert.ok(sheet.notes.some((note) => note.includes('look like a title')), sheet.notes.join(' '));
	assert.ok(sheet.notes.some((note) => note.includes('blank row')));
	assert.deepEqual(toSheet([]).rows, []);
	assert.deepEqual(readCsv(bytes('sep=;\nTitle;Date\nQuilt;1893')).rows[0], { n: 3, cells: ['Quilt', '1893'] });
	assert.deepEqual(readCsv(bytes('')).headings, []);
});

test('csv: cells lose their export guard and stray characters, and keep everything else', () => {
	assert.equal(cleanCell(" '=SUM(A1) "), '=SUM(A1)');
	assert.equal(cleanCell("'Tis the season"), "'Tis the season");
	assert.equal(cleanCell('a\u00a0b\u0000\r\nc'), 'a b\nc');
});

test('columns: a PastPerfect export', () => {
	const sheet = readCsv(
		bytes(
			[
				'Object ID,Object Name,Title,Description,Date,Year Range from,Year Range to,Creator,Collection,Home Location,Subjects,People,Image File,Credit line,Source,Updated by,Notes',
				'1994.12.3,Quilt,Star quilt,A quilt,c. 1890,1885,1895,Harriet Moss,Moss family,Shelf 4,Quilts; Textiles,Ada Moss,1994123.jpg,Gift of the family,Ada Moss,js,Call first'
			].join('\n')
		)
	);
	assert.deepEqual(targets(guessColumns(sheet, [])), {
		'Object ID': 'local_id',
		'Object Name': 'kind',
		Title: 'title',
		Description: 'description',
		Date: 'date_text',
		'Year Range from': 'new',
		'Year Range to': 'new',
		Creator: 'creator',
		Collection: 'series',
		'Home Location': 'new',
		Subjects: 'subjects',
		People: 'new',
		'Image File': 'file',
		'Credit line': 'new',
		Source: 'source',
		'Updated by': 'skip',
		Notes: 'new'
	});
	const columns = guessColumns(sheet, []);
	assert.ok(columns.every((column) => column.newShown === false), 'new fields start private');
	assert.match(columns.find((column) => column.heading === 'Home Location')!.why, /stay with the stewards/);
});

test('columns: other headings people use, and fields the collection already has', () => {
	const one = (heading: string, own: { id: string; label: string; shown: number }[] = []) => {
		const column = guessColumns({ headings: [heading, 'Title'], rows: [{ n: 2, cells: ['x', 'y'] }], notes: [] }, own)[0];
		return column.target;
	};
	for (const [heading, target] of [
		['Accession No.', 'local_id'], ['ACCESSION #', 'local_id'], ['Catalog_Number', 'local_id'], ['Photographer', 'creator'], ['Artist/Maker', 'creator'],
		['Keywords', 'subjects'], ['Rights Statement', 'rights'], ['Filename', 'file'], ['dc:creator', 'creator'], ['Date Created', 'date_text'], ['Year From', 'date_text'],
		['Location', 'new'], ['Value', 'new'], ['Medium', 'new'], ['Dimensions', 'new'], ['Storywell number', 'accession'], ['GUID', 'skip']
	]) assert.equal(one(heading), target, heading);
	assert.equal(one('Medium', [{ id: 'f1', label: 'medium', shown: 1 }]), 'field:f1');
	const empty = guessColumns({ headings: ['Title', 'Artist'], rows: [{ n: 2, cells: ['x', ''] }], notes: [] }, []);
	assert.equal(empty[1].target, 'skip');
	const weak = guessColumns({ headings: ['ID', 'Object ID', 'Name'], rows: [{ n: 2, cells: ['1', '1994.1', 'Chair'] }], notes: [] }, []);
	assert.deepEqual(weak.map((column) => column.target), ['new', 'local_id', 'title']);
});

test('columns: what a thing was recorded on is not the name of a file', () => {
	const archive = toSheet([['Object ID', 'Title', 'Media', 'Cassette Tape'], ['1', 'Mina talks', 'Cassette Tape', 'Tape 4, side A'], ['2', 'Ada talks', 'Cassette Tape', 'Yes']]);
	const columns = guessColumns(archive, []);
	assert.notEqual(targets(columns).Media, 'file');
	assert.notEqual(targets(columns)['Cassette Tape'], 'file');
	assert.deepEqual(buildPlan(archive, columns, DEFAULT_CHOICES, []).add.map((row) => row.files), [[], []]);
	for (const words of ['8mm', '16 mm film', 'Yes', 'Color slide']) assert.notEqual(targets(guessColumns(toSheet([['Title', 'Media'], ['A talk', words]]), [])).Media, 'file', words);
	for (const names of [['mina.mp3', 'ada.mp3'], ['IMG_0412', 'IMG_0413'], ['house.jpg (https://example.org/a1)', 'porch.jpg (https://example.org/a2)'], ['https://example.org/view?id=mina', 'https://example.org/view?id=ada']])
		assert.equal(targets(guessColumns(toSheet([['Title', 'Media'], ...names.map((name) => ['A talk', name])]), [])).Media, 'file', names[0]);
	assert.equal(targets(guessColumns(toSheet([['Title', 'File name'], ['A talk', 'mina talks']]), []))['File name'], 'file', 'a plain heading is believed');
});

test('plan: a caption that is only the number again is left out, row by row', () => {
	const sheet = toSheet([['Object ID', 'Title', 'Caption'], ['2003.2.3', 'Cup', '2003.2.3'], ['2003.2.4', 'Quilt', 'A quilt by Ada'], ['2003.2.5', 'Bowl', ' 2003-2-5. '], ['2003.2.6', 'Hat', '2003.2.6, front'], ['\u4e00', 'Fan', '\u4e8c']]);
	const columns = guessColumns(sheet, []);
	assert.equal(targets(columns).Caption, 'summary');
	assert.deepEqual(buildPlan(sheet, columns, DEFAULT_CHOICES, []).add.map((row) => row.values.summary), [undefined, 'A quilt by Ada', undefined, '2003.2.6, front', '\u4e8c']);
});

test('rights and kinds: only exact statements are taken as one', () => {
	assert.equal(matchRights('In Copyright'), 'InC');
	assert.equal(matchRights('http://rightsstatements.org/vocab/NoC-US/1.0/'), 'NoC-US');
	assert.equal(matchRights('In Copyright - Non-Commercial Use Permitted'), 'InC-NC');
	assert.equal(matchRights('Public domain'), null);
	assert.deepEqual(matchKind('Photographs'), { kind: 'photograph', exact: true });
	assert.deepEqual(matchKind('Photographic print'), { kind: 'photograph', exact: false });
	assert.deepEqual(matchKind('Widget'), { kind: null, exact: false });
});

function planFor(text: string, choices = {}, known: Parameters<typeof buildPlan>[3] = []) {
	const sheet = readCsv(bytes(text));
	const columns = guessColumns(sheet, []);
	return { plan: buildPlan(sheet, columns, { ...DEFAULT_CHOICES, ...choices }, known), columns };
}

test('plan: words that have no home are kept, and said', () => {
	const long = 'x'.repeat(400);
	const { plan } = planFor(`Object ID,Title,Type,Date,Rights,Artist,Subjects\n1,Star chair,Chair,the old days,Ask the family,${long},"Quilts; Moss, Ada"\n2,,,1893,In Copyright,,`);
	const [first, second] = plan.add;
	assert.deepEqual([first.values.kind, first.subjects], ['object', ['Quilts', 'Moss, Ada', 'Chair']]);
	assert.deepEqual(plan.badDates, [{ text: 'the old days', rows: 1 }]);
	assert.equal(first.values.date_text, 'the old days');
	assert.deepEqual([first.values.rights, first.values.rights_note], [undefined, 'Ask the family']);
	assert.ok(first.values.creator!.length <= 300 && first.values.description!.includes(long));
	assert.equal(plan.long.length, 1);
	assert.deepEqual([second.values.title, second.values.rights, plan.noTitle], ['Untitled, 2', 'InC', [3]]);
	assert.deepEqual(planFor('Object ID,Title\n7,\n8,Chair', { noTitle: 'leave-out' }).plan.leftOut, [{ n: 2, name: '7', why: 'It has no title.' }]);
});

test('plan: repeated numbers, and items already in the collection', () => {
	const sheet = 'Object ID,Title,File\n1994.1,Chair,a.jpg\n1994.1,Chair,b.jpg\n1994.2,Table,\n1994.3,Lamp,';
	assert.equal(planFor(sheet).plan.add.length, 4);
	const first = planFor(sheet, { repeated: 'first' }).plan;
	assert.deepEqual([first.add.length, first.add[0].files, first.leftOut[0].n], [3, ['a.jpg', 'b.jpg'], 3]);
	const known = [
		{ id: 'i2', accession: 'HS-0002', local_id: '1994.2', title: 'Table', status: 'draft' },
		{ id: 'i3', accession: 'HS-0003', local_id: '1994.3', title: 'Lamp', status: 'withdrawn' }
	];
	const skip = planFor(sheet, {}, known).plan;
	assert.deepEqual([skip.add.length, skip.fill.length, skip.leftOut.length], [2, 0, 2]);
	const fill = planFor(sheet, { existing: 'fill' }, known).plan;
	assert.deepEqual([fill.add.length, fill.fill.map((row) => row.existing!.id), fill.leftOut.length], [2, ['i2'], 1]);
});

test('plan: ids are the same every time, and batches stay small', () => {
	const id = '0123456789abcdefghjkmn';
	assert.equal(rowId(id, 2344), rowId(id, 2344));
	assert.match(rowId(id, 9999), /^[0-9a-hjkmnp-tv-z]{22}$/);
	assert.equal(new Set(Array.from({ length: 5000 }, (_, n) => rowId(id, n))).size, 5000);
	const { plan } = planFor(`Title,Medium,Support\n${Array.from({ length: 250 }, (_, n) => `Item ${n},Oil,Canvas`).join('\n')}`);
	const sent = toSent(plan.add, id, { 1: 'f1', 2: 'f1' });
	assert.equal(sent[0].fields.f1, 'Oil; Canvas');
	assert.deepEqual(inBatches(sent).map((batch) => batch.length), [100, 100, 50]);
	assert.deepEqual(inBatches([]), []);
});

test('files: numbers with views, letters and counts after them', () => {
	const items = [
		{ id: 'a', accession: 'HS-0101', local_id: '1994.12.3', names: [] },
		{ id: 'b', accession: 'HS-0102', local_id: '1994.12.31', names: [] },
		{ id: 'c', accession: 'HS-0103', local_id: '', names: ['moss family.tif'] },
		{ id: 'd', accession: 'HS-0104', local_id: '12', names: [] }
	];
	const state = (name: string) => {
		const [match] = matchFiles([name], items);
		return `${match.state} ${match.itemId ?? ''}`.trim();
	};
	for (const name of ['1994.12.3.jpg', '1994.12.3_front.tif', '1994.12.3-002.tif', '1994_12_3_a.JPG', '1994.12.3a.jpg', 'Scans/1994.12.3 (2).png']) assert.equal(state(name), 'matched a', name);
	assert.equal(state('1994.12.31.jpg'), 'matched b');
	assert.equal(state('Moss Family.jpg'), 'matched c', 'the sheet said .tif');
	assert.equal(state('HS-0104_back.jpg'), 'matched d');
	assert.equal(state('12_back.jpg'), 'matched d');
	assert.equal(state('12 Main Street.jpg'), 'doubtful d');
	assert.equal(state('1994.12.3.4.jpg'), 'doubtful a');
	assert.equal(state('1994.012.0003.jpg'), 'doubtful a');
	assert.equal(state('APEX_1994.12.3.jpg'), 'doubtful a');
	assert.equal(state('1994.12.jpg'), 'unmatched');
	assert.equal(state('IMG_2231.jpg'), 'unmatched');
	const ordered = inOrder(matchFiles(['1994.12.3_back.jpg', '1994.12.3_10.jpg', '1994.12.3_2.jpg', '1994.12.3.jpg', '1994.12.3_front.jpg'], items));
	assert.deepEqual(ordered.map((file) => file.name.slice(9)), ['.jpg', '_front.jpg', '_2.jpg', '_10.jpg', '_back.jpg']);
	assert.deepEqual(['.DS_Store', 'a/Thumbs.db', '1994.jpg'].map(isStray), [true, true, false]);
});

/** A very small zip writer, so the test needs no spreadsheet program. */
function zip(parts: Record<string, string>): Uint8Array {
	const local: Buffer[] = [];
	const central: Buffer[] = [];
	let offset = 0;
	for (const [name, text] of Object.entries(parts)) {
		const data = deflateRawSync(Buffer.from(text));
		const head = Buffer.alloc(30);
		head.writeUInt32LE(0x04034b50, 0);
		head.writeUInt16LE(8, 8);
		head.writeUInt32LE(crc32(text), 14);
		head.writeUInt32LE(data.length, 18);
		head.writeUInt32LE(Buffer.byteLength(text), 22);
		head.writeUInt16LE(name.length, 26);
		const entry = Buffer.alloc(46);
		entry.writeUInt32LE(0x02014b50, 0);
		entry.writeUInt16LE(8, 10);
		entry.writeUInt32LE(data.length, 20);
		entry.writeUInt32LE(Buffer.byteLength(text), 24);
		entry.writeUInt16LE(name.length, 28);
		entry.writeUInt32LE(offset, 42);
		local.push(head, Buffer.from(name), data);
		central.push(entry, Buffer.from(name));
		offset += 30 + name.length + data.length;
	}
	const directory = Buffer.concat(central);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(Object.keys(parts).length, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);
	return new Uint8Array(Buffer.concat([...local, directory, end]));
}

test('xlsx: words, numbers, dates and gaps', async () => {
	const book = zip({
		'xl/workbook.xml': '<workbook><sheets><sheet name="Catalogue" sheetId="1" r:id="rId3"/><sheet name="Other" sheetId="2" r:id="rId4"/></sheets></workbook>',
		'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId3" Target="worksheets/sheet7.xml"/></Relationships>',
		'xl/sharedStrings.xml': '<sst><si><t>Title</t></si><si><r><t>Moss &amp; </t></r><r><t xml:space="preserve">sons</t></r></si></sst>',
		'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="mmmm\\ yyyy"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/></cellXfs></styleSheet>',
		'xl/worksheets/sheet7.xml':
			'<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Date</t></is></c><c r="D1" t="inlineStr"><is><t>Height</t></is></c></row>' +
			'<row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" s="1"><v>34407</v></c><c r="C3" s="0"/><c r="D3"><v>0.30000000000000004</v></c></row>' +
			'<row r="4"><c r="A4" t="str"><f>A3</f><v>Again</v></c><c r="B4" s="2"><v>34407</v></c></row></sheetData></worksheet>'
	});
	const { tabs } = await readXlsx(book);
	assert.deepEqual(tabs.map((tab) => tab.name), ['Catalogue']);
	const sheet = toSheet(tabs[0].records);
	assert.deepEqual(sheet.headings, ['Title', 'Date', 'Height']);
	assert.deepEqual(sheet.rows, [
		{ n: 3, cells: ['Moss & sons', '1994-03-14', '0.3'] },
		{ n: 4, cells: ['Again', '1994-03', ''] }
	]);
	await assert.rejects(readXlsx(bytes('not a workbook at all, just words')), /does not look like an Excel/);
});
