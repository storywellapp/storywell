import { stmt } from './db.ts';

/**
 * What the search index holds about each record, written as SQL so that one item
 * and a whole collection are indexed the same way.
 *
 * scope 'record' follows record access, and holds an organization's own fields
 * only when visitors may see them. scope 'desk' holds the private ones. Public
 * search never reads 'desk', whoever is asking; only the item list on the Desk
 * does, and only for stewards. scope 'translation' holds what visitors can read
 * of the record in another language, with that language in place of the page.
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

/** The words that are translated and searched, of a record as it is now. A translation of words that were changed or taken out is not among them. */
const translated = (where: string) =>
	`INSERT INTO search (item_id, page, scope, title, body)
	 SELECT item.id, translation.lang, 'translation', COALESCE(MAX(CASE WHEN part.original = item.title THEN part.words END), ''),
		COALESCE(group_concat(CASE WHEN part.original != item.title THEN part.words END, char(10)), '')
	 FROM item JOIN translation ON translation.item_id = item.id AND translation.status = 'published'
	 JOIN translation_part AS part ON part.translation_id = translation.id AND part.original IN (item.title, item.summary, item.description)
	 WHERE item.status != 'withdrawn' AND ${where} GROUP BY item.id, translation.lang`;

/** One record's words in other languages, again. */
export const reindexTranslated = (db: D1Database, itemId: string) => [
	stmt(db, "DELETE FROM search WHERE scope = 'translation' AND item_id = ?", [itemId]),
	stmt(db, translated('item.id = ?'), [itemId])
];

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
		),
		stmt(db, translated(where), params)
	];
}

/** Rebuilds only the record rows of a whole collection, when one of its fields changes. */
export function reindexRecords(db: D1Database, collectionId: string) {
	return [
		stmt(db, "DELETE FROM search WHERE scope IN ('record', 'desk', 'translation') AND item_id IN (SELECT id FROM item WHERE collection_id = ?)", [collectionId]),
		...recordRows(db, 'item.collection_id = ?', [collectionId])
	];
}
