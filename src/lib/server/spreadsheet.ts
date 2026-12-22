import { all } from './db.ts';
import { csvCell } from './catalog.ts';
import type { ItemRow } from './items.ts';
import { TARGETS } from '../shared/import.ts';
import { ACCESS_LABEL, kindLabel, rightsLabel } from '../shared/vocab.ts';

const STATE: Record<string, string> = { draft: 'Draft', review: 'In review', published: 'Published' };
const PAGE = 500;

/**
 * Everything stewards know about a collection, as a sheet that /desk/import can
 * read back. It holds private fields and drafts, so it is for stewards only and
 * has nothing to do with the public catalog.csv. Withdrawn items are left out:
 * taking something down should not leave its title in new copies.
 */
export function collectionSpreadsheet(db: D1Database, collectionId: string): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	const columns = TARGETS.filter(([key]) => !['accession', 'subjects', 'file'].includes(key));
	const taken = new Set([...TARGETS.map(([, label]) => label.toLowerCase()), 'storywell number', 'object number']);
	let after = '';
	let fields: { id: string; label: string }[] = [];
	return new ReadableStream({
		async start(controller) {
			fields = await all(db, 'SELECT id, label FROM field WHERE collection_id = ? ORDER BY sort, label', [collectionId]);
			const head = [
				'Storywell number',
				...columns.map(([, label]) => label),
				'Subjects',
				...fields.map((field) => (taken.has(field.label.toLowerCase()) ? `${field.label} (your own field)` : field.label)),
				'State',
				'Who can see it',
				'Who can open the files',
				'Files in Storywell'
			];
			// Excel needs this mark to read accented letters.
			controller.enqueue(encoder.encode('\uFEFF' + head.map(csvCell).join(',') + '\r\n'));
		},
		async pull(controller) {
			const items = await all<ItemRow & { subjects: string | null; files: string | null; own: string | null }>(
				db,
				`SELECT item.*,
					(SELECT group_concat(subject, '; ') FROM item_subject WHERE item_subject.item_id = item.id) AS subjects,
					(SELECT group_concat(name, '; ') FROM (SELECT name FROM file WHERE file.item_id = item.id AND file.role = 'original' ORDER BY sort)) AS files,
					(SELECT json_group_object(field_id, value) FROM item_field WHERE item_field.item_id = item.id) AS own
				 FROM item WHERE item.collection_id = ? AND item.status != 'withdrawn' AND item.id > ? ORDER BY item.id LIMIT ${PAGE}`,
				[collectionId, after]
			);
			const lines = items.map((item) => {
				const own = JSON.parse(item.own ?? '{}') as Record<string, string>;
				return [
					item.accession,
					...columns.map(([key]) => {
						const value = String((item as unknown as Record<string, unknown>)[key] ?? '');
						return key === 'kind' ? kindLabel(value) : key === 'rights' ? rightsLabel(value) : value;
					}),
					item.subjects ?? '',
					...fields.map((field) => own[field.id] ?? ''),
					STATE[item.status] ?? item.status,
					ACCESS_LABEL[item.record_access],
					ACCESS_LABEL[item.file_access],
					item.files ?? ''
				]
					.map(csvCell)
					.join(',');
			});
			if (lines.length) controller.enqueue(encoder.encode(lines.join('\r\n') + '\r\n'));
			after = items[items.length - 1]?.id ?? '';
			if (items.length < PAGE) controller.close();
		}
	});
}
