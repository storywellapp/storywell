/**
 * Works out what kind of list a file holds, from what is inside it and never
 * from its name alone, and gives back its tables. Everything happens in the
 * browser. When a file cannot be read, the message says what to do about it in
 * the program the file came from.
 */
import { readLetters, readText, toSheet, type Letters, type Sheet } from '../csv.ts';
import { readXlsx } from '../xlsx.ts';
import { isDbf, readDbf } from './dbf.ts';
import { packedMarc, readLibraryXml } from './library.ts';
import { fileMakerXml, htmlTables, jsonTables, oldExcelXml, pasted, plainXml, wordTables, type Table } from './tables.ts';
import { straighten } from './shapes.ts';
import { listZip, unzipOne } from './unzip.ts';
import { parseXml } from './xml.ts';

export type Format = 'csv' | 'xlsx' | 'html' | 'word' | 'json' | 'omeka' | 'omeka-s' | 'dublin-core' | 'oai' | 'marc' | 'ead' | 'xml' | 'dbf' | 'filemaker' | 'pasted' | 'pictures';

export interface ListTable extends Table {
	sheet: Sheet;
}

export interface ReadList {
	format: Format;
	tables: ListTable[];
	notes: string[];
	letters: Letters;
}

const LARGEST = 200 * 1024 * 1024;

/** What each kind of file is called on the screen. */
export const FORMAT_NAMES: Record<Format, string> = {
	csv: 'a table saved as text (CSV)',
	xlsx: 'an Excel workbook',
	html: 'a table saved as a web page',
	word: 'a Word file',
	json: 'a list of records (JSON)',
	omeka: 'a list from Omeka Classic',
	'omeka-s': 'a list from Omeka S',
	'dublin-core': 'Dublin Core records',
	oai: 'records from a library feed (OAI-PMH)',
	marc: 'library catalog records (MARCXML)',
	ead: 'a finding aid (EAD)',
	xml: 'a list of records (XML)',
	dbf: 'a database table (DBF)',
	filemaker: 'a list from FileMaker (XML)',
	pasted: 'what you pasted',
	pictures: 'a folder of pictures'
};

const begins = (bytes: Uint8Array, ...marks: number[]) => marks.every((mark, index) => bytes[index] === mark);
const says = (bytes: Uint8Array, words: string, at: number) => [...words].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));
const ending = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';

/** Files that hold a list in a form only their own program opens. */
function wrongKind(name: string, bytes: Uint8Array): string | null {
	const end = ending(name);
	if (begins(bytes, 0xd0, 0xcf, 0x11, 0xe0)) {
		if (end === 'doc') return 'This is an older Word file (.doc). Open it in Word, choose File, then Save As, pick “Word Document (.docx)”, and choose the new file here.';
		return 'This is an older Excel file (.xls). Open it in Excel, choose File, then Save As, pick “Excel Workbook (.xlsx)”, and choose the new file here.';
	}
	if (says(bytes, 'Standard Jet DB', 4) || says(bytes, 'Standard ACE DB', 4) || ['mdb', 'accdb'].includes(end)) return 'This is a whole Access database. Open it in Access, select the table with your list, choose External Data, then Excel in the Export group, and choose the .xlsx file here.';
	if (['fmp12', 'fp7', 'fp5'].includes(end)) return 'This is a whole FileMaker database. Open it in FileMaker, choose File, then Export Records, save as an Excel Workbook (.xlsx), and choose that file here.';
	if (says(bytes, '%PDF', 0)) return 'This is a PDF, which holds pages and not rows. If the list came from a program, save it from there as Excel or CSV. If the PDF is all you have, open it, select the table, copy it, and paste it into the box on this page.';
	if (['numbers', 'numbers-tef'].includes(end)) return 'This is a Numbers file. Open it in Numbers, choose File, then Export To, then Excel, and choose the .xlsx file here.';
	if (['ods', 'fods'].includes(end)) return 'This is a LibreOffice spreadsheet. Open it, choose File, then Save As, pick “Excel 2007-365 (.xlsx)”, and choose the new file here.';
	if (['odt', 'pages', 'rtf'].includes(end)) return 'Open this file in its own program, select the table or the list, copy it, and paste it into the box on this page.';
	return null;
}

const withSheets = (tables: Table[], headed: boolean): ListTable[] =>
	tables.map((table) => ({ ...table, sheet: headed && !table.headless ? straighten(toSheet(table.records)) : toSheet(table.records, false) })).filter((table) => table.sheet.headings.length > 0 && table.sheet.rows.length > 0);

const NO_TABLE = 'This web page has no table in it, so there are no rows to bring in. Look in the program it came from for a menu called Export.';
/** Omeka Classic can give the same page as data, so a person who saved the page is one step away. */
const OMEKA_PAGE = 'This is a page of an Omeka website, as people see it. Open the page that lists the items, add ?output=omeka-xml to the end of its address, press Enter, and save that page instead.';
const NOTHING = 'No rows were found in this file. The first row should hold the headings, with one item on each row below it.';

function finished(format: Format, tables: ListTable[], notes: string[] = [], letters: Letters = 'utf-8'): ReadList {
	if (tables.length === 0) throw new Error(NOTHING);
	return { format, tables, notes, letters };
}

export interface ReadOptions {
	letters?: Letters;
	/** False when the first row is a thing and not the headings. */
	headed?: boolean;
	/** Other files chosen with this one. A database table keeps its long texts in one of them. */
	beside?: { name: string; bytes: () => Promise<Uint8Array> }[];
}

export async function readList(name: string, bytes: Uint8Array, { letters, headed = true, beside = [] }: ReadOptions = {}): Promise<ReadList> {
	if (bytes.length === 0) throw new Error('This file is empty.');
	if (bytes.length > LARGEST) throw new Error('This file is too large to read here. Export it in smaller parts.');
	const wrong = wrongKind(name, bytes);
	if (wrong) throw new Error(wrong);

	if (begins(bytes, 0x50, 0x4b)) {
		const source = new Blob([bytes as Uint8Array<ArrayBuffer>]);
		const files = await listZip(source);
		const words = files.find((file) => file.path === 'word/document.xml');
		if (words) return finished('word', withSheets(wordTables(await (await unzipOne(source, words, LARGEST)).text()), headed));
		if (!files.some((file) => file.path === 'xl/workbook.xml')) throw new Error('This file is not a kind of list that can be read here. Save your list as Excel (.xlsx) or CSV, and choose that.');
		const { tabs, hidden } = await readXlsx(bytes);
		return finished('xlsx', withSheets(tabs, headed), hidden ? [`${hidden === 1 ? 'One hidden sheet was' : `${hidden} hidden sheets were`} not read.`] : []);
	}

	const base = name.split(/[\\/]/).pop()!.replace(/\.[a-z0-9]+$/i, '');
	if (ending(name) === 'dbf' && isDbf(bytes)) {
		const partner = beside.find((file) => /\.(dbt|fpt)$/i.test(file.name) && file.name.split(/[\\/]/).pop()!.replace(/\.[a-z0-9]+$/i, '').toLowerCase() === base.toLowerCase());
		const table = readDbf(bytes, base, partner ? { bytes: await partner.bytes(), foxpro: /\.fpt$/i.test(partner.name) } : null);
		const notes: string[] = [];
		if (table.removed) notes.push(table.removed === 1 ? 'One record that somebody had deleted was left out.' : `${table.removed} records that somebody had deleted were left out.`);
		if (table.missing.length) notes.push(`The long texts in ${table.missing.join(', ')} are missing. They are in a second file, ${base}.dbt or ${base}.fpt, in the same folder. Go back and choose both files together.`);
		return finished('dbf', withSheets([table], headed), notes);
	}

	const packed = packedMarc(bytes);
	if (packed) return finished('marc', withSheets(packed.tables, true), packed.notes);

	const read = readLetters(bytes, letters);
	const text = read.text.replace(/^\uFEFF/, '');
	const start = text.slice(0, 4000).trimStart();
	if (/^(<\?xml[^>]*>\s*)?(<!--[^]{0,2000}?-->\s*)?<(!doctype\s+html|html|head|meta|body|table)\b/i.test(start)) {
		const tables = withSheets(htmlTables(text).sort((a, b) => b.records.length - a.records.length), headed);
		if (tables.length === 0) throw new Error(/\/items\/(show|browse)\b/.test(text) && /omeka/i.test(text) ? OMEKA_PAGE : NO_TABLE);
		return finished('html', tables, [], read.letters);
	}
	if (/^<[?!a-z_]/i.test(start)) {
		const root = parseXml(text);
		if (root.name === 'Workbook') return finished('xlsx', withSheets(oldExcelXml(root), headed));
		if (root.name === 'FMPXMLRESULT') return finished('filemaker', withSheets([fileMakerXml(root)], true));
		const known = readLibraryXml(root);
		if (known) return finished(known.from as Format, withSheets(known.tables, true), known.notes);
		return finished('xml', withSheets(plainXml(root), true));
	}
	if (/^(json|jsonl|ndjson)$/.test(ending(name)) || /^\{\s*"|^\[\s*[{\]]/.test(start)) {
		let found: ReturnType<typeof jsonTables>;
		try {
			found = jsonTables(text);
		} catch {
			throw new Error('This JSON file is damaged or was cut short. Export it again, and choose the new file.');
		}
		return finished(found.from || 'json', withSheets(found.tables, true), found.cut ? ['The last record was cut short, so it was left out. If you did not mean to stop there, export the file again.'] : []);
	}
	if (text.slice(0, 4000).includes('\0')) throw new Error('This file is not a kind of list that can be read here. Save your list as Excel (.xlsx) or CSV, and choose that.');
	const sheet = headed ? straighten(readText(text)) : readText(text, false);
	if (sheet.headings.length === 0 || sheet.rows.length === 0) throw new Error(NOTHING);
	return { format: 'csv', tables: [{ name: base, records: [], sheet }], notes: [], letters: read.letters };
}

/** A list pasted from Word, Excel or a web page. */
export function readPasted(html: string, text: string, headed = true): ReadList {
	const tables = pasted(html, text);
	if (tables.length) return finished('pasted', withSheets(tables, headed));
	const sheet = readText(text, headed);
	if (sheet.rows.length === 0) throw new Error('Nothing was found in what you pasted. Select the whole table or list, copy it, and paste it here again.');
	return { format: 'pasted', tables: [{ name: 'What you pasted', records: [], sheet }], notes: [], letters: 'utf-8' };
}
