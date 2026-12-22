/**
 * Reads the first sheet of an .xlsx workbook. A workbook is a zip of small XML
 * files, and browsers can already unzip, so this needs no library. It reads
 * values and dates, which is all a catalogue needs. Formulas give their last result.
 */
import { columnLetter, toSheet, type Sheet } from './csv.ts';

const LARGEST_PART = 200 * 1024 * 1024;

async function unzip(bytes: Uint8Array): Promise<(name: string) => Promise<string | null>> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let end = bytes.length - 22;
	while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
	if (end < 0) throw new Error('This does not look like an Excel workbook.');
	const count = view.getUint16(end + 10, true);
	let at = view.getUint32(end + 16, true);
	const entries = new Map<string, { method: number; size: number; full: number; offset: number }>();
	for (let i = 0; i < count && view.getUint32(at, true) === 0x02014b50; i++) {
		const nameLength = view.getUint16(at + 28, true);
		const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
		entries.set(name.replace(/^\//, ''), {
			method: view.getUint16(at + 10, true),
			size: view.getUint32(at + 20, true),
			full: view.getUint32(at + 24, true),
			offset: view.getUint32(at + 42, true)
		});
		at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
	}
	return async (name) => {
		const entry = entries.get(name);
		if (!entry) return null;
		if (entry.full > LARGEST_PART) throw new Error('This workbook is too large to read here. Save the sheet as CSV and choose that.');
		const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
		const data = bytes.slice(start, start + entry.size);
		if (entry.method === 0) return new TextDecoder().decode(data);
		const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
		return new Response(stream).text();
	};
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text: string) =>
	text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) => {
		if (code[0] !== '#') return ENTITIES[code] ?? whole;
		const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
		return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
	});

/** The words inside every <t>, joined. Phonetic guides are not part of the value. */
const words = (xml: string) =>
	[...xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)]
		.map((match) => decode(match[1]))
		.join('')
		.replace(/_x000D_/g, '');

const attribute = (tag: string, name: string) => decode(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? '');

/** Which cell styles show a number as a date, and whether they show a day, a month or only a year. */
function dateStyles(xml: string): (string | null)[] {
	const formats = new Map<number, string>();
	for (const [tag] of xml.matchAll(/<(?:\w+:)?numFmt\s[^>]*>/g)) formats.set(Number(attribute(tag, 'numFmtId')), attribute(tag, 'formatCode'));
	const cells = xml.match(/<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/)?.[0] ?? '';
	return [...cells.matchAll(/<(?:\w+:)?xf\s[^>]*>/g)].map(([tag]) => {
		const id = Number(attribute(tag, 'numFmtId'));
		if ((id >= 14 && id <= 16) || id === 22) return 'day';
		if (id === 17) return 'month';
		const code = (formats.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
		if (!/[yd]/.test(code) || /[#0]/.test(code)) return null;
		if (code.includes('d')) return 'day';
		return code.includes('m') ? 'month' : 'year';
	});
}

/** Excel counts days from 1900 and wrongly believes 1900 was a leap year. */
function dateText(serial: number, shows: string, from1904: boolean): string {
	const days = Math.floor(serial) + (from1904 ? 1462 : 0);
	const iso = new Date(Date.UTC(1899, 11, days < 61 ? 31 : 30) + days * 86400000).toISOString().slice(0, 10);
	return shows === 'day' ? iso : shows === 'month' ? iso.slice(0, 7) : iso.slice(0, 4);
}

function columnIndex(reference: string): number {
	let index = 0;
	for (const letter of reference.match(/^[A-Z]+/)?.[0] ?? 'A') index = index * 26 + letter.charCodeAt(0) - 64;
	return index - 1;
}

export async function readXlsx(bytes: Uint8Array): Promise<Sheet> {
	const part = await unzip(bytes);
	const workbook = await part('xl/workbook.xml');
	if (!workbook) throw new Error('This does not look like an Excel workbook.');
	const tabs = [...workbook.matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)].map(([tag]) => tag);
	const visible = tabs.find((tag) => !/\sstate="(hidden|veryHidden)"/.test(tag)) ?? tabs[0] ?? '';
	const relation = visible.match(/\s\w+:id="([^"]+)"/)?.[1];
	const links = (await part('xl/_rels/workbook.xml.rels')) ?? '';
	const link = [...links.matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)].map(([tag]) => tag).find((tag) => attribute(tag, 'Id') === relation);
	const target = link ? attribute(link, 'Target') : 'worksheets/sheet1.xml';
	const xml = await part(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
	if (xml === null) throw new Error('The first sheet of this workbook could not be read.');

	const shared = [...((await part('xl/sharedStrings.xml')) ?? '').matchAll(/<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((match) => words(match[1]));
	const styles = dateStyles((await part('xl/styles.xml')) ?? '');
	const from1904 = /date1904="(1|true)"/.test(workbook);

	const records: string[][] = [];
	for (const [, open, inside] of xml.matchAll(/<(?:\w+:)?row(\s[^>]*?)?>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
		const number = Number(attribute(open ?? '', 'r')) || records.length + 1;
		if (number > 1_048_576) break;
		while (records.length < number - 1) records.push([]);
		const cells: string[] = [];
		for (const [, tag, body] of inside.matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
			const reference = attribute(tag ?? '', 'r');
			const column = reference ? columnIndex(reference) : cells.length;
			if (column > 1000) continue;
			while (cells.length < column) cells.push('');
			const type = attribute(tag ?? '', 't');
			const raw = decode(body?.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1] ?? '');
			let value = raw;
			if (type === 's') value = shared[Number(raw)] ?? '';
			else if (type === 'inlineStr') value = words(body ?? '');
			else if (type === 'b') value = raw === '1' ? 'Yes' : raw === '0' ? 'No' : '';
			else if (type === 'e') value = '';
			else if (type === '' || type === 'n') {
				const shows = styles[Number(attribute(tag ?? '', 's')) || 0];
				if (raw && shows && Number(raw) > 0) value = dateText(Number(raw), shows, from1904);
				// 0.1 + 0.2 is stored as 0.30000000000000004, and nobody typed that.
				else if (/\.\d{12,}|e/i.test(raw)) value = String(Number(Number(raw).toPrecision(15)));
			}
			cells[column] = value;
		}
		records.push(cells);
	}
	const sheet = toSheet(records);
	if (tabs.length > 1) sheet.notes.unshift(`This workbook has ${tabs.length} sheets. Only “${attribute(visible, 'name') || columnLetter(0)}” was read.`);
	return sheet;
}
