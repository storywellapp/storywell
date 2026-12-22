import { all, one } from './db.ts';
import { dcmiType, kindLabel, rightsLabel, rightsUri } from '../shared/vocab.ts';
import type { OwnFact } from './fields.ts';

/** Only fully public, published records ever appear in machine-readable feeds. */
export const PUBLIC_RECORD = `item.status = 'published' AND item.record_access = 'public'`;

export interface CatalogRow {
	id: string;
	accession: string;
	title: string;
	summary: string;
	creator: string;
	publisher: string;
	date_text: string;
	kind: string;
	language: string;
	place: string;
	source: string;
	rights: string;
	local_id: string;
	series: string;
	updated_at: number;
	status: string;
	slug: string;
	collection_title: string;
}

const COLUMNS = `item.id, item.accession, item.title, item.summary, item.creator, item.publisher, item.date_text,
	item.kind, item.language, item.place, item.source, item.rights, item.local_id, item.series, item.updated_at, item.status,
	collection.slug, collection.title AS collection_title`;

export function publicRecords(db: D1Database, collectionId: string) {
	return all<CatalogRow>(
		db,
		`SELECT ${COLUMNS} FROM item JOIN collection ON collection.id = item.collection_id
		 WHERE ${PUBLIC_RECORD} AND item.collection_id = ? ORDER BY item.accession LIMIT 50000`,
		[collectionId]
	);
}

export async function subjectsFor(db: D1Database, itemId: string) {
	return (await all<{ subject: string }>(db, 'SELECT subject FROM item_subject WHERE item_id = ?', [itemId])).map((s) => s.subject);
}

export const xml = (value: string) =>
	value
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');

export const csvCell = (value: string) => {
	// A leading =, + , - or @ runs as a formula when a spreadsheet opens the file.
	const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
	return `"${safe.replaceAll('"', '""')}"`;
};

/** `own` holds an organization's own fields. It must come from `publicFieldsOf`. */
export function toCsv(
	rows: CatalogRow[],
	origin: string,
	own: { columns: { key: string; label: string }[]; byItem: Map<string, OwnFact[]> } = { columns: [], byItem: new Map() }
): string {
	const head = ['identifier', 'title', 'description', 'creator', 'publisher', 'date', 'type', 'language', 'coverage', 'source', 'rights', 'url', 'object_number', 'series', ...own.columns.map((column) => column.label)];
	const lines = rows.map((row) =>
		[
			row.accession,
			row.title,
			row.summary,
			row.creator,
			row.publisher,
			row.date_text,
			kindLabel(row.kind),
			row.language,
			row.place,
			row.source,
			rightsLabel(row.rights),
			`${origin}/i/${row.accession}`,
			row.local_id,
			row.series,
			...own.columns.map((column) => own.byItem.get(row.id)?.find((fact) => fact.key === column.key)?.value ?? '')
		]
			.map(csvCell)
			.join(',')
	);
	return [head.map((name) => (/^[a-z_]+$/.test(name) ? name : csvCell(name))).join(','), ...lines].join('\n') + '\n';
}

/** `own` must come from `publicFields`, which never returns a private field. */
export function dublinCore(row: CatalogRow, subjects: string[], origin: string, own: OwnFact[] = []): string {
	const field = (name: string, value: string) => (value ? `<dc:${name}>${xml(value)}</dc:${name}>` : '');
	return [
		'<oai_dc:dc xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/oai_dc/ http://www.openarchives.org/OAI/2.0/oai_dc.xsd">',
		field('title', row.title),
		field('creator', row.creator),
		...subjects.map((subject) => field('subject', subject)),
		field('description', row.summary),
		// Dublin Core has a place for the first two. The rest keep their own names.
		...own.map((fact) =>
			['medium', 'dimensions'].includes(fact.key) ? field('format', fact.value) : field('description', `${fact.label}: ${fact.value}`)
		),
		field('publisher', row.publisher),
		field('date', row.date_text),
		field('type', kindLabel(row.kind)),
		field('type', dcmiType(row.kind) ?? ''),
		field('identifier', `${origin}/i/${row.accession}`),
		field('identifier', row.local_id),
		field('relation', row.series),
		field('source', row.source),
		field('language', row.language),
		field('coverage', row.place),
		field('rights', rightsUri(row.rights)),
		'</oai_dc:dc>'
	].join('');
}

export async function collectionForSet(db: D1Database, slug: string) {
	return one<{ id: string }>(db, 'SELECT id FROM collection WHERE slug = ? AND listed = 1', [slug]);
}
