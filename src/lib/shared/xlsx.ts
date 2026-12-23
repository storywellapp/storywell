/**
 * Reads an .xlsx workbook: every sheet a person can see in it. A workbook is a
 * zip of small XML files, and browsers can already unzip, so this needs no
 * library. It reads values and dates, which is all a catalogue needs. Formulas
 * give their last result.
 */
import { listZip, unzipOne } from './bring/unzip.ts';
import { attributesOf, localName, scanTags } from './bring/xml.ts';

const LARGEST_PART = 200 * 1024 * 1024;
const MOST_CELLS = 5_000_000;
const MOST_SHEETS = 50;
const NOT_ONE = 'This does not look like an Excel workbook.';
const TOO_LARGE = 'This workbook is too large to read here. Save the sheet as CSV and choose that.';

export interface Tab {
	name: string;
	records: string[][];
}

/** Which cell styles show a number as a date, and whether they show a day, a month or only a year. */
function dateStyles(xml: string): (string | null)[] {
	const formats = new Map<number, string>();
	const cells: number[] = [];
	let inside = false;
	scanTags(xml, {
		open(written, words, empty) {
			const name = localName(written);
			if (name === 'numFmt') {
				const { numFmtId, formatCode = '' } = attributesOf(words);
				formats.set(Number(numFmtId), formatCode);
			} else if (name === 'cellXfs') inside = !empty;
			else if (name === 'xf' && inside) cells.push(Number(attributesOf(words).numFmtId));
		},
		close(written) {
			if (localName(written) === 'cellXfs') inside = false;
		},
		text() {}
	});
	return cells.map((id) => {
		if ((id >= 14 && id <= 16) || id === 22) return 'day';
		if (id === 17) return 'month';
		const code = (formats.get(id) ?? '').slice(0, 500).replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
		if (!/[yd]/.test(code) || /[#0]/.test(code)) return null;
		if (code.includes('d')) return 'day';
		return code.includes('m') ? 'month' : 'year';
	});
}

/** Excel counts days from 1900 and wrongly believes 1900 was a leap year. */
function dateText(serial: number, shows: string, from1904: boolean): string {
	const days = Math.floor(serial) + (from1904 ? 1462 : 0);
	// The last day Excel can show is in the year 9999.
	if (days > 2_958_465) return String(serial);
	const iso = new Date(Date.UTC(1899, 11, days < 61 ? 31 : 30) + days * 86400000).toISOString().slice(0, 10);
	return shows === 'day' ? iso : shows === 'month' ? iso.slice(0, 7) : iso.slice(0, 4);
}

function columnIndex(reference: string): number {
	let index = 0;
	for (const letter of reference.match(/^[A-Z]{1,3}/)?.[0] ?? 'A') index = index * 26 + letter.charCodeAt(0) - 64;
	return index - 1;
}

/** The words people typed that more than one cell may use. Phonetic guides are not part of the value. */
function sharedWords(xml: string): string[] {
	const all: string[] = [];
	let words: string | null = null;
	let taking = false;
	let guide = false;
	scanTags(xml, {
		open(written, _inside, empty) {
			const name = localName(written);
			if (name === 'si') {
				words = '';
				if (empty) {
					all.push('');
					words = null;
				}
			} else if (name === 't') taking = !empty && !guide;
			else if (name === 'rPh') guide = !empty;
		},
		close(written) {
			const name = localName(written);
			if (name === 'si' && words !== null) {
				all.push(words.replaceAll('_x000D_', ''));
				words = null;
			} else if (name === 't') taking = false;
			else if (name === 'rPh') guide = false;
		},
		text(more) {
			if (taking && words !== null) words += more;
		}
	});
	return all;
}

function readCells(xml: string, shared: string[], styles: (string | null)[], from1904: boolean): string[][] {
	const records: string[][] = [];
	let cells: string[] | null = null;
	let column = 0;
	let type = '';
	let style = 0;
	let value = '';
	let words = '';
	let taking = '';
	let guide = false;
	let total = 0;
	const finish = () => {
		if (!cells || column > 1000) return;
		total += Math.max(1, column + 1 - cells.length);
		if (total > MOST_CELLS) throw new Error(TOO_LARGE);
		while (cells.length < column) cells.push('');
		let shown = value;
		if (type === 's') shown = shared[Number(value)] ?? '';
		else if (type === 'inlineStr') shown = words.replaceAll('_x000D_', '');
		else if (type === 'b') shown = value === '1' ? 'Yes' : value === '0' ? 'No' : '';
		else if (type === 'e') shown = '';
		else if (type === '' || type === 'n') {
			const shows = styles[style];
			if (value && shows && Number(value) > 0) shown = dateText(Number(value), shows, from1904);
			// 0.1 + 0.2 is stored as 0.30000000000000004, and nobody typed that.
			else if (/\.\d{12,}|e/i.test(value)) shown = String(Number(Number(value).toPrecision(15)));
		}
		cells[column] = shown;
	};
	scanTags(xml, {
		open(written, inside, empty) {
			const name = localName(written);
			if (name === 'row') {
				const number = Number(attributesOf(inside).r) || records.length + 1;
				if (number > 1_048_576) throw new Error(TOO_LARGE);
				while (records.length < number - 1) records.push([]);
				cells = [];
				records.push(cells);
				if (empty) cells = null;
			} else if (name === 'c' && cells) {
				const { r = '', t = '', s = '' } = attributesOf(inside);
				column = r ? columnIndex(r) : cells.length;
				type = t;
				style = Number(s) || 0;
				value = '';
				words = '';
				if (empty) finish();
			} else if (name === 'v' || name === 't') taking = empty || guide ? '' : name;
			else if (name === 'rPh') guide = !empty;
		},
		close(written) {
			const name = localName(written);
			if (name === 'c') finish();
			else if (name === 'row') cells = null;
			else if (name === 'v' || name === 't') taking = '';
			else if (name === 'rPh') guide = false;
		},
		text(more) {
			if (taking === 'v') value += more;
			else if (taking === 't') words += more;
		}
	});
	return records;
}

/** Every sheet that is not hidden, in the order of the tabs, and how many are hidden. */
export async function readXlsx(bytes: Uint8Array): Promise<{ tabs: Tab[]; hidden: number }> {
	const source = new Blob([bytes as Uint8Array<ArrayBuffer>]);
	const files = await listZip(source).catch(() => {
		throw new Error(NOT_ONE);
	});
	const part = async (name: string): Promise<string | null> => {
		const file = files.find((one) => one.path === name);
		if (!file) return null;
		if (file.size > LARGEST_PART) throw new Error(TOO_LARGE);
		return (await unzipOne(source, file, LARGEST_PART)).text();
	};
	const workbook = await part('xl/workbook.xml');
	if (!workbook) throw new Error(NOT_ONE);
	const listed: { name: string; relation: string; hidden: boolean }[] = [];
	let from1904 = false;
	scanTags(workbook, {
		open(written, inside) {
			const name = localName(written);
			const about = attributesOf(inside);
			if (name === 'workbookPr') from1904 = /^(1|true)$/.test(about.date1904 ?? '');
			if (name !== 'sheet' || listed.length >= 1000) return;
			const relation = Object.keys(about).find((key) => key.includes(':') && localName(key) === 'id');
			listed.push({ name: about.name ?? '', relation: relation ? about[relation] : '', hidden: /hidden/i.test(about.state ?? '') });
		},
		close() {},
		text() {}
	});
	const targets = new Map<string, string>();
	scanTags((await part('xl/_rels/workbook.xml.rels')) ?? '', {
		open(written, inside) {
			if (localName(written) !== 'Relationship') return;
			const { Id = '', Target = '' } = attributesOf(inside);
			targets.set(Id, Target);
		},
		close() {},
		text() {}
	});
	const shown = listed.filter((sheet) => !sheet.hidden);
	const shared = sharedWords((await part('xl/sharedStrings.xml')) ?? '');
	const styles = dateStyles((await part('xl/styles.xml')) ?? '');
	const tabs: Tab[] = [];
	for (const [index, sheet] of (shown.length ? shown : listed).slice(0, MOST_SHEETS).entries()) {
		const target = targets.get(sheet.relation) ?? (index === 0 ? 'worksheets/sheet1.xml' : '');
		const xml = target ? await part(target.startsWith('/') ? target.slice(1) : `xl/${target}`) : null;
		// A chart can have a tab of its own, with no cells in it.
		if (xml !== null && !/chartsheets\//.test(target)) tabs.push({ name: sheet.name || `Sheet ${index + 1}`, records: readCells(xml, shared, styles, from1904) });
	}
	if (tabs.length === 0) throw new Error('No sheet in this workbook could be read.');
	return { tabs, hidden: shown.length ? listed.length - shown.length : 0 };
}
