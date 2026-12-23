/**
 * Sample sheets to type over, for people who start from paper. Every heading is
 * one the importer knows. Cells are kept as text, because Excel otherwise turns
 * 1994.10 into 1994.1 and "March 1893" into a day.
 */
import { zipEnd, zipHeader, type ZipEntry } from '../zip.ts';

export interface Sample {
	key: 'museum' | 'family' | 'artist';
	label: string;
	headings: string[];
	rows: string[][];
}

export const SAMPLES: Sample[] = [
	{
		key: 'museum',
		label: 'For a museum or a historical society',
		headings: ['Object number', 'Title', 'Kind of thing', 'Date', 'Made by', 'Description', 'Subjects', 'Series, album or box', 'What it is made of', 'Size', 'Given or lent by', 'Where it is kept', 'Rights', 'File names'],
		rows: [
			['1994.12.3', 'Mill workers at the south gate', 'Photograph', 'about 1910', 'Unknown photographer', 'Eleven people stand in two rows outside the south gate. Written on the back: “Day shift, Harbor Mill”.', 'Mills; Workers; Harbor Street', 'Harbor Mill', 'Gelatin silver print', '5 x 7 in.', 'Moss family', 'Room 2, shelf 4, box 12', 'Copyright not evaluated', '1994.12.3_front.tif; 1994.12.3_back.tif'],
			['1994.12.10', 'Time book of the weaving room', 'Book', '1921-1923', 'Harbor Mill Company', 'Hours worked by each weaver, week by week.', 'Mills; Weaving', 'Harbor Mill', 'Paper, cloth binding', '12 x 8 in.', 'Moss family', 'Room 2, shelf 4, box 13', 'Copyright not evaluated', '1994.12.10.pdf'],
			['2003.2.1', 'Communion cup', 'Object', '1887', '', 'Silver cup with two handles. The base is dented.', 'Churches; Silver', 'Gifts of 2003', 'Silver plate', '7 in. high', 'Calvary Church', 'Case 3', 'Copyright not evaluated', '2003.2.1.jpg']
		]
	},
	{
		key: 'family',
		label: 'For a family, a congregation or a community group',
		headings: ['Your number', 'Title', 'Kind of thing', 'Date', 'Who made it', 'Who is in it', 'Description', 'Place', 'Album or box', 'Who has the original', 'File names'],
		rows: [
			['1', 'Grandmother’s kitchen on Sunday', 'Photograph', 'about 1962', 'Uncle Ray', 'Ada Moss; Ruth Moss; a neighbor we cannot name', 'Everyone came by after church. Ada is making rolls.', 'Harbor Street', 'Blue album', 'Ruth’s daughter', 'blue-album-01.jpg'],
			['2', 'Letter from Ada to her sister', 'Letter', 'March 14, 1943', 'Ada Moss', '', 'Three pages about the new job at the shipyard.', 'Savannah, Georgia', 'Shoebox', 'Ruth’s daughter', 'letter-1943-p1.jpg; letter-1943-p2.jpg; letter-1943-p3.jpg'],
			['3', 'Church anniversary program', 'Document', '1950s', 'Calvary Church', '', 'Names of the choir are on the back page.', 'Calvary Church', 'Shoebox', 'The church office', 'anniversary-program.pdf']
		]
	},
	{
		key: 'artist',
		label: 'For an artist',
		headings: ['Inventory number', 'Title', 'Kind of thing', 'Year', 'Artist', 'Medium', 'Dimensions', 'Edition', 'Series', 'Description', 'Copyright', 'Where it is kept', 'Price and whether it is for sale', 'File names'],
		rows: [
			['2019-04', 'Low Tide, Morning', 'Artwork', '2019', 'Your name', 'Oil on linen', '36 x 48 in.', '', 'Tidewater', 'First of the large tide paintings.', 'In copyright', 'Studio, rack 2', 'For sale', '2019-04.jpg; 2019-04-detail.jpg'],
			['2020-11', 'Net Mender', 'Artwork', '2020', 'Your name', 'Linocut on paper', '12 x 9 in.', '8 of 25', 'Tidewater', '', 'In copyright', 'Flat file, drawer 3', 'Sold', '2020-11.jpg'],
			['2022-02', 'Buoy', 'Sculpture', '2022', 'Your name', 'Welded steel and rope', '60 x 20 x 20 in.', '', 'Harbor', 'Made for the ferry landing.', 'In copyright', 'On loan to the ferry landing', 'Not for sale', '2022-02.jpg']
		]
	}
];

const quoted = (cell: string) => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);

/** With a mark at the front, so that Excel keeps the accents. */
export const sampleCsv = (sample: Sample): string => '\ufeff' + [sample.headings, ...sample.rows].map((row) => row.map(quoted).join(',')).join('\r\n') + '\r\n';

function crc32(bytes: Uint8Array): number {
	let crc = 0xffffffff;
	for (const byte of bytes) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

const safe = (words: string) => words.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export function sampleXlsx(sample: Sample): Blob {
	const row = (cells: string[], style: number) => `<row>${cells.map((cell) => `<c s="${style}" t="inlineStr"><is><t xml:space="preserve">${safe(cell)}</t></is></c>`).join('')}</row>`;
	const parts: Record<string, string> = {
		'[Content_Types].xml': `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
		'_rels/.rels': `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
		'xl/workbook.xml': `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="Collection" sheetId="1" r:id="rId1"/></sheets></workbook>`,
		'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
		// Style 1 is bold for the headings. Style 2 keeps whatever is typed as text.
		'xl/styles.xml': `<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`,
		'xl/worksheets/sheet1.xml': `<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${sample.headings.map((heading, index) => `<col min="${index + 1}" max="${index + 1}" width="${/Description/.test(heading) ? 48 : /Title|File/.test(heading) ? 32 : 20}" style="2" customWidth="1"/>`).join('')}</cols><sheetData>${row(sample.headings, 1)}${sample.rows.map((cells) => row(cells, 2)).join('')}</sheetData></worksheet>`
	};
	const pieces: Uint8Array<ArrayBuffer>[] = [];
	const entries: ZipEntry[] = [];
	let offset = 0;
	for (const [path, xml] of Object.entries(parts)) {
		const bytes = new TextEncoder().encode(HEAD + xml);
		const entry: ZipEntry = { path, size: bytes.length, crc32: crc32(bytes), offset, at: new Date(2026, 11, 22) };
		const head = zipHeader(entry);
		pieces.push(head, bytes);
		entries.push(entry);
		offset += head.length + bytes.length;
	}
	return new Blob([...pieces, ...zipEnd(entries, offset)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
