/**
 * Reads spreadsheets saved as CSV or TSV the way museums and offices really
 * save them: any common separator, quotes, line breaks inside a cell, old
 * Windows or Mac letters, a title above the headings, blank rows, and the same
 * heading used twice. Works in the browser and in Node, with no dependencies.
 */

export type Letters = 'utf-8' | 'utf-16' | 'windows-1252' | 'macintosh';

export interface SheetRow {
	/** The row number a person sees in Excel, counting the headings as a row. */
	n: number;
	cells: string[];
	/** The files this row is about, when the list was made from a folder of files and not by a person. */
	files?: string[];
}

export interface Sheet {
	headings: string[];
	rows: SheetRow[];
	/** Things worth telling the person about how the file was read. */
	notes: string[];
}

/** Node reads Windows text as Latin-1, without its curly quotes and dashes. Browsers do not, and this changes nothing there. */
const WINDOWS = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const windows = (text: string) => text.replace(/[\u0080-\u009f]/g, (letter) => WINDOWS[letter.charCodeAt(0) - 128]);

/** Turns bytes into text. Without a mark that says otherwise, tries UTF-8 and then Windows. */
export function readLetters(bytes: Uint8Array, forced?: Letters): { text: string; letters: Letters } {
	if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), letters: 'utf-16' };
	if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), letters: 'utf-16' };
	// Text with an empty byte beside every letter is the same thing without its mark.
	const start = bytes.subarray(0, 400);
	const empty = [0, 1].map((side) => start.filter((byte, index) => index % 2 === side && byte === 0).length);
	if (start.length > 7 && Math.max(...empty) > start.length * 0.35 && Math.min(...empty) < start.length * 0.05) {
		return { text: new TextDecoder(empty[1] > empty[0] ? 'utf-16le' : 'utf-16be').decode(bytes), letters: 'utf-16' };
	}
	if (forced && forced !== 'utf-8') {
		const text = new TextDecoder(forced).decode(bytes);
		return { text: forced === 'windows-1252' ? windows(text) : text, letters: forced };
	}
	try {
		return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), letters: 'utf-8' };
	} catch {
		return { text: windows(new TextDecoder('windows-1252').decode(bytes)), letters: 'windows-1252' };
	}
}

/** Splits text into rows of cells. A quote that never closes is reported, because it swallows the rest. */
export function parseCells(text: string, separator: string, limit = Infinity): { records: string[][]; unclosed: boolean } {
	const records: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let at = 0;
	let unclosed = false;
	const end = text.length;
	const closeRow = () => {
		row.push(cell);
		records.push(row);
		row = [];
		cell = '';
	};
	while (at < end) {
		// A quote only opens a quoted cell at the very start of the cell.
		if (text[at] === '"' && cell === '') {
			const opened = at;
			at++;
			for (;;) {
				const quote = text.indexOf('"', at);
				if (quote === -1) {
					cell += text.slice(at);
					at = end;
					unclosed = true;
					break;
				}
				cell += text.slice(at, quote);
				if (text[quote + 1] === '"') {
					cell += '"';
					at = quote + 2;
					continue;
				}
				at = quote + 1;
				break;
			}
			// "Big House" quilt: more words follow, so the quotation marks are part of the cell.
			if (at < end && text[at] !== separator && text[at] !== '\n' && text[at] !== '\r') cell = text.slice(opened, at);
		}
		let stop = at;
		while (stop < end && text[stop] !== separator && text[stop] !== '\n' && text[stop] !== '\r') stop++;
		cell += text.slice(at, stop);
		at = stop;
		if (at >= end) break;
		if (text[at] === separator) {
			row.push(cell);
			cell = '';
			at++;
			// A separator at the very end still leaves one more, empty, cell.
			continue;
		}
		if (text[at] === '\r' && text[at + 1] === '\n') at++;
		at++;
		closeRow();
		if (records.length >= limit) return { records, unclosed };
	}
	if (cell !== '' || row.length > 0) closeRow();
	return { records, unclosed };
}

/** The separator that splits the first rows into the most columns, most evenly. */
export function guessSeparator(text: string): string {
	let best = ',';
	let bestScore = 0;
	for (const separator of [',', ';', '\t', '|']) {
		const counts = parseCells(text.slice(0, 200_000), separator, 25)
			.records.filter((record) => record.some((cell) => cell.trim()))
			.map((record) => record.length);
		if (counts.length === 0) continue;
		const widths = new Map<number, number>();
		for (const count of counts) widths.set(count, (widths.get(count) ?? 0) + 1);
		const [width, times] = [...widths].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
		if (width < 2) continue;
		const score = (times / counts.length) * 100 + Math.min(width, 50);
		if (score > bestScore) {
			bestScore = score;
			best = separator;
		}
	}
	return best;
}

export function columnLetter(index: number): string {
	let name = '';
	for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
	return name;
}

const filled = (cells: string[]) => cells.filter((cell) => cell.trim() !== '').length;

/**
 * Finds the headings, gives every column its own name, and drops blank rows.
 * With `headed` off, the first row is a thing like the rest, and the columns
 * are named by their letters.
 */
export function toSheet(records: string[][], headed = true): Sheet {
	const notes: string[] = [];
	let first = records.findIndex((record) => filled(record) > 0);
	if (first === -1) return { headings: [], rows: [], notes };
	if (!headed) {
		records = [[], ...records.slice(first)];
		const { headings, rows, notes: said } = named(records, 0);
		return { headings, rows: rows.map((row) => ({ ...row, n: row.n + first - 1 })), notes: said };
	}
	// Many sheets start with a title such as "Collection inventory, 2019" above the headings.
	// ArchivesSpace's own sheet has a row of codes, which it asks people not to touch, and the names for people under it.
	const codes = records.slice(first, first + 8).findIndex((record) => /^archivesspace field code/i.test((record[0] ?? '').trim()));
	if (codes !== -1) first += codes + (/^field name/i.test((records[first + codes + 1]?.[0] ?? '').trim()) ? 1 : 0);
	const widest = Math.max(...records.slice(first, first + 30).map(filled));
	const start = first;
	while (codes === -1 && widest >= 3 && filled(records[first]) === 1 && first + 1 < records.length) {
		const next = records.findIndex((record, index) => index > first && filled(record) > 0);
		if (next === -1) break;
		first = next;
	}
	if (first > start) {
		notes.push(
			first - start === 1
				? `Row ${start + 1} was left out because it looks like a title above the headings.`
				: `Rows ${start + 1} to ${first} were left out because they look like a title above the headings.`
		);
	}
	const sheet = named(records, first);
	return { ...sheet, notes: [...notes, ...sheet.notes] };
}

function named(records: string[][], first: number): Sheet {
	const notes: string[] = [];
	const body = records.slice(first + 1).map((cells, index) => ({ n: first + index + 2, cells }));
	const rows = body.filter((row) => filled(row.cells) > 0);
	const blank = body.length - rows.length;
	if (blank > 0) notes.push(blank === 1 ? 'One blank row was skipped.' : `${blank} blank rows were skipped.`);

	const width = rows.reduce((most, row) => Math.max(most, row.cells.length), records[first].length);
	const used = new Array<boolean>(width).fill(false);
	for (const row of rows) for (let c = 0; c < row.cells.length; c++) if (!used[c] && row.cells[c].trim()) used[c] = true;

	const seen = new Map<string, number>();
	const headings: string[] = [];
	const keep: number[] = [];
	let repeated = 0;
	for (let c = 0; c < width; c++) {
		const given = (records[first][c] ?? '').replace(/\s+/g, ' ').trim();
		if (!given && !used[c]) continue;
		const base = given || `Column ${columnLetter(c)}`;
		const count = (seen.get(base.toLowerCase()) ?? 0) + 1;
		seen.set(base.toLowerCase(), count);
		if (count > 1) repeated++;
		headings.push(count > 1 ? `${base} (${count})` : base);
		keep.push(c);
	}
	if (repeated > 0) notes.push('Some headings are used more than once. The later ones have a number after them here.');
	return { headings, rows: rows.map(({ n, cells }) => ({ n, cells: keep.map((c) => cells[c] ?? '') })), notes };
}

export function readCsv(bytes: Uint8Array, forced?: Letters, headed = true): Sheet & { letters: Letters; separator: string } {
	const read = readLetters(bytes, forced);
	return { ...readText(read.text, headed), letters: read.letters };
}

export function readText(whole: string, headed = true): Sheet & { separator: string } {
	let text = whole.replace(/^\uFEFF/, '');
	// Excel sometimes writes the separator it used on a line of its own.
	const declared = text.match(/^"?sep=(.)"?\r?\n/i);
	if (declared) text = text.slice(declared[0].length);
	const separator = declared?.[1] ?? guessSeparator(text);
	const { records, unclosed } = parseCells(text, separator);
	const sheet = toSheet(records, headed);
	if (declared) for (const row of sheet.rows) row.n += 1;
	if (unclosed) {
		sheet.notes.push(
			'A quotation mark opens a cell and never closes, so the end of the sheet may have run together. Check the last row, or save the sheet again from your spreadsheet program.'
		);
	}
	return { ...sheet, separator };
}

/**
 * A cell as people meant it. Exports put an apostrophe before =, +, - and @ so
 * that a spreadsheet does not run them as formulas; it comes off again here.
 */
export function cleanCell(value: string): string {
	return value
		.replace(/\r\n?/g, '\n')
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
		.replace(/\u00a0/g, ' ')
		.trim()
		.replace(/^'(?=[=+\-@])/, '');
}
