import { all } from './db.ts';
import { publicFiles } from './public-files.ts';
import { kindLabel, rightsLabel, rightsUri } from '../shared/vocab.ts';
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
	/** Subjects, joined with semicolons. */
	subjects?: string | null;
	/** Kinds of file anyone may open, and the small picture. Filled in by publicRecords. */
	formats?: string;
	thumb?: string;
}

const COLUMNS = `item.id, item.accession, item.title, item.summary, item.creator, item.publisher, item.date_text,
	item.kind, item.language, item.place, item.source, item.rights, item.local_id, item.series, item.updated_at, item.status,
	collection.slug, collection.title AS collection_title`;

export async function publicRecords(db: D1Database, collectionId: string) {
	const rows = await all<CatalogRow>(
		db,
		`SELECT ${COLUMNS}, (SELECT group_concat(subject, '; ') FROM item_subject WHERE item_id = item.id) AS subjects FROM item JOIN collection ON collection.id = item.collection_id
		 WHERE ${PUBLIC_RECORD} AND item.collection_id = ? ORDER BY item.accession LIMIT 50000`,
		[collectionId]
	);
	for (let i = 0; i < rows.length; i += 1000) {
		const group = rows.slice(i, i + 1000);
		const files = await publicFiles(db, group.map((row) => row.id));
		for (const row of group) {
			const open = files.get(row.id) ?? [];
			const thumb = open.find((file) => file.thumb);
			row.formats = [...new Set(open.filter((file) => !file.thumb).map((file) => file.mime))].join('; ');
			row.thumb = thumb ? `/file/${thumb.id}/${encodeURIComponent(thumb.name)}` : '';
		}
	}
	return rows;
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
	const head = ['identifier', 'title', 'description', 'creator', 'publisher', 'date', 'type', 'language', 'coverage', 'source', 'rights', 'url', 'subject', 'format', 'rights_uri', 'thumbnail', 'object_number', 'series', ...own.columns.map((column) => column.label)];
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
			row.subjects ?? '',
			row.formats ?? '',
			rightsUri(row.rights),
			row.thumb ? origin + row.thumb : '',
			row.local_id,
			row.series,
			...own.columns.map((column) => own.byItem.get(row.id)?.find((fact) => fact.key === column.key)?.value ?? '')
		]
			.map(csvCell)
			.join(',')
	);
	return [head.map((name) => (/^[a-z_]+$/.test(name) ? name : csvCell(name))).join(','), ...lines].join('\n') + '\n';
}
