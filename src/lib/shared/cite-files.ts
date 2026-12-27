import { exactDate } from './describe.ts';
import { kindLabel } from './vocab.ts';
import type { Citable } from './cite.ts';

/**
 * The same facts as cite.ts, as files that Zotero, EndNote, Mendeley, LaTeX and
 * word processors read. Names stay whole, because nobody has said which word is
 * the family name.
 */
export interface CiteSource extends Citable {
	summary: string;
	language: string;
	place: string;
	publisher: string;
	rights: string;
	credit: string;
}

/** For each kind: RIS, then the Citation Style Language. */
const TYPES: Record<string, [string, string]> = {
	photograph: ['FIGURE', 'graphic'],
	print: ['ART', 'graphic'],
	artwork: ['ART', 'graphic'],
	map: ['MAP', 'map'],
	book: ['BOOK', 'book'],
	article: ['GEN', 'article'],
	thesis: ['THES', 'thesis'],
	report: ['RPRT', 'report'],
	letter: ['PCOMM', 'personal_communication'],
	audio: ['SOUND', 'song'],
	video: ['VIDEO', 'motion_picture']
};
const typeOf = (kind: string) => TYPES[kind] ?? ['MANSCPT', 'document'];
/** A value in one of these files stands on one line. */
const line = (value: string) => value.replace(/\s+/g, ' ').trim();
const firstYear = (date: string) => exactDate(date)?.slice(0, 4) ?? '';

export function toRis(item: CiteSource): string {
	const exact = exactDate(item.date_text);
	const rows: [string, string][] = [
		['TY', typeOf(item.kind)[0]],
		['TI', item.title],
		['AU', item.creator],
		['PY', firstYear(item.date_text)],
		['DA', exact && !exact.includes('/') ? exact.replaceAll('-', '/') : ''],
		['PB', item.publisher],
		['CY', item.place],
		['AB', item.summary],
		['LA', item.language],
		['AN', item.accession],
		['CN', item.local_id ?? ''],
		['DB', item.collection === item.archive ? '' : item.collection],
		['DP', item.archive],
		['M3', kindLabel(item.kind)],
		['UR', item.url],
		['N1', !exact && item.date_text ? `Date as written: ${item.date_text}` : ''],
		['N1', `Credit: ${item.credit}`],
		['N1', `Rights: ${item.rights}`]
	];
	return `${rows.map(([tag, value]) => [tag, line(value)]).filter(([, value]) => value).map(([tag, value]) => `${tag}  - ${value}`).join('\r\n')}\r\nER  - \r\n`;
}

/** Characters that mean something to LaTeX are written out. */
const tex = (value: string) => line(value).replace(/[\\{}&%$#_^~]/g, (found) => ({ '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' })[found] ?? `\\${found}`);

export function toBibtex(item: CiteSource): string {
	const held = [item.local_id, item.accession, item.collection === item.archive ? '' : item.collection, item.archive].filter(Boolean).join(', ');
	const rows: [string, string][] = [
		// Two pairs of braces keep a title's capitals and a name's order.
		['title', `{${tex(item.title)}}`],
		['author', item.creator && `{${tex(item.creator)}}`],
		['year', tex(firstYear(item.date_text) || item.date_text)],
		['howpublished', tex(held)],
		['note', tex(`${kindLabel(item.kind)}. Credit: ${item.credit}`)],
		['language', tex(item.language)],
		// An address holds none of the characters that would break out of the braces.
		['url', item.url.replace(/[{}\\\s]/g, '')]
	];
	return `@misc{${item.accession.replace(/[^A-Za-z0-9-]/g, '')},\n${rows.filter(([, value]) => value).map(([key, value]) => `  ${key} = {${value}}`).join(',\n')}\n}\n`;
}

export function toCsl(item: CiteSource): Record<string, unknown> {
	const exact = exactDate(item.date_text);
	const parts = (date: string) => date.split('-').map(Number);
	return Object.fromEntries(
		Object.entries({
			id: item.accession,
			type: typeOf(item.kind)[1],
			title: line(item.title),
			author: item.creator && [{ literal: line(item.creator) }],
			issued: exact ? { 'date-parts': exact.split('/').map(parts) } : item.date_text && { literal: line(item.date_text) },
			abstract: line(item.summary),
			publisher: line(item.publisher),
			archive: item.archive,
			archive_location: [item.local_id, item.accession].filter(Boolean).join(', '),
			archive_collection: item.collection === item.archive ? '' : item.collection,
			genre: kindLabel(item.kind),
			language: item.language,
			URL: item.url,
			note: `Credit: ${line(item.credit)}. Rights: ${item.rights}`
		}).filter(([, value]) => value)
	);
}

export const CITE_FILES = [
	['ris', 'Zotero, EndNote, Mendeley (RIS)'],
	['bib', 'LaTeX (BibTeX)'],
	['json', 'Citation Style Language (JSON)']
] as const;
