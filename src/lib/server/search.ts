import { entityClause, fileClause, recordClause, type Viewer } from './access.ts';
import { all } from './db.ts';
import { featureOn } from './features.ts';
import { matchName, normalizeName, phonetic, type NameMatch } from '../shared/names.ts';

/** Turns what someone typed into a safe FTS5 query. Quoted phrases are kept. */
export function toMatch(input: string): string | null {
	const terms: string[] = [];
	for (const piece of input.slice(0, 200).matchAll(/"([^"]+)"|(\S+)/g)) {
		const phrase = piece[1];
		// Object numbers such as 1994.12.3 are looked for as their parts, in order.
		const word = piece[2]?.replace(/(?<=[\p{L}\p{N}])[./](?=[\p{L}\p{N}])/gu, ' ').replace(/[^\p{L}\p{N}' -]/gu, '');
		if (phrase?.trim()) terms.push(`"${phrase.replaceAll('"', '').trim()}"`);
		else if (word) terms.push(`"${word}"*`);
	}
	return terms.length ? terms.slice(0, 12).join(' ') : null;
}

export type Segment = { text: string; hit: boolean };

const OPEN = '\u0001';
const CLOSE = '\u0002';

/** Splits a snippet into plain pieces so the page never renders stored HTML. */
export function segments(snippet: string): Segment[] {
	const parts: Segment[] = [];
	for (const piece of snippet.split(OPEN)) {
		const close = piece.indexOf(CLOSE);
		if (close === -1) {
			if (piece) parts.push({ text: piece, hit: false });
		} else {
			parts.push({ text: piece.slice(0, close), hit: true });
			if (piece.slice(close + 1)) parts.push({ text: piece.slice(close + 1), hit: false });
		}
	}
	return parts;
}

export interface SearchHit {
	accession: string;
	title: string;
	kind: string;
	date_text: string;
	collection_slug: string;
	collection_title: string;
	page: number | null;
	/** 'picture' only from search by meaning: the photograph itself was close. */
	scope: 'record' | 'file' | 'cue' | 'picture';
	segments: Segment[];
	thumb: string | null;
	/** 1 when there is a note to read before looking, so lists leave the picture out. */
	noted: number;
}

interface HitRow extends Omit<SearchHit, 'segments'> {
	snippet: string;
}

/**
 * Search results obey the same rules as pages. Record rows need record access;
 * page text needs file access. A snippet the viewer may not read is never built.
 */
export async function searchArchive(
	db: D1Database,
	viewer: Viewer,
	query: string,
	options: { collectionId?: string; limit?: number; offset?: number } = {}
): Promise<SearchHit[]> {
	const match = toMatch(query);
	if (!match) return [];
	const record = recordClause(viewer, 'item');
	const file = fileClause(viewer, 'item');
	const thumb = fileClause(viewer, 'item');
	const params: (string | number | null)[] = [...thumb.params, match, ...record.params, ...file.params];
	let extra = '';
	if (options.collectionId) {
		extra = 'AND item.collection_id = ?';
		params.push(options.collectionId);
	}
	params.push(options.limit ?? 30, options.offset ?? 0);
	const rows = await all<HitRow>(
		db,
		`SELECT item.accession, item.title, item.kind, item.date_text,
			collection.slug AS collection_slug, collection.title AS collection_title,
			search.page AS page, search.scope AS scope,
			CASE WHEN ${thumb.sql} AND item.content_note = '' THEN item.thumb_file_id END AS thumb, item.content_note <> '' AS noted,
			snippet(search, 4, char(1), char(2), ' … ', 32) AS snippet
		 FROM search
		 JOIN item ON item.id = search.item_id
		 JOIN collection ON collection.id = item.collection_id
		 WHERE search MATCH ?
			AND ((search.scope = 'record' AND ${record.sql}) OR (search.scope IN ('file', 'cue') AND ${file.sql}))
			AND item.status = 'published' ${extra}
		 ORDER BY bm25(search, 0, 0, 0, 8.0, 1.0) LIMIT ? OFFSET ?`,
		params
	);
	return rows.map(({ snippet, ...row }) => ({ ...row, segments: segments(snippet) }));
}

export interface NameHit {
	id: string;
	name: string;
	born: string;
	died: string;
	summary: string;
	collection_slug: string;
	matched: string;
	match: Exclude<NameMatch, null>;
	mentions: number;
}

/** Published people whose spellings match by letters or by sound. */
export async function searchNames(
	db: D1Database,
	viewer: Viewer,
	query: string,
	options: { collectionId?: string; limit?: number } = {}
): Promise<NameHit[]> {
	const words = normalizeName(query).split(' ').filter(Boolean);
	if (words.length === 0 || words.length > 5) return [];
	const codes = phonetic(query).split(' ').filter(Boolean);
	const like = [...words.map((w) => `%${w}%`), ...codes.map((c) => `% ${c} %`)];
	const conditions = [
		...words.map(() => 'pn.normalized LIKE ?'),
		...codes.map(() => "(' ' || pn.phonetic || ' ') LIKE ?")
	].join(' OR ');
	const access = personClause(viewer);
	const params: (string | number | null)[] = [...like, ...access.params];
	let extra = '';
	if (options.collectionId) {
		extra = 'AND person.collection_id = ?';
		params.push(options.collectionId);
	}
	const rows = await all<Omit<NameHit, 'match' | 'mentions'>>(
		db,
		`SELECT person.id, person.name, person.born, person.died, person.summary,
			collection.slug AS collection_slug, pn.name AS matched
		 FROM person_name pn
		 JOIN person ON person.id = pn.person_id
		 JOIN collection ON collection.id = person.collection_id
		 WHERE (${conditions}) AND ${access.sql} ${extra}
		 LIMIT 200`,
		params
	);
	const best = new Map<string, NameHit>();
	const rank = { exact: 0, spelling: 1, sound: 2 } as const;
	for (const row of rows) {
		const match = matchName(query, row.matched);
		if (!match) continue;
		const current = best.get(row.id);
		if (!current || rank[match] < rank[current.match]) best.set(row.id, { ...row, match, mentions: 0 });
	}
	return [...best.values()]
		.sort((a, b) => rank[a.match] - rank[b.match] || a.name.localeCompare(b.name))
		.slice(0, options.limit ?? 12);
}

/** Living people are never public, whatever a record says. */
export function personClause(viewer: Viewer, alias = 'person') {
	const access = entityClause(viewer, alias, { living: true });
	// When a collection does not use names, nobody meets them on a public page.
	return { sql: `(${access.sql} AND ${featureOn(alias, 'names')})`, params: access.params };
}
