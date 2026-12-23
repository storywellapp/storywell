import { stmt } from './db.ts';

/**
 * What the search index holds about each record, written as SQL so that one item
 * and a whole collection are indexed the same way.
 *
 * scope 'record' follows record access, and holds an organization's own fields
 * only when visitors may see them. scope 'desk' holds the private ones. Public
 * search never reads 'desk', whoever is asking; only the item list on the Desk
 * does, and only for stewards.
 */
const line = (column: string) => `COALESCE(NULLIF(${column}, '') || char(10), '')`;

const own = (shown: 0 | 1) =>
	`(SELECT group_concat(item_field.value, char(10)) FROM item_field JOIN field ON field.id = item_field.field_id
		WHERE item_field.item_id = item.id AND field.collection_id = item.collection_id AND field.shown = ${shown})`;

const BODY = [
	...['title_as_found', 'summary', 'description', 'creator', 'publisher', 'place', 'source', 'date_text', 'accession', 'local_id', 'series'].map(
		(column) => line(`item.${column}`)
	),
	line('(SELECT group_concat(subject, char(10)) FROM item_subject WHERE item_subject.item_id = item.id)'),
	line(own(1))
].join(' || ');

/** What search by meaning reads of a record: the same, without numbers and names of files, which mean nothing by themselves. */
export const RECORD_WORDS = `(${[
	...['summary', 'description', 'title_as_found', 'creator', 'place', 'date_text', 'series'].map((column) => line(`item.${column}`)),
	line('(SELECT group_concat(subject, char(10)) FROM item_subject WHERE item_subject.item_id = item.id)'),
	line(own(1))
].join(' || ')})`;

/** `where` must be trusted SQL about `item`. Withdrawn items are never indexed. */
export function recordRows(db: D1Database, where: string, params: string[]) {
	return [
		stmt(
			db,
			`INSERT INTO search (item_id, page, scope, title, body)
			 SELECT item.id, NULL, 'record', item.title, ${BODY} FROM item WHERE item.status != 'withdrawn' AND ${where}`,
			params
		),
		stmt(
			db,
			`INSERT INTO search (item_id, page, scope, title, body)
			 SELECT item.id, NULL, 'desk', item.title, ${own(0)} FROM item
			 WHERE item.status != 'withdrawn' AND ${own(0)} IS NOT NULL AND ${where}`,
			params
		)
	];
}

/** Rebuilds only the record rows of a whole collection, when one of its fields changes. */
export function reindexRecords(db: D1Database, collectionId: string) {
	return [
		stmt(db, "DELETE FROM search WHERE scope IN ('record', 'desk') AND item_id IN (SELECT id FROM item WHERE collection_id = ?)", [collectionId]),
		...recordRows(db, 'item.collection_id = ?', [collectionId])
	];
}
