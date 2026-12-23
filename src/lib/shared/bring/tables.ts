/**
 * Turns things that hold a table, or could be one, into rows of cells: web
 * pages, what is pasted from Word or Excel, Word files, and lists of records in
 * JSON or plain XML. The first row of each is the headings.
 */
import { attributesOf, attribute, element, elements, localName, scanTags, tidyLines, wordsIn, type XmlNode } from './xml.ts';

export interface Table {
	name: string;
	records: string[][];
	/** Set when the first row is a thing like the others, because nothing here has headings. */
	headless?: boolean;
}

const MOST_CELLS = 5_000_000;
const MOST_COLUMNS = 1000;
const MOST_TABLES = 50;
const TOO_LARGE = 'This file holds more than can be read at once. Export it in smaller parts.';

/** One record as headings and the values under each. */
export type Facts = Map<string, string[]>;

export function addFact(facts: Facts, heading: string, value: string | undefined) {
	const words = value?.trim();
	if (!words) return;
	const have = facts.get(heading);
	if (!have) facts.set(heading, [words]);
	else if (!have.includes(words)) have.push(words);
}

const LONG = /description|scope|note|abstract|history|text$/i;

/** Lays records out under every heading that any of them uses, in the order the headings first appear. */
export function fromFacts(name: string, list: Facts[]): Table {
	const headings = new Map<string, number>();
	for (const facts of list) for (const heading of facts.keys()) if (!headings.has(heading) && headings.size < MOST_COLUMNS) headings.set(heading, headings.size);
	if (headings.size * list.length > MOST_CELLS) throw new Error(TOO_LARGE);
	const rows = list.map((facts) => {
		const cells = new Array<string>(headings.size).fill('');
		for (const [heading, values] of facts) {
			const column = headings.get(heading);
			if (column !== undefined) cells[column] = values.join(LONG.test(heading) ? '\n\n' : '; ');
		}
		return cells;
	});
	return { name, records: [[...headings.keys()], ...rows] };
}

const BREAKS = new Set(['br', 'p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const span = (value: string | undefined, most: number) => Math.min(most, Math.max(1, Math.floor(Number(value)) || 1));

/** Every table of a web page, or of what a program put on the clipboard. A cell that spans rows counts for each of them. */
export function htmlTables(html: string): Table[] {
	interface Open {
		records: string[][];
		row: string[] | null;
		cell: string[] | null;
		across: number;
		down: number;
		/** Cells from rows above that reach into this one. */
		reach: Map<number, { left: number; value: string }>;
	}
	const done: Table[] = [];
	const stack: Open[] = [];
	let total = 0;
	const count = (more: number) => {
		total += more;
		if (total > MOST_CELLS) throw new Error(TOO_LARGE);
	};
	const fill = (open: Open) => {
		for (let reach = open.reach.get(open.row!.length); reach; reach = open.reach.get(open.row!.length)) {
			if (--reach.left <= 0) open.reach.delete(open.row!.length);
			open.row!.push(reach.value);
			count(1);
		}
	};
	const closeCell = (open: Open) => {
		if (!open.cell || !open.row) return;
		const value = tidyLines(open.cell.join(''));
		open.cell = null;
		fill(open);
		for (let i = 0; i < open.across && open.row.length < MOST_COLUMNS; i++) {
			if (open.down > 1) open.reach.set(open.row.length, { left: open.down - 1, value: i === 0 ? value : '' });
			open.row.push(i === 0 ? value : '');
			count(1);
		}
	};
	const closeRow = (open: Open) => {
		closeCell(open);
		if (!open.row) return;
		fill(open);
		open.row = null;
	};
	const closeTable = () => {
		const open = stack.pop();
		if (!open) return;
		closeRow(open);
		if (open.records.some((record) => record.some(Boolean)) && done.length < MOST_TABLES) done.push({ name: `Table ${done.length + 1}`, records: open.records });
	};
	scanTags(
		html,
		{
			open(name, inside, empty) {
				if (name === 'table') {
					if (stack.length >= 20) throw new Error(TOO_LARGE);
					if (!empty) stack.push({ records: [], row: null, cell: null, across: 1, down: 1, reach: new Map() });
					return;
				}
				const open = stack[stack.length - 1];
				if (!open) return;
				if (name === 'tr') {
					closeRow(open);
					count(1);
					open.row = [];
					open.records.push(open.row);
				} else if (name === 'td' || name === 'th') {
					closeCell(open);
					if (!open.row) {
						open.row = [];
						open.records.push(open.row);
					}
					const about = attributesOf(inside);
					open.across = span(about.colspan, MOST_COLUMNS);
					open.down = span(about.rowspan, 10_000);
					open.cell = [];
				} else if (BREAKS.has(name)) open.cell?.push('\n');
			},
			close(name) {
				const open = stack[stack.length - 1];
				if (!open) return;
				if (name === 'table') closeTable();
				else if (name === 'tr') closeRow(open);
				else if (name === 'td' || name === 'th') closeCell(open);
				else if (BREAKS.has(name)) open.cell?.push('\n');
			},
			text(words) {
				stack[stack.length - 1]?.cell?.push(words.replace(/\s+/g, ' '));
			}
		},
		true
	);
	while (stack.length) closeTable();
	return done;
}

/** The words of a web page without its tags. */
export function htmlWords(html: string): string {
	const parts: string[] = [];
	scanTags(html, { open: (name) => void (BREAKS.has(name) && parts.push('\n')), close: (name) => void (BREAKS.has(name) && parts.push('\n')), text: (words) => void parts.push(words.replace(/\s+/g, ' ')) }, true);
	return tidyLines(parts.join(''));
}

/** A list with one thing on each line. Numbers and dots that only mark the lines come off. */
export function linesTable(text: string, name: string): Table {
	const lines = text
		.split(/\r\n?|\n/)
		.map((line) => line.replace(/^\s*(?:[•·▪‣*–-]|\(?\d{1,4}[.)])\s+/, '').trim())
		.filter(Boolean);
	return { name, records: [['Title'], ...lines.map((line) => [line])] };
}

/** What a person pasted. Programs put the same thing on the clipboard twice, as a web page and as plain words. */
export function pasted(html: string, text: string): Table[] {
	const tables = /<table[\s>]/i.test(html) ? htmlTables(html).sort((a, b) => b.records.length - a.records.length) : [];
	if (tables.length) return tables;
	if (!text.trim()) return [];
	const lines = text.split(/\r\n?|\n/).filter((line) => line.trim());
	if (lines.filter((line) => line.includes('\t')).length > lines.length / 2) return [];
	return [linesTable(text, 'What you pasted')];
}

/** The tables of a Word file or, when it has none, its lines. */
export function wordTables(xml: string): Table[] {
	const tables: Table[] = [];
	const stack: { records: string[][]; cell: string[] | null }[] = [];
	const lines: string[] = [];
	let line = '';
	let taking = false;
	let total = 0;
	scanTags(xml, {
		open(written, _inside, empty) {
			const name = localName(written);
			const open = stack[stack.length - 1];
			if (name === 'tbl' && !empty) {
				if (stack.length >= 20) throw new Error(TOO_LARGE);
				stack.push({ records: [], cell: null });
			} else if (name === 'tr') open?.records.push([]);
			else if (name === 'tc' && open) open.cell = [];
			else if (name === 't') taking = !empty;
			else if (name === 'tab' || name === 'br') (open?.cell ? open.cell.push(name === 'br' ? '\n' : ' ') : (line += ' '));
		},
		close(written) {
			const name = localName(written);
			const open = stack[stack.length - 1];
			if (name === 't') taking = false;
			else if (name === 'p') {
				if (open?.cell) open.cell.push('\n');
				else if (!open) {
					if (line.trim()) lines.push(line.trim());
					line = '';
				}
			} else if (name === 'tc' && open?.cell) {
				if (++total > MOST_CELLS) throw new Error(TOO_LARGE);
				open.records[open.records.length - 1]?.push(tidyLines(open.cell.join('')));
				open.cell = null;
			} else if (name === 'tbl' && open) {
				stack.pop();
				if (open.records.length > 1 && tables.length < MOST_TABLES) tables.push({ name: `Table ${tables.length + 1}`, records: open.records });
			}
		},
		text(words) {
			if (!taking) return;
			const open = stack[stack.length - 1];
			if (open?.cell) open.cell.push(words);
			else line += words;
		}
	});
	return tables.length ? tables : lines.length ? [linesTable(lines.join('\n'), 'The lines of the document')] : [];
}

/** A workbook saved by Excel 2003 as one XML file. Some programs still call this an Excel file. */
export function oldExcelXml(root: XmlNode): Table[] {
	return elements(root, 'Worksheet').map((sheet, index) => {
		const records: string[][] = [];
		for (const row of elements(element(sheet, 'Table') ?? sheet, 'Row')) {
			const number = Number(attribute(row, 'Index')) || records.length + 1;
			if (number > 1_048_576) throw new Error(TOO_LARGE);
			while (records.length < number - 1) records.push([]);
			const cells: string[] = [];
			for (const cell of elements(row, 'Cell')) {
				const column = Number(attribute(cell, 'Index')) || cells.length + 1;
				if (column > MOST_COLUMNS) continue;
				while (cells.length < column - 1) cells.push('');
				const data = element(cell, 'Data');
				const words = data ? wordsIn(data) : '';
				cells.push(data && attribute(data, 'Type') === 'DateTime' ? words.replace(/T00:00:00(\.0+)?$/, '') : words);
			}
			records.push(cells);
		}
		return { name: attribute(sheet, 'Name') || `Sheet ${index + 1}`, records };
	});
}

const isLeaf = (node: XmlNode) => node.children.every((child) => typeof child === 'string');

/** What FoxPro writes in a box for a number that nobody filled in. PastPerfect 5 is made with it. */
const NOUGHT = /^0\.0+$/;

/** One record of plain XML. A part inside a part is named after both, unless the outer one is only a wrapper. */
function flat(node: XmlNode, facts: Facts, before = '', deep = 0, noughts = false) {
	if (deep === 0) for (const key in node.attributes) if (!key.startsWith('xmlns') && !key.includes(':')) addFact(facts, key, node.attributes[key]);
	for (const child of elements(node)) {
		const heading = before && before !== child.name ? `${before} ${child.name}` : child.name;
		if (isLeaf(child)) {
			const words = tidyLines(child.children.join(''));
			if (!noughts || !NOUGHT.test(words)) addFact(facts, heading, words);
		}
		else if (deep >= 6) addFact(facts, heading, wordsIn(child));
		else {
			const inner = elements(child);
			flat(child, facts, inner.every((one) => one.name === inner[0].name) ? before : heading, deep + 1, noughts);
		}
	}
}

const isRow = (node: XmlNode) => elements(node).filter(isLeaf).length >= 2;

/**
 * FileMaker's own XML. The names of the fields come first, and the rows after
 * hold only values, in the same order: https://help.claris.com/en/pro-help/content/xml-format.html
 */
export function fileMakerXml(root: XmlNode): Table {
	const headings = elements(element(root, 'METADATA') ?? root, 'FIELD').map((field) => attribute(field, 'NAME').replace('::', ' '));
	const rows = elements(element(root, 'RESULTSET') ?? root, 'ROW').map((row) => elements(row, 'COL').map((column) => elements(column, 'DATA').map((data) => wordsIn(data)).filter(Boolean).join('; ')));
	if (headings.length > MOST_COLUMNS || headings.length * rows.length > MOST_CELLS) throw new Error(TOO_LARGE);
	return { name: attribute(element(root, 'DATABASE') ?? root, 'NAME').replace(/\.fmp12$|\.fp7$/i, '') || 'Records', records: [headings, ...rows] };
}

/**
 * XML that is only rows with names, as many databases write. Records are the
 * elements that come again and again with simple parts inside. Each kind of
 * record is a table of its own, and the parts of a record are not records.
 */
export function plainXml(root: XmlNode): Table[] {
	const found = new Map<string, { name: string; nodes: XmlNode[] }>();
	const keep = (parent: XmlNode, name: string, nodes: XmlNode[]) => {
		const key = `${parent.name} ${name}`;
		const group = found.get(key);
		if (!group) found.set(key, { name, nodes: [...nodes] });
		else for (const node of nodes) group.nodes.push(node);
	};
	const look = (parent: XmlNode): boolean => {
		let any = false;
		for (const [name, nodes] of Map.groupBy(elements(parent), (child) => child.name)) {
			const rows = nodes.filter(isRow);
			if (nodes.length > 1 && rows.length > nodes.length / 2) {
				keep(parent, name, nodes);
				any = true;
				continue;
			}
			let inside = false;
			for (const node of nodes) inside = look(node) || inside;
			if (!inside && rows.length) keep(parent, name, rows);
			any ||= inside || rows.length > 0;
		}
		return any;
	};
	// A file with only one record in it, such as the facts kept beside a film at the Internet Archive.
	if (!look(root) && isRow(root)) found.set(root.name, { name: root.name, nodes: [root] });
	const noughts = root.name === 'VFPData';
	return [...found.values()]
		.sort((a, b) => b.nodes.length - a.nodes.length)
		.slice(0, MOST_TABLES)
		.map(({ name, nodes }) =>
			fromFacts(
				name,
				nodes.map((node) => {
					const facts: Facts = new Map();
					flat(node, facts, '', 0, noughts);
					return facts;
				})
			)
		);
}

type Json = null | string | number | boolean | Json[] | { [key: string]: Json };
const isRecord = (value: Json | undefined): value is { [key: string]: Json } => typeof value === 'object' && value !== null && !Array.isArray(value);

const short = (value: Json): string => {
	if (value === null || typeof value === 'object') return '';
	return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
};

const NAMES = ['@value', 'o:label', 'display_title', 'displayDate', 'title', 'name', 'label', 'value', 'filename', 'url', '@id'];
/** The Smithsonian and others write { "label": "Object Name", "content": "Barrel" }. */
const isLabelled = (value: { [key: string]: Json }) => typeof value.label === 'string' && value.label !== '' && (typeof value.content === 'string' || typeof value.content === 'number');

function plainFacts(record: { [key: string]: Json }, facts: Facts, before = '', deep = 0) {
	for (const [key, value] of Object.entries(record)) {
		const heading = before ? `${before} ${key}` : key;
		if (Array.isArray(value)) {
			for (const one of value.slice(0, 1000)) {
				if (isRecord(one) && isLabelled(one)) addFact(facts, String(one.label), short(one.content));
				else if (isRecord(one)) addFact(facts, heading, short(one[NAMES.find((name) => short(one[name] ?? null)) ?? ''] ?? null));
				else addFact(facts, heading, short(one));
			}
		} else if (isRecord(value)) {
			if (isLabelled(value)) addFact(facts, String(value.label), short(value.content));
			else if (deep < 4) plainFacts(value, facts, key === 'fields' ? before : heading, deep + 1);
		} else addFact(facts, heading, short(value));
	}
}

const sentence = (words: string) => words[0].toUpperCase() + words.slice(1);

/** "isPartOf" and "StillImage" as a person would write them. */
export const spaced = (name: string) => sentence(name.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).replace(/^\w/, (letter) => letter.toLowerCase()) || name);

/** An item of Omeka S: each term has a list of values, and each value says whether visitors may see it. */
function omekaS(record: { [key: string]: Json }): Facts {
	const facts: Facts = new Map();
	for (const [key, values] of Object.entries(record)) {
		if (!Array.isArray(values) || !/^[a-z][\w-]*:/i.test(key) || key.startsWith('o:')) continue;
		for (const value of values) {
			if (!isRecord(value)) continue;
			const words = short(value['@value'] ?? null) || short(value['o:label'] ?? null) || short(value.display_title ?? null) || short(value['@id'] ?? null);
			const label = short(value.property_label ?? null) || spaced(localName(key));
			const heading = /^dc(terms)?:/.test(key) ? label : `${label} (${key.slice(0, key.indexOf(':'))})`;
			addFact(facts, value.is_public === false ? `${heading}, not public in Omeka` : heading, words);
		}
	}
	if (!facts.has('Title')) addFact(facts, 'Title', short(record['o:title'] ?? null));
	const types = (Array.isArray(record['@type']) ? record['@type'] : [record['@type'] ?? null]).map(short).filter((type) => type && !type.startsWith('o:'));
	if (!facts.has('Type')) for (const type of types) addFact(facts, 'Type', spaced(localName(type)));
	for (const media of Array.isArray(record['o:media']) ? record['o:media'] : []) {
		if (isRecord(media)) addFact(facts, 'File names', short(media['o:source'] ?? null) || short(media['o:filename'] ?? null));
	}
	if (!facts.has('Identifier')) addFact(facts, 'Omeka number', short(record['o:id'] ?? null));
	return facts;
}

/** An item from the older Omeka, now called Classic. */
function omekaClassic(record: { [key: string]: Json }): Facts {
	const facts: Facts = new Map();
	for (const one of record.element_texts as Json[]) {
		if (!isRecord(one)) continue;
		const text = short(one.text ?? null);
		const name = isRecord(one.element) ? short(one.element.name ?? null) : '';
		if (name) addFact(facts, name, one.html === true ? htmlWords(text) : text);
	}
	for (const tag of Array.isArray(record.tags) ? record.tags : []) if (isRecord(tag)) addFact(facts, 'Tags', short(tag.name ?? null));
	if (isRecord(record.item_type) && !facts.has('Type')) addFact(facts, 'Type', short(record.item_type.name ?? null));
	if (!facts.has('Identifier')) addFact(facts, 'Omeka number', short(record.id ?? null));
	return facts;
}

/** One record on each line, with nothing around them. A last line that was cut short is left out, and said. */
function jsonLines(text: string): { whole: Json; cut: boolean } {
	const lines = text.split(/\r?\n/).filter((line) => line.trim());
	if (lines.length < 2 || !lines.every((line) => line.startsWith('{'))) throw new Error('Not a list of records.');
	const records = lines.slice(0, -1).map((line) => JSON.parse(line) as Json);
	try {
		return { whole: [...records, JSON.parse(lines[lines.length - 1]) as Json], cut: false };
	} catch {
		return { whole: records, cut: true };
	}
}

/** The longest list of records in a file, however far in it is. */
function longest(value: Json, deep = 0): Json[] {
	if (Array.isArray(value)) return value.some(isRecord) ? value : [];
	if (!isRecord(value) || deep > 4) return [];
	return Object.values(value).reduce<Json[]>((most, one) => {
		const list = longest(one, deep + 1);
		return list.length > most.length ? list : most;
	}, []);
}

export function jsonTables(text: string): { tables: Table[]; from: 'omeka-s' | 'omeka' | ''; cut?: boolean } {
	let whole: Json;
	let cut = false;
	try {
		whole = JSON.parse(text) as Json;
	} catch {
		({ whole, cut } = jsonLines(text));
	}
	let list: Json[] = [];
	if (Array.isArray(whole)) list = whole;
	else if (isRecord(whole)) {
		if (Array.isArray(whole.element_texts) || Array.isArray(whole['@type']) || typeof whole['o:id'] === 'number') list = [whole];
		// Many programs put the list one step in, under a name such as "items" or "records".
		else list = longest(whole);
	}
	const records = list.filter(isRecord);
	if (records.some((record) => Array.isArray(record.element_texts))) return { tables: [fromFacts('Items', records.filter((record) => Array.isArray(record.element_texts)).map(omekaClassic))], from: 'omeka' };
	if (records.some((record) => record['o:id'] !== undefined && Object.keys(record).some((key) => key.startsWith('dcterms:') || key === 'o:title'))) return { tables: [fromFacts('Items', records.map(omekaS))], from: 'omeka-s' };
	if (records.length === 0) return { tables: [], from: '' };
	const table = fromFacts(
		'Records',
		records.map((record) => {
			const facts: Facts = new Map();
			plainFacts(record, facts);
			return new Map([...facts].map(([heading, values]) => [spaced(heading), values]));
		})
	);
	return { tables: [table], from: '', cut };
}
