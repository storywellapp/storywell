// Makes the sample exports in this folder. Every name, number and story is
// invented. The shapes are those that each program really writes.
// Run it again after a change: node tests/fixtures/import/make.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import sharp from 'sharp';

const here = new URL('./', import.meta.url).pathname;
const save = (name, data) => {
	mkdirSync(here + name.split('/').slice(0, -1).join('/'), { recursive: true });
	writeFileSync(here + name, data);
};

const table = Array.from({ length: 256 }, (_, n) => {
	for (let bit = 0; bit < 8; bit++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
	return n >>> 0;
});
const crc = (bytes) => (bytes.reduce((sum, byte) => (sum >>> 8) ^ table[(sum ^ byte) & 255], 0xffffffff) ^ 0xffffffff) >>> 0;

export function zip(files) {
	const local = [];
	const list = [];
	let offset = 0;
	for (const [name, body] of Object.entries(files)) {
		const raw = Buffer.from(body);
		const small = deflateRawSync(raw);
		const path = Buffer.from(name);
		const head = Buffer.alloc(30);
		head.writeUInt32LE(0x04034b50, 0);
		head.writeUInt16LE(20, 4);
		head.writeUInt16LE(0x0800, 6);
		head.writeUInt16LE(8, 8);
		head.writeUInt32LE(crc(raw), 14);
		head.writeUInt32LE(small.length, 18);
		head.writeUInt32LE(raw.length, 22);
		head.writeUInt16LE(path.length, 26);
		const entry = Buffer.alloc(46);
		entry.writeUInt32LE(0x02014b50, 0);
		entry.writeUInt16LE(20, 4);
		entry.writeUInt16LE(20, 6);
		head.copy(entry, 8, 6, 30);
		entry.writeUInt32LE(offset, 42);
		local.push(head, path, small);
		list.push(entry, path);
		offset += 30 + path.length + small.length;
	}
	const directory = Buffer.concat(list);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(Object.keys(files).length, 8);
	end.writeUInt16LE(Object.keys(files).length, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...local, directory, end]);
}

// PastPerfect 5, "Excel/HTML": a FoxPro table as a web page, in Windows letters.
const PP = ['OBJECTID', 'OBJNAME', 'TITLE', 'DESCRIP', 'DATE', 'EARLYDATE', 'LATEDATE', 'CREATOR', 'MATERIAL', 'IMAGEFILE', 'STERMS', 'PEOPLE', 'RECFROM', 'HOMELOC', 'CATBY'];
const long = 'A company photograph taken outside the south gate. '.repeat(12).trim();
const ppRows = [
	['2003.2.2', 'Photograph', 'Day shift at the south gate', long, 'c. 1910', '1905', '1915', 'Müller Studio', 'Paper', '001\\200322.jpg', 'Mills\nWorkers', 'Moss, Ada', 'Moss, Ruth', 'Room 2 / Shelf 4', 'VT'],
	['2003.2.3', 'Cup', '', 'Silver cup with two handles.', '1887', '1887', '1887', '', 'Silver plate', '001\\200323.jpg', 'Churches', '', 'Calvary Church', 'Case 3', 'VT'],
	['1994.10.10', 'Ledger', 'Time book of the weaving room', 'Hours worked by each weaver.', '1921-1923', '1921', '1923', 'Harbor Mill Company', 'Paper', '', 'Mills', '', 'Moss, Ruth', 'Room 2 / Shelf 5', 'VT']
];
const html = (words) => words.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('\n', '<BR>') || '&nbsp;';
save(
	'pastperfect-5.htm',
	Buffer.from(
		`<HTML>\r\n<HEAD><TITLE>objects</TITLE><STYLE>TD { font: 9pt Arial }</STYLE></HEAD>\r\n<BODY>\r\n<TABLE BORDER=1>\r\n<TR>${PP.map((name) => `<TH>${name}</TH>`).join('')}</TR>\r\n${ppRows.map((row) => `<TR>${row.map((cell) => `<TD VALIGN=top>${html(cell)}</TD>`).join('')}</TR>`).join('\r\n')}\r\n</TABLE></BODY></HTML>\r\n`,
		'latin1'
	)
);
save('pastperfect-5.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<export>\n${ppRows.map((row) => `\t<objects>\n${row.map((cell, i) => (cell ? `\t\t<${PP[i].toLowerCase()}>${cell.replaceAll('&', '&amp;')}</${PP[i].toLowerCase()}>` : `\t\t<${PP[i].toLowerCase()}/>`)).join('\n')}\n\t</objects>`).join('\n')}\n</export>\n`);

// The same as a FoxPro table with its long texts beside it.
{
	const fields = [['OBJECTID', 'C', 25], ['OBJNAME', 'C', 40], ['TITLE', 'C', 250], ['DESCRIP', 'M', 10], ['EARLYDATE', 'N', 4], ['CATDATE', 'D', 8], ['CREATOR', 'C', 80], ['IMAGEFILE', 'C', 60], ['HOMELOC', 'C', 60], ['FLAG', 'L', 1]];
	const width = 1 + fields.reduce((sum, field) => sum + field[2], 0);
	const start = 32 + fields.length * 32 + 1;
	const memo = [Buffer.alloc(512)];
	memo[0].writeUInt32BE(8, 0);
	memo[0].writeUInt16BE(64, 6);
	let block = 8;
	const remember = (words) => {
		if (!words) return '';
		const text = Buffer.from(words, 'latin1');
		const whole = Buffer.alloc(Math.ceil((text.length + 8) / 64) * 64);
		whole.writeUInt32BE(1, 0);
		whole.writeUInt32BE(text.length, 4);
		text.copy(whole, 8);
		memo.push(whole);
		const at = block;
		block += whole.length / 64;
		return String(at).padStart(10);
	};
	const rows = [
		...ppRows.map((row) => [' ', row[0], row[1], row[2], row[3], row[5], '20040115', row[7], row[9], row[13], 'T']),
		['*', '1999.1.1', 'Hat', 'A record somebody deleted', 'Gone', '1900', '20040115', '', '', '', 'F']
	];
	const head = Buffer.alloc(start);
	head[0] = 0xf5;
	head.set([104, 3, 9], 1);
	head.writeUInt32LE(rows.length, 4);
	head.writeUInt16LE(start, 8);
	head.writeUInt16LE(width, 10);
	head[29] = 0x03;
	fields.forEach(([name, type, length], i) => {
		head.write(name, 32 + i * 32, 'latin1');
		head.write(type, 32 + i * 32 + 11, 'latin1');
		head[32 + i * 32 + 16] = length;
	});
	head[start - 1] = 0x0d;
	const body = rows.map(([gone, ...cells]) => Buffer.concat([Buffer.from(gone), ...cells.map((cell, i) => Buffer.from((fields[i][1] === 'M' ? remember(cell) : cell).padEnd(fields[i][2]).slice(0, fields[i][2]), 'latin1'))]));
	save('pastperfect-5.dbf', Buffer.concat([head, ...body, Buffer.from([0x1a])]));
	memo[0].writeUInt32BE(block, 0);
	save('pastperfect-5.fpt', Buffer.concat(memo));
}

const csv = (rows, separator = ',') => rows.map((row) => row.map((cell) => (new RegExp(`["\\n${separator}]`).test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(separator)).join('\r\n') + '\r\n';
save('catalogit.csv', csv([
	['Entry/Object ID', 'Name/Title', 'Entry Type', 'Description', 'Made/Created', 'Artist/Creator', 'Subjects', 'Acquired from', 'Location', 'Media Filenames'],
	['2016.4.1', 'Lunch pail', 'Object', 'Dented tin pail with a wire handle.', '1930s', '', 'Mills; Food', 'Bequest of Ruth Moss', 'Cabinet B', '2016.4.1-1.jpg; 2016.4.1-2.jpg'],
	['2016.4.2', 'Union button', 'Object', 'Celluloid pin.', '1934', '', 'Unions', 'Bequest of Ruth Moss', 'Cabinet B', '2016.4.2-1.jpg']
]));
save('artwork-archive.csv', csv([
	['Piece Name', 'Artist Name', 'Inventory Number', 'Type', 'Medium', 'Height', 'Width', 'Creation Date', 'Status', 'Price', 'Collections', 'Description', 'Notes', 'Primary Image Url'],
	['Low Tide, Morning', 'Ana Reyes', 'AR-2019-04', 'Painting', 'Oil on linen', '36.0', '48.0', '05/01/2019', 'Available', '4200.00', 'Tidewater', 'First of the large tide paintings.', 'Ask before lending', 'https://images.example.org/pieces/881/Low%20Tide%20Morning.jpg?1712'],
	['Net Mender', 'Ana Reyes', 'AR-2020-11', 'Print', 'Linocut on paper', '12.0', '9.0', '2020', 'Sold', '350.00', 'Tidewater', '', '', 'https://images.example.org/pieces/882/net-mender.jpg?1713']
]));
save('airtable.csv', '\ufeff' + csv([
	['Name', 'Item no.', 'Year', 'Photo', 'Tags'],
	['Porch at 14 Harbor Street', 'H-001', '1958', 'porch front.jpg (https://v5.example.org/v3/u/48/1700/AbC,dEf/porch),porch back.jpg (https://v5.example.org/v3/u/48/1700/GhI/x)', 'Houses,Porches'],
	['Choir robe', 'H-002', '1971', 'robe.jpg (https://v5.example.org/v3/u/48/1700/JkL/robe)', 'Church']
]));
save('contentdm.txt', csv([
	['Title', 'Creator', 'Date', 'Description', 'Subject', 'Rights', 'Identifier', 'CONTENTdm number', 'CONTENTdm file name', 'CONTENTdm file path', 'Date created', 'Date modified'],
	['Ferry landing in winter', 'Ellis, J. T.', '1925', 'Ice along the pilings.', 'Ferries; Winter', 'http://rightsstatements.org/vocab/NoC-US/1.0/', 'fl-0007', '6', '7.jp2', '/harbor/image/7.jp2', '2014-02-03', '2019-08-01'],
	['Ferry crew', 'Ellis, J. T.', '1926', '', 'Ferries', 'http://rightsstatements.org/vocab/NoC-US/1.0/', 'fl-0008', '7', '8.jp2', '/harbor/image/8.jp2', '2014-02-03', '2019-08-01']
], '\t'));
save('omeka-classic.csv', csv([
	['Item Id', 'Item URI', 'Dublin Core:Title', 'Dublin Core:Subject', 'Dublin Core:Description', 'Dublin Core:Creator', 'Dublin Core:Date', 'Dublin Core:Identifier', 'Item Type Metadata:Physical Dimensions', 'tags', 'file'],
	['41', 'https://omeka.example.org/items/show/41', 'Strike notice', 'Strikes', 'Printed on both sides.', 'Local 12', '1934-09-01', 'om-41', '9 x 12 in.', 'mill,strike', 'https://omeka.example.org/files/original/5d1c.jpg']
]));

const omekaText = (words) => `<elementTextContainer><elementText elementTextId="1"><text>${words}</text></elementText></elementTextContainer>`;
const omekaItem = (id, facts, file) => `  <item itemId="${id}" public="1" featured="0">
    <fileContainer><file fileId="${id}"><src>https://omeka.example.org/files/original/${file}</src><authentication>0f</authentication></file></fileContainer>
    <itemType itemTypeId="6"><name>Still Image</name><description>A static visual representation.</description><elementContainer><element elementId="10"><name>Physical Dimensions</name><description>Size</description>${omekaText('4 x 6 in.')}</element></elementContainer></itemType>
    <elementSetContainer><elementSet elementSetId="1"><name>Dublin Core</name><description>The Dublin Core metadata element set.</description><elementContainer>
${facts.map(([name, words], i) => `      <element elementId="${50 - i}"><name>${name}</name><description>About ${name}</description>${omekaText(words)}</element>`).join('\n')}
    </elementContainer></elementSet></elementSetContainer>
    <tagContainer><tag tagId="1"><name>harbor</name></tag><tag tagId="2"><name>boats</name></tag></tagContainer>
  </item>`;
save('omeka-classic.xml', `<?xml version="1.0" encoding="UTF-8"?>
<itemContainer xmlns="http://omeka.org/schemas/omeka-xml/v5" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" uri="https://omeka.example.org/items/browse?output=omeka-xml" accessDate="2026-12-01T10:00:00-05:00">
  <miscellaneousContainer><pagination><pageNumber>1</pageNumber><perPage>10</perPage><totalResults>2</totalResults></pagination></miscellaneousContainer>
${omekaItem(12, [['Title', 'Launching the “Ruth”'], ['Creator', 'Ellis, J. T.'], ['Date', '1931'], ['Description', '&lt;p&gt;The whole street came &lt;em&gt;down&lt;/em&gt;.&lt;/p&gt;'], ['Identifier', 'OM-12']], '9a1b.jpg')}
${omekaItem(13, [['Title', 'Net loft'], ['Date', '1932']], '9a1c.jpg')}
</itemContainer>
`);
save('omeka-classic.json', JSON.stringify([
	{ id: 12, url: 'https://omeka.example.org/api/items/12', public: true, featured: false, added: '2014-01-02T00:00:00+00:00', item_type: { id: 6, url: 'x', name: 'Still Image', resource: 'item_types' }, collection: { id: 1, url: 'x', resource: 'collections' }, files: { count: 1, url: 'x', resource: 'files' }, tags: [{ id: 1, url: 'x', name: 'boats', resource: 'tags' }],
		element_texts: [
			{ html: false, text: 'Launching the “Ruth”', element_set: { id: 1, url: 'x', name: 'Dublin Core', resource: 'element_sets' }, element: { id: 50, url: 'x', name: 'Title', resource: 'elements' } },
			{ html: true, text: '<p>The whole street came <em>down</em>.</p>', element_set: { id: 1, url: 'x', name: 'Dublin Core', resource: 'element_sets' }, element: { id: 41, url: 'x', name: 'Description', resource: 'elements' } }
		] }
], null, 1));
const term = (id, label, words, open = true) => ({ type: 'literal', property_id: id, property_label: label, is_public: open, '@value': words });
save('omeka-s.json', JSON.stringify([
	{ '@context': 'https://omeka.example.org/api-context', '@id': 'https://omeka.example.org/api/items/301', '@type': ['o:Item', 'dctype:StillImage'], 'o:id': 301, 'o:is_public': true, 'o:title': 'Oyster shed', 'o:created': { '@value': '2021-05-01T00:00:00+00:00', '@type': 'x' }, 'o:media': [{ '@id': 'https://omeka.example.org/api/media/302', 'o:id': 302 }], 'o:item_set': [{ '@id': 'x', 'o:id': 9 }],
		'dcterms:title': [term(1, 'Title', 'Oyster shed')], 'dcterms:creator': [term(2, 'Creator', 'Reyes, Ana')], 'dcterms:created': [term(20, 'Date Created', '1948')], 'dcterms:subject': [term(3, 'Subject', 'Oysters'), term(3, 'Subject', 'Sheds')],
		'dcterms:provenance': [term(51, 'Provenance', 'Bought from a neighbor who asked not to be named', false)], 'dcterms:rights': [{ type: 'uri', property_id: 15, property_label: 'Rights', is_public: true, '@id': 'http://rightsstatements.org/vocab/InC/1.0/', 'o:label': 'In Copyright' }], 'foaf:depicts': [term(99, 'depicts', 'Moss, Ada')] },
	{ '@id': 'https://omeka.example.org/api/items/303', '@type': 'o:Item', 'o:id': 303, 'o:title': 'Tally sheet', 'o:media': [], 'dcterms:title': [term(1, 'Title', 'Tally sheet')], 'dcterms:identifier': [term(10, 'Identifier', 'oy-3')] }
], null, 1));
save('emuseum.json', JSON.stringify({ objects: [
	{ id: 7001, title: 'Harbor at Dusk', invno: '1962.14', people: [{ name: 'Clara Voss' }], displayDate: '1931', medium: 'Oil on canvas', dimensions: '24 x 30 in.', creditline: 'Gift of the Voss family' },
	{ id: 7002, title: 'Self-Portrait', invno: '1962.15', people: [{ name: 'Clara Voss' }], displayDate: 'about 1935', medium: 'Charcoal', dimensions: '18 x 12 in.', creditline: 'Gift of the Voss family' }
] }, null, 1));

save('dublin-core.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">
  <rdf:Description rdf:about="https://harbor.example.org/7">
    <dc:title>Ferry landing in winter</dc:title><dc:creator>Ellis, J. T.</dc:creator><dc:date>1925</dc:date>
    <dc:subject>Ferries</dc:subject><dc:subject>Winter; ice</dc:subject><dc:description>Ice along the pilings.</dc:description>
    <dc:identifier>fl-0007</dc:identifier><dc:identifier>https://harbor.example.org/7</dc:identifier><dc:type>Photograph</dc:type><dcterms:isPartOf>Ellis photographs</dcterms:isPartOf>
  </rdf:Description>
  <rdf:Description rdf:about="https://harbor.example.org/8"><dc:title>Ferry crew</dc:title><dc:identifier>fl-0008</dc:identifier></rdf:Description>
</rdf:RDF>
`);
const oai = (id, inside, status = '') => `<record><header${status}><identifier>oai:harbor.example.org:${id}</identifier><datestamp>2024-01-0${id}</datestamp><setSpec>ferry</setSpec></header>${inside}</record>`;
const oaiDc = (inside) => `<metadata><oai_dc:dc xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/" xmlns:dc="http://purl.org/dc/elements/1.1/">${inside}</oai_dc:dc></metadata>`;
save('oai.xml', `<?xml version="1.0" encoding="UTF-8"?>
<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/"><responseDate>2026-12-01T00:00:00Z</responseDate><request verb="ListRecords" metadataPrefix="oai_dc">https://harbor.example.org/oai</request>
<ListRecords>
${oai(1, oaiDc('<dc:title>Ferry landing in winter</dc:title><dc:creator>Ellis, J. T.</dc:creator><dc:date>1925</dc:date><dc:identifier>fl-0007</dc:identifier><dc:identifier>https://harbor.example.org/7</dc:identifier><dc:subject>Ferries</dc:subject>'))}
${oai(2, '', ' status="deleted"')}
${oai(3, oaiDc('<dc:title>Ferry crew</dc:title><dc:identifier>fl-0008</dc:identifier>'))}
<resumptionToken completeListSize="240" cursor="0">page-2</resumptionToken>
</ListRecords></OAI-PMH>
`);
save('marc.xml', `<?xml version="1.0" encoding="UTF-8"?>
<collection xmlns="http://www.loc.gov/MARC21/slim">
  <record>
    <leader>01142cam a2200301 a 4500</leader><controlfield tag="001">ocm00012345</controlfield><controlfield tag="008">880101s1887    gau           000 0 eng d</controlfield>
    <datafield tag="099" ind1=" " ind2=" "><subfield code="a">BX 14</subfield><subfield code="a">.C3</subfield></datafield>
    <datafield tag="100" ind1="1" ind2=" "><subfield code="a">Moss, Ezra,</subfield><subfield code="d">1840-1911.</subfield></datafield>
    <datafield tag="245" ind1="1" ind2="0"><subfield code="a">Sermons for the harbor /</subfield><subfield code="c">by Ezra Moss.</subfield></datafield>
    <datafield tag="260" ind1=" " ind2=" "><subfield code="a">Savannah :</subfield><subfield code="b">Calvary Press,</subfield><subfield code="c">1887.</subfield></datafield>
    <datafield tag="300" ind1=" " ind2=" "><subfield code="a">112 p. ;</subfield><subfield code="c">19 cm.</subfield></datafield>
    <datafield tag="520" ind1=" " ind2=" "><subfield code="a">Twelve sermons preached at Calvary Church.</subfield></datafield>
    <datafield tag="650" ind1=" " ind2="0"><subfield code="a">Sermons, American</subfield><subfield code="y">19th century.</subfield></datafield>
    <datafield tag="651" ind1=" " ind2="0"><subfield code="a">Savannah (Ga.)</subfield><subfield code="x">Church history.</subfield></datafield>
    <datafield tag="655" ind1=" " ind2="7"><subfield code="a">Books.</subfield></datafield>
    <datafield tag="852" ind1=" " ind2=" "><subfield code="a">Calvary Church</subfield><subfield code="c">Pastor’s study, shelf 2</subfield></datafield>
  </record>
  <record><leader>00000npc a2200000 u 4500</leader><controlfield tag="001">ocm00012346</controlfield><datafield tag="245" ind1="0" ind2="0"><subfield code="a">Sunday school records,</subfield><subfield code="f">1902-1920.</subfield></datafield></record>
</collection>
`);

save('archivesspace-ead2002.xml', `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE ead PUBLIC "+//ISBN 1-931666-00-8//DTD ead.dtd (Encoded Archival Description (EAD) Version 2002)//EN" "ead.dtd">
<ead xmlns="urn:isbn:1-931666-22-9" xmlns:xlink="http://www.w3.org/1999/xlink">
  <eadheader><eadid>MS-014</eadid><filedesc><titlestmt><titleproper>Moss family papers</titleproper></titlestmt></filedesc></eadheader>
  <archdesc level="collection">
    <did><unittitle>Moss family papers</unittitle><unitid>MS.014</unitid></did>
    <dsc>
      <c id="aspace_1" level="series"><did><unittitle>Correspondence</unittitle><unitid>Series 1</unitid></did><scopecontent id="s1"><head>Scope and Contents</head><p>Letters between the sisters.</p></scopecontent>
        <c id="aspace_2" level="subseries"><did><unittitle>Letters from Ada</unittitle></did>
          <c id="aspace_3" level="file"><did><unittitle>Letters to Ruth, <unitdate normal="1943/1945" type="inclusive">1943-1945</unitdate></unittitle><unitdate>1943-1945</unitdate><physdesc altrender="whole"><extent altrender="materialtype spaceoccupied">12 Letters</extent></physdesc><container id="cid1" type="Box" label="Mixed Materials">1</container><container id="cid2" parent="cid1" type="Folder">3</container><langmaterial><language langcode="eng">English</language></langmaterial></did>
            <accessrestrict><head>Conditions Governing Access</head><p>Closed until 2045 at the family’s request.</p></accessrestrict>
            <controlaccess><subject source="lcsh">Shipyards -- Georgia</subject><persname role="crp">Moss, Ada, 1920-1999</persname></controlaccess></c>
        </c>
        <c id="aspace_4" level="file"><did><unittitle>Postcards</unittitle><unitdate>undated</unitdate><container type="Box">1</container></did><dao xlink:type="simple" xlink:href="https://scans.example.org/postcards.pdf" xlink:title="Postcards"/></c>
      </c>
      <c id="aspace_5" level="item" audience="internal"><did><unittitle>Family Bible</unittitle><unitid>MS.014.B</unitid></did></c>
    </dsc>
  </archdesc>
</ead>
`);
save('archivesspace-ead3.xml', `<?xml version="1.0" encoding="utf-8"?>
<ead xmlns="http://ead3.archivists.org/schema/" audience="external">
  <control><recordid>MS-020</recordid></control>
  <archdesc level="collection"><did><unittitle>Mill records</unittitle></did>
    <dsc><c01 level="series"><did><unittitle>Payroll</unittitle></did>
      <c02 level="file"><did><unittitle>Weaving room</unittitle><unitid>MR.1.1</unitid><unitdatestructured unitdatetype="inclusive"><daterange><fromdate standarddate="1921">1921</fromdate><todate standarddate="1923">1923</todate></daterange></unitdatestructured><physdescset><physdescstructured coverage="whole" physdescstructuredtype="spaceoccupied"><quantity>2</quantity><unittype>volumes</unittype></physdescstructured></physdescset><container localtype="box">4</container><origination label="Creator"><corpname><part>Harbor Mill Company</part></corpname></origination></did>
        <controlaccess><subject><part>Payrolls</part><part>Georgia</part></subject><genreform><part>Ledgers</part></genreform></controlaccess>
        <c03 level="item"><did><unittitle>Loose tally sheet</unittitle></did></c03></c02>
    </c01></dsc></archdesc>
</ead>
`);

save('excel-semicolons-windows.csv', Buffer.from('Nummer;Titel;Title;Date\r\n12;Großmutter;Grandmother’s “good” café cups;1912\r\n13;Hafen;Harbor;1913\r\n'.replaceAll('’', '\x92').replaceAll('“', '\x93').replaceAll('”', '\x94'), 'latin1'));
save('excel-unicode.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Object ID\tTitle\tDate\r\n1.1\tCafé Żywiec\t1938\r\n', 'utf16le')]));

const workbook = (sheets) => {
	const cell = (value) => `<c t="inlineStr"><is><t>${html(value)}</t></is></c>`;
	return zip({
		'[Content_Types].xml': '<Types/>',
		'xl/workbook.xml': `<workbook xmlns:r="x"><sheets>${sheets.map((sheet, i) => `<sheet name="${sheet.name}" sheetId="${i + 1}"${sheet.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
		'xl/_rels/workbook.xml.rels': `<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
		...Object.fromEntries(sheets.map((sheet, i) => [`xl/worksheets/sheet${i + 1}.xml`, `<worksheet><sheetData>${sheet.rows.map((row) => `<row>${row.map(cell).join('')}</row>`).join('')}</sheetData></worksheet>`]))
	});
};
const notes = { name: 'Read me', rows: [['How to use this workbook'], ['Fill in every column']] };
const objects = { name: 'Objects', rows: [['Object number', 'Title', 'Date', 'Donor'], ['2001.1', 'Anvil', '1880s', 'Moss, Ruth'], ['2001.2', 'Tongs', '1880s', 'Moss, Ruth'], ['2001.3', 'Apron', '', '']] };
save('workbook-three-sheets.xlsx', workbook([notes, objects, { name: 'Photographs', rows: [['Object number', 'Title'], ['P.1', 'Forge']] }, { name: 'Old prices', hidden: true, rows: [['Object number', 'Paid'], ['2001.1', '$40']] }]));
const word = (inside) => zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${inside}</w:body></w:document>` });
const line = (words) => `<w:p><w:r><w:t xml:space="preserve">${words}</w:t></w:r></w:p>`;
save('word-table.docx', word(line('Things in the church office') + `<w:tbl>${[['No.', 'What it is', 'Title', 'Year'], ['1', 'Book', 'Baptism register', '1902'], ['2', 'Photograph', 'Choir on the steps', 'about 1950']].map((row) => `<w:tr>${row.map((cell) => `<w:tc>${line(cell)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`));
save('word-lines.docx', word(['Baptism register, 1902', 'Choir on the steps, about 1950', 'Silver cup given by the Moss family'].map(line).join('')));
save('word-clipboard.html', `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta name=Generator content="Microsoft Word 15"><style><!-- p.MsoNormal {margin:0in;} td { x } --></style></head><body lang=EN-US><!--StartFragment-->
<table class=MsoTableGrid border=1 cellspacing=0 cellpadding=0 style='border-collapse:collapse;border:none'><tr style='mso-yfti-irow:0'><td width=100 valign=top style='width:75pt'><p class=MsoNormal><b>Box<o:p></o:p></b></p></td><td width=100><p class=MsoNormal><b>Title</b></p></td><td><p class=MsoNormal><b>Date</b></p></td></tr>
<tr><td rowspan=2 valign=top><p class=MsoNormal>Shoebox&nbsp;1</p></td><td><p class=MsoNormal>Ada&#8217;s letters<o:p></o:p></p><p class=MsoNormal>Three pages</p></td><td><p class=MsoNormal>1943</p></td></tr>
<tr><td><p class=MsoNormal>Ration book</p></td><td><p class=MsoNormal>1944</p></td></tr></table><!--EndFragment--></body></html>`);

// Pictures with words inside them, the way Lightroom, a phone and a scanner write them.
/** Words in a TIFF file, the way a scanning program writes them. sharp leaves them out. The list of parts is written again at the end. */
function labelled(tiff, words) {
	const at = tiff.readUInt32LE(4);
	const old = Array.from({ length: tiff.readUInt16LE(at) }, (_, i) => tiff.subarray(at + 2 + i * 12, at + 14 + i * 12));
	const texts = [];
	let end = tiff.length + (tiff.length % 2);
	const added = Object.entries(words).map(([tag, text]) => {
		const bytes = Buffer.from(`${text}\0${text.length % 2 ? '' : '\0'}`);
		const entry = Buffer.alloc(12);
		entry.writeUInt16LE(Number(tag), 0);
		entry.writeUInt16LE(2, 2);
		entry.writeUInt32LE(text.length + 1, 4);
		entry.writeUInt32LE(end, 8);
		texts.push(bytes);
		end += bytes.length;
		return entry;
	});
	const entries = [...old, ...added].sort((a, b) => a.readUInt16LE(0) - b.readUInt16LE(0));
	const count = Buffer.alloc(2);
	count.writeUInt16LE(entries.length);
	const whole = Buffer.concat([tiff, Buffer.alloc(tiff.length % 2), ...texts, count, ...entries, Buffer.alloc(4)]);
	whole.writeUInt32LE(end, 4);
	return whole;
}

const draw = (hue, label) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="hsl(${hue} 30% 72%)"/><circle cx="240" cy="160" r="90" fill="hsl(${hue} 35% 45%)"/><text x="240" y="320" font-size="30" text-anchor="middle" font-family="Helvetica" fill="#222">${label}</text></svg>`));
const xmp = ({ title, caption, creator, rights, keywords = [], date }) => `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" photoshop:DateCreated="${date ?? ''}" photoshop:City="SENTINELCITY" exif:GPSLatitude="33,45.5N" exif:GPSLongitude="84,23.2W">
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title ?? ''}</rdf:li></rdf:Alt></dc:title><dc:description><rdf:Alt><rdf:li xml:lang="x-default">${caption ?? ''}</rdf:li></rdf:Alt></dc:description><dc:creator><rdf:Seq><rdf:li>${creator ?? ''}</rdf:li></rdf:Seq></dc:creator><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${rights ?? ''}</rdf:li></rdf:Alt></dc:rights><dc:subject><rdf:Bag>${keywords.map((word) => `<rdf:li>${word}</rdf:li>`).join('')}</rdf:Bag></dc:subject></rdf:Description></rdf:RDF></x:xmpmeta>`;
const iptc = (parts) => {
	const body = Buffer.concat(parts.map(([kind, words]) => { const text = Buffer.from(words, 'latin1'); return Buffer.concat([Buffer.from([0x1c, 2, kind, text.length >> 8, text.length & 255]), text]); }));
	const block = Buffer.concat([Buffer.from('Photoshop 3.0\x008BIM\x04\x04\x00\x00', 'latin1'), Buffer.from([0, 0, body.length >> 8, body.length & 255]), body, Buffer.alloc(body.length % 2)]);
	return Buffer.concat([Buffer.from([0xff, 0xed, (block.length + 2) >> 8, (block.length + 2) & 255]), block]);
};
const withPart = (jpeg, part) => Buffer.concat([jpeg.subarray(0, 2), part, jpeg.subarray(2)]);
const pictures = {
	'Tidewater/low-tide-morning.jpg': await draw(200, 'Low Tide').withXmp(xmp({ title: 'Low Tide, Morning', caption: 'Oil on linen, 36 x 48 in.', creator: 'Ana Reyes', rights: '© Ana Reyes', keywords: ['tide', 'harbor'], date: '2019-05' })).withExif({ IFD0: { ImageDescription: 'OLYMPUS DIGITAL CAMERA' }, IFD2: { DateTimeOriginal: '2023:06:03 10:00:00', ExposureTime: '1/60' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '33/1 45/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '84/1 23/1 0/1' } }).jpeg().toBuffer(),
	'Tidewater/net-mender.jpg': withPart(await draw(30, 'Net Mender').jpeg().toBuffer(), iptc([[5, 'Net Mender'], [120, 'Linocut on paper. Edition of 25.'], [80, 'Ana Reyes'], [116, '\xa9 Ana Reyes'], [25, 'nets'], [25, 'work'], [55, '20201100'], [90, 'SENTINELCITY']])),
	'Harbor/IMG_2231.jpg': await draw(120, 'Buoy').withExif({ IFD0: { ImageDescription: 'Buoy for the ferry landing. Welded steel.', Artist: 'Ana Reyes' }, IFD2: { DateTimeOriginal: '2022:02:09 15:30:00', ExposureTime: '1/125' } }).jpeg().toBuffer(),
	'Harbor/1994.12.3_front.jpg': await draw(280, 'front').jpeg().toBuffer(),
	'Harbor/1994.12.3_back.jpg': await draw(285, 'back').jpeg().toBuffer(),
	'Harbor/letter-1943-p1.tif': labelled(await draw(50, 'page 1').tiff({ compression: 'lzw' }).toBuffer(), { 270: 'Letter from Ada', 306: '2018:01:05 09:00:00', 36867: '2018:01:05 09:00:00' }),
	'Harbor/letter-1943-p2.tif': await draw(55, 'page 2').tiff({ compression: 'lzw' }).toBuffer()
};
for (const [name, bytes] of Object.entries(pictures)) save(`pictures/${name}`, bytes);
save('list-and-pictures.zip', zip({
	'Moss Museum/catalog.csv': csv([['Object ID', 'Title', 'Date'], ['2016.4.1', 'Lunch pail', '1930s'], ['2016.4.2', 'Union button', '1934']]),
	'Moss Museum/images/2016.4.1-1.jpg': await draw(10, 'pail 1').jpeg().toBuffer(),
	'Moss Museum/images/2016.4.1-2.jpg': await draw(15, 'pail 2').jpeg().toBuffer(),
	'Moss Museum/images/2016.4.2.jpg': await draw(90, 'button').jpeg().toBuffer(),
	'__MACOSX/Moss Museum/images/._2016.4.2.jpg': 'x',
	'Moss Museum/.DS_Store': 'x'
}));
console.log('done');
