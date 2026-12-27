import { ELSEWHERE, fileClause } from './access.ts';
import { all, one } from './db.ts';
import { blobKey, chooseFile, webCopyName, type Served } from './files.ts';
import { readEmbedSites } from '../shared/embed.ts';

/**
 * What may be shown on any website, or taken away, for many items at once. This
 * is chooseFile for a stranger elsewhere, written as one query, because a list of
 * a hundred records cannot ask the database about each file in turn.
 * tests/e2e/iiif.test.mjs checks that the two agree.
 */

/** A narrator's private stretches, or private lines in a transcript. Terms that cannot be read count as private. */
const KEEPS_PRIVATE = `(EXISTS (SELECT 1 FROM cue WHERE cue.file_id = file.id AND cue.restricted = 1)
	OR EXISTS (SELECT 1 FROM interview WHERE interview.item_id = file.item_id
		AND CASE WHEN json_valid(interview.terms) THEN COALESCE(json_array_length(interview.terms, '$.private_ranges'), 0) > 0 ELSE 1 END))`;

/**
 * The original carries the place where it was made, or may do, whatever kind of
 * file it is, and no steward has opened it. Visitors get its web copy, or nothing. A file nobody has looked
 * inside yet is listed, and looked at before its bytes are sent. Where nothing
 * looks later, as in a copy that leaves the archive, `sure` holds it back too.
 */
const holdsPlace = (sure: boolean) => `(file.original_open = 0 AND COALESCE(file.location, ${sure ? 2 : 0}) != 0)`;

/** The owner allows a small copy of the picture and no more. */
const SMALL_ONLY = `(item.small_only = 1 AND file.role = 'original' AND EXISTS (SELECT 1 FROM blob WHERE blob.sha256 = file.sha256 AND blob.mime LIKE 'image/%'))`;
const held = (sure: boolean) => `(${holdsPlace(sure)} OR ${SMALL_ONLY})`;

/** SQL that is true when a visitor gets bytes for `file`. Needs `item` and `file` in the query. */
export function openFileClause(sure = false) {
	const open = fileClause(ELSEWHERE, 'item');
	return {
		sql: `(${open.sql} AND (EXISTS (SELECT 1 FROM access_copy WHERE access_copy.file_id = file.id)
			OR (NOT ${KEEPS_PRIVATE} AND (NOT ${held(sure)} OR EXISTS (SELECT 1 FROM rendition WHERE rendition.file_id = file.id)))))`,
		params: open.params
	};
}

export interface PublicFile extends Served {
	id: string;
	item_id: string;
	thumb: boolean;
	pages: number | null;
	/** Null when never recorded, or when a public copy stands in for the file. */
	width: number | null;
	height: number | null;
	web: (Served & { width: number; height: number }) | null;
}

interface Row {
	id: string;
	item_id: string;
	name: string;
	role: string;
	pages: number | null;
	sha256: string;
	mime: string;
	size: number;
	width: number | null;
	height: number | null;
	held: number;
	web_sha256: string | null;
	web_width: number;
	web_height: number;
	web_mime: string;
	web_size: number;
}

const columns = (sure: boolean) => `file.id, file.item_id, file.role, file.pages, COALESCE(copy.name, file.name) AS name,
	shown.sha256, shown.mime, shown.size, copy.file_id IS NULL AND ${held(sure)} AS held,
	CASE WHEN copy.file_id IS NULL THEN file.width END AS width, CASE WHEN copy.file_id IS NULL THEN file.height END AS height,
	web.sha256 AS web_sha256, rendition.width AS web_width, rendition.height AS web_height, web.mime AS web_mime, web.size AS web_size`;
const joins = (sure: boolean) => `JOIN item ON item.id = file.item_id
	LEFT JOIN access_copy copy ON copy.file_id = file.id
	LEFT JOIN rendition ON rendition.file_id = file.id AND copy.file_id IS NULL
	JOIN blob shown ON shown.sha256 = COALESCE(copy.sha256, CASE WHEN ${held(sure)} THEN rendition.sha256 END, file.sha256)
	LEFT JOIN blob web ON web.sha256 = rendition.sha256`;

const read = (row: Row): PublicFile => {
	const web = row.web_sha256
		? { sha256: row.web_sha256, name: webCopyName(row.name, row.web_mime), mime: row.web_mime, size: row.web_size, width: row.web_width, height: row.web_height }
		: null;
	const file = { id: row.id, item_id: row.item_id, thumb: row.role === 'thumb', pages: row.pages, web };
	if (row.held && web) return { ...file, ...web };
	return { ...file, sha256: row.sha256, name: row.name, mime: row.mime, size: row.size, width: row.width, height: row.height };
};

/** Files anyone may open, by item, in order. The thumbnail in use is among them, marked. */
export async function publicFiles(db: D1Database, itemIds: string[], sure = false): Promise<Map<string, PublicFile[]>> {
	const found = new Map<string, PublicFile[]>();
	if (itemIds.length === 0) return found;
	const open = openFileClause(sure);
	const rows = await all<Row>(
		db,
		`SELECT ${columns(sure)} FROM file ${joins(sure)}
		 WHERE file.item_id IN (SELECT value FROM json_each(?)) AND (file.role = 'original' OR file.id = item.thumb_file_id) AND ${open.sql}
		 ORDER BY file.item_id, file.sort, file.id`,
		[JSON.stringify(itemIds), ...open.params]
	);
	for (const row of rows) found.set(row.item_id, [...(found.get(row.item_id) ?? []), read(row)]);
	return found;
}

/** One file for a page on any website, or null. Only for collections whose stewards allow every website. */
export async function fileForAnySite(env: Env, fileId: string, web: boolean): Promise<Served | null> {
	const row = await one<{ embed_sites: string }>(
		env.DB,
		'SELECT collection.embed_sites FROM file JOIN item ON item.id = file.item_id JOIN collection ON collection.id = item.collection_id WHERE file.id = ?',
		[fileId]
	);
	if (!row || !allowsAnySite(row.embed_sites)) return null;
	return chooseFile(env.DB, ELSEWHERE, fileId, { original: false, size: web ? 'web' : undefined, bucket: env.FILES });
}

export const allowsAnySite = (embedSites: string | null | undefined): boolean => readEmbedSites(embedSites).includes('*');

/** Reads part of a stored file, to measure it. */
export const readerFor = (env: Env, sha256: string, bytes: number) => async (offset: number, length: number) => {
	const span = Math.min(length, bytes - offset);
	if (span <= 0) return new Uint8Array(0);
	const object = await env.FILES.get(blobKey(sha256), { range: { offset, length: span } });
	return object ? new Uint8Array(await object.arrayBuffer()) : new Uint8Array(0);
};
