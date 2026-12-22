import { publicRecords } from './catalog.ts';
import type { CollectionRow } from './collections.ts';
import { all } from './db.ts';
import { publicFieldsOf } from './fields.ts';
import { publicLinksFor, type LinkedItem } from './links.ts';
import { dcmiType } from '../shared/describe.ts';
import { toDublinCore } from '../shared/dublin-core.js';
import { kindLabel } from '../shared/vocab.ts';

/** Every fully public record of a collection in Dublin Core. A private field, or a link to a closed item, never gets this far. */
export async function dublinCoreRows(db: D1Database, collection: CollectionRow, origin: string) {
	const [rows, own, more, subjects] = await Promise.all([
		publicRecords(db, collection.id),
		publicFieldsOf(db, collection.id),
		all<{ id: string; title_as_found: string; description: string; rights_holder: string; rights_note: string }>(
			db,
			"SELECT id, title_as_found, description, rights_holder, rights_note FROM item WHERE collection_id = ? AND status = 'published' AND record_access = 'public'",
			[collection.id]
		),
		all<{ item_id: string; subject: string }>(
			db,
			`SELECT item_subject.item_id, item_subject.subject FROM item_subject JOIN item ON item.id = item_subject.item_id
			 WHERE item.collection_id = ? AND item.status = 'published' AND item.record_access = 'public' ORDER BY item_subject.subject`,
			[collection.id]
		)
	]);
	const rest = new Map(more.map((row) => [row.id, row]));
	const words = new Map<string, string[]>();
	for (const { item_id, subject } of subjects) words.set(item_id, [...(words.get(item_id) ?? []), subject]);
	const links = new Map<string, LinkedItem[]>();
	for (let i = 0; i < rows.length; i += 1000) for (const [id, list] of await publicLinksFor(db, rows.slice(i, i + 1000).map((row) => row.id))) links.set(id, list);
	return rows.flatMap((row) => {
		const extra = rest.get(row.id);
		// It was closed between the two questions, so it is left out.
		if (!extra) return [];
		const formats = row.formats ? row.formats.split('; ') : [];
		return [
			toDublinCore(
				{ ...row, ...extra },
				{
					url: `${origin}/i/${row.accession}`,
					collection: collection.title,
					type: dcmiType(row.kind, formats) ?? undefined,
					kind: kindLabel(row.kind),
					subjects: words.get(row.id),
					formats,
					facts: own.byItem.get(row.id),
					links: links.get(row.id)?.map((link) => ({ dc: link.dc, url: `${origin}/i/${link.accession}` }))
				}
			)
		];
	});
}
