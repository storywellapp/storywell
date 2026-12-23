/**
 * Lists that are not one plain row for each thing, though they look like it.
 * Archives programs put boxes, folders and what is in them in one table, with a
 * column that says what is inside what. DSpace gives a column for each language.
 * Each is turned into ordinary rows here, before anyone chooses where the columns go.
 */
import type { Sheet, SheetRow } from '../csv.ts';

const plain = (heading: string) => heading.toLowerCase().replace(/[^a-z]/g, '');
const GROUP = /^(fonds|sub-?fonds|collection|record ?group|sub-?group|series|sub-?series|class)$/i;

/** Titles of everything a row is inside of, and which rows only hold others. */
function nested(sheet: Sheet, title: number, level: number, parents: (number | undefined)[]): Sheet {
	const holds = new Set(parents.filter((parent): parent is number => parent !== undefined));
	const isGroup = sheet.rows.map((row, index) => holds.has(index) && GROUP.test((row.cells[level] ?? '').trim()));
	const groups = isGroup.filter(Boolean).length;
	if (!holds.size) return sheet;
	const path = (index: number) => {
		const above: string[] = [];
		const met = new Set([index]);
		for (let at = parents[index]; at !== undefined && !met.has(at); at = parents[at]) {
			met.add(at);
			const name = (sheet.rows[at].cells[title] ?? '').trim();
			if (name) above.unshift(name);
		}
		return above.join(' / ');
	};
	const rows: SheetRow[] = sheet.rows.map((row, index) => ({ ...row, cells: [...sheet.headings.map((_, i) => row.cells[i] ?? ''), path(index)] })).filter((_, index) => !isGroup[index]);
	const note = groups ? [`${groups === 1 ? 'One series or collection' : `${groups.toLocaleString('en-US')} series and collections`} became the Series of what ${groups === 1 ? 'it holds' : 'they hold'}. What is written about ${groups === 1 ? 'it' : 'them'} as a whole does not come in, so keep this file.`] : [];
	return { headings: [...sheet.headings, sheet.headings.some((heading) => plain(heading) === 'series') ? 'Series, album or box' : 'Series'], rows, notes: [...sheet.notes, ...note] };
}

/** AtoM puts | between values, and NULL where one of several is missing. */
const withoutBars = (sheet: Sheet): Sheet => ({
	...sheet,
	rows: sheet.rows.map((row) => ({ ...row, cells: row.cells.map((cell) => (/\||^NULL$/.test(cell) ? cell.split('|').map((words) => words.trim()).filter((words) => words && words !== 'NULL').join('; ') : cell)) }))
});

/** AtoM: legacyId is the number of a row, and parentId the number of what it is in. */
function atom(sheet: Sheet, at: Map<string, number>): Sheet {
	const own = at.get('legacyid')!;
	const parent = at.get('parentid')!;
	const byId = new Map(sheet.rows.map((row, index) => [(row.cells[own] ?? '').trim(), index]));
	const out = nested(sheet, at.get('title')!, at.get('levelofdescription')!, sheet.rows.map((row) => ((row.cells[parent] ?? '').trim() ? byId.get(row.cells[parent].trim()) : undefined)));
	// Here "culture" is the language the description is written in, and the two numbers have done their work.
	const drop = new Set([own, parent, at.get('culture'), at.get('qubitparentslug')]);
	return { ...out, headings: out.headings.filter((_, i) => !drop.has(i)), rows: out.rows.map((row) => ({ ...row, cells: row.cells.filter((_, i) => !drop.has(i)) })) };
}

/** ArchivesSpace's sheet for bringing in many things: a number says how deep each row is, and the row above that is less deep holds it. */
function byDepth(sheet: Sheet, title: number, level: number, depth: number): Sheet {
	const open: { index: number; depth: number }[] = [];
	return nested(sheet, title, level, sheet.rows.map((row, index) => {
		const deep = Number((row.cells[depth] ?? '').trim()) || 0;
		if (!deep) return undefined;
		while (open.length && open[open.length - 1].depth >= deep) open.pop();
		const above = open[open.length - 1]?.index;
		open.push({ index, depth: deep });
		return above;
	}));
}

const BY_LANGUAGE = /^([a-z]+(?:\.[a-z]+){1,3})(?:\[[a-z_-]{0,12}\])?$/i;

/** DSpace writes dc.title, dc.title[] and dc.title[en_US], and || between values. */
function dspace(sheet: Sheet): Sheet {
	const into = new Map<string, number[]>();
	sheet.headings.forEach((heading, index) => {
		const name = heading.replace(/ \(\d+\)$/, '').match(BY_LANGUAGE)?.[1] ?? heading;
		into.set(name, [...(into.get(name) ?? []), index]);
	});
	const groups = [...into];
	return {
		...sheet,
		headings: groups.map(([name]) => name),
		rows: sheet.rows.map((row) => ({ ...row, cells: groups.map(([, columns]) => [...new Set(columns.flatMap((index) => (row.cells[index] ?? '').split('||')).map((words) => words.trim()).filter(Boolean))].join('; ')) }))
	};
}

/** The same sheet in ordinary rows, or as it is when it already is one. */
export function straighten(sheet: Sheet): Sheet {
	const at = new Map<string, number>();
	sheet.headings.forEach((heading, index) => at.has(plain(heading)) || at.set(plain(heading), index));
	if (at.has('legacyid') && at.has('parentid') && at.has('title') && at.has('levelofdescription')) return atom(withoutBars(sheet), at);
	if (at.has('eventactors') && at.has('eventtypes')) return withoutBars(sheet);
	const starting = (words: string) => [...at].find(([name]) => name.startsWith(words))?.[1];
	const depth = starting('hierarchicalrelationship') ?? at.get('hierarchy');
	const level = starting('descriptionlevel') ?? at.get('level');
	const title = starting('title');
	if (depth !== undefined && level !== undefined && title !== undefined) return byDepth(sheet, title, level, depth);
	if (sheet.headings.filter((heading) => /^(dc|dcterms)\.[a-z.]+(\[[a-z_-]*\])?$/i.test(heading)).length >= 2) return dspace(sheet);
	return sheet;
}
