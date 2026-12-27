import { ANONYMOUS, fileClause, recordClause, type Clause, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, one, run, stmt } from './db.ts';
import { blobKey } from './files.ts';
import { HelpError, readMeaning, type Trouble } from './helper-calls.ts';
import { pagesOf, stretchesOf } from './item-words.ts';
import { RECORD_WORDS } from './record-search.ts';
import type { SearchHit } from './search.ts';
import { asQuestion, asText, closeness, codeOf, fromHex, LONGEST_TEXT, PACK, putInOrder, toHex, type Scope } from '../shared/meaning.ts';

/**
 * Search by meaning: what may be read, reading it a little at a time, and finding
 * what is close to a question.
 *
 * - Numbers are made only from words that the word search holds for the same
 *   audience (item-words.ts, record-search.ts), so not even the order of the
 *   results can hint at something held back.
 * - On Cloudflare only what every visitor can see is read, because it leaves the
 *   database. On a computer of one's own, everything published is.
 * - A result goes through recordClause or fileClause, like any other.
 * - When words change, the triggers in migrations/0014_meaning.sql take the old
 *   numbers away in the same moment and put the item in `meaning_todo`.
 */

export type Home = 'here' | 'cloudflare';

/** Where the reading happens in this installation, or null when it cannot. */
export const homeOf = (env: Env): Home | null => (env.MEANING ? 'here' : env.AI ? 'cloudflare' : null);

/** Numbers from two makers are not mixed. When this changes, everything is read again. */
const makerOf = (home: Home) => `embeddinggemma-2/256/${home}`;

/** Texts a day on Cloudflare. Its free plan stops an archive that writes more than 100,000 rows a day, and each text takes about five. */
export const DAILY_TEXTS = 10_000;
const AT_ONCE = 50;
const PICTURES_AT_ONCE = 8;
/** Items looked at in one step of the first reading. */
const STRIDE = 200;

const SETTINGS = ['meaning', 'meaning_after', 'meaning_day', 'meaning_trouble'] as const;
const keep = (db: D1Database, key: (typeof SETTINGS)[number], value: string) => stmt(db, 'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]);
const forget = (db: D1Database, key: (typeof SETTINGS)[number]) => stmt(db, 'DELETE FROM setting WHERE key = ?', [key]);
const clean = (db: D1Database) => ['meaning_todo', 'meaning', 'meaning_pack'].map((table) => stmt(db, `DELETE FROM ${table}`));

async function settings(db: D1Database) {
	const rows = await all<{ key: string; value: string }>(db, 'SELECT key, value FROM setting WHERE key IN (?, ?, ?, ?)', [...SETTINGS]);
	return new Map(rows.map((row) => [row.key, row.value]));
}

// ---------------------------------------------------------------- on and off

export const isOn = async (db: D1Database): Promise<boolean> => Boolean((await settings(db)).get('meaning'));

export async function turnOn(env: Env, viewer: Viewer): Promise<string | null> {
	const home = homeOf(env);
	if (!home) return 'This installation has nothing to read with. It needs Workers AI, or a computer of its own.';
	await env.DB.batch([...clean(env.DB), forget(env.DB, 'meaning_trouble'), keep(env.DB, 'meaning', makerOf(home)), keep(env.DB, 'meaning_after', '')]);
	env.MEANING?.fetch();
	await record(env.DB, { actor: viewer, action: 'archive.meaning_search_on', detail: { read_by: home === 'here' ? 'this computer' : 'Cloudflare' } });
	return null;
}

/** Everything that was made goes, and so does the model on this computer. */
export async function turnOff(env: Env, viewer: Viewer) {
	await env.DB.batch([...SETTINGS.map((key) => forget(env.DB, key)), ...clean(env.DB)]);
	await env.MEANING?.forget();
	await record(env.DB, { actor: viewer, action: 'archive.meaning_search_off' });
}

export interface Progress {
	on: boolean;
	home: Home | null;
	/** Published items that may be read, and how many of them have been. */
	of: number;
	read: number;
	/** The model, while it is still coming in. */
	fetching: { got: number; of: number } | null;
	trouble: Trouble | 'today' | '';
}

// ------------------------------------------------------------ what may be read

const NARRATOR = "json_extract(COALESCE(NULLIF(interview.terms, ''), '{}'), '$.machine_transcript')";

/** Published, and nobody said no to software. The same answers that helpers.ts asks for. */
function mayRead(home: Home): { sql: string; record: Clause; file: Clause } {
	const everyone = home === 'cloudflare';
	const anyone: Clause = { sql: '1 = 1', params: [] };
	return {
		sql: `(item.status = 'published' AND (item.deposit_id IS NULL OR item.ai_allowed = 1)
			AND NOT EXISTS (SELECT 1 FROM interview WHERE interview.item_id = item.id AND ${everyone ? `COALESCE(${NARRATOR}, 0) != 1` : `${NARRATOR} = 0`}))`,
		record: everyone ? recordClause(ANONYMOUS) : anyone,
		file: everyone ? fileClause(ANONYMOUS) : anyone
	};
}

export async function progress(env: Env): Promise<Progress> {
	const set = await settings(env.DB);
	const home = homeOf(env);
	const state = env.MEANING?.state();
	const fetching = set.has('meaning') && state && !state.ready ? { got: state.got, of: state.of } : null;
	if (!home) return { on: false, home, of: 0, read: 0, fetching: null, trouble: '' };
	const may = mayRead(home);
	const after = set.get('meaning_after');
	const count = await one<{ whole: number; later: number; waiting: number }>(
		env.DB,
		`SELECT COUNT(*) AS whole, COALESCE(SUM(item.id > ?), 0) AS later, (SELECT COUNT(DISTINCT item_id) FROM meaning_todo) AS waiting
		 FROM item WHERE ${may.sql} AND ${may.record.sql}`,
		[after ?? '\uffff', ...may.record.params]
	);
	const of = count?.whole ?? 0;
	const trouble = state?.problem ? 'busy' : ((set.get('meaning_trouble') ?? '') as Progress['trouble']);
	return { on: set.has('meaning'), home, of, read: set.has('meaning') ? Math.max(0, of - (count?.later ?? 0) - (count?.waiting ?? 0)) : 0, fetching, trouble };
}

// ------------------------------------------------------------------- reading

interface Part {
	item: string;
	scope: Scope;
	mark: number;
	n: number;
	page: number | null;
	words?: string;
	picture?: { mime: string; bytes: Uint8Array };
}
interface Waiting {
	item_id: string;
	mark: number;
	title: string;
}
interface Portion {
	parts: Part[];
	/** What has nothing left to read once these parts are kept. */
	done: { item: string; scope: Scope; mark: number }[];
}

const bare = "item.summary = '' AND item.description = '' AND item.thumb_file_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM passage WHERE passage.item_id = item.id) AND NOT EXISTS (SELECT 1 FROM cue WHERE cue.item_id = item.id)";

/** The next records, each as one text. */
async function nextRecords(db: D1Database, most: number): Promise<Portion> {
	const rows = await all<Waiting & { body: string }>(
		db,
		`SELECT todo.item_id, todo.mark, item.title, substr(${RECORD_WORDS}, 1, ${LONGEST_TEXT}) AS body
		 FROM meaning_todo todo JOIN item ON item.id = todo.item_id WHERE todo.scope = 'record' ORDER BY todo.tries, todo.item_id LIMIT ?`,
		[most]
	);
	return {
		parts: rows.map((row) => ({ item: row.item_id, scope: 'record', mark: row.mark, n: 0, page: null, words: asText(row.title, row.body) })),
		done: rows.map((row) => ({ item: row.item_id, scope: 'record', mark: row.mark }))
	};
}

/** The next pages or minutes of one item. A long one takes several turns. */
async function nextPages(db: D1Database, scope: 'file' | 'cue', most: number): Promise<Portion> {
	const row = await one<Waiting & { had: number }>(
		db,
		`SELECT todo.item_id, todo.mark, item.title, (SELECT COUNT(*) FROM meaning WHERE meaning.item_id = todo.item_id AND meaning.scope = todo.scope) AS had
		 FROM meaning_todo todo JOIN item ON item.id = todo.item_id WHERE todo.scope = ? ORDER BY todo.tries, todo.item_id LIMIT 1`,
		[scope]
	);
	if (!row) return { parts: [], done: [] };
	const pages = scope === 'file' ? await pagesOf(db, row.item_id, row.had, most) : (await stretchesOf(db, row.item_id)).slice(row.had, row.had + most);
	return {
		parts: pages.map((page, i) => ({ item: row.item_id, scope, mark: row.mark, n: row.had + i, page: page.page, words: asText(row.title, page.body) })),
		done: pages.length < most ? [{ item: row.item_id, scope, mark: row.mark }] : []
	};
}

/** The next photographs that have no words of their own but a title. Only Cloudflare reads pictures. */
async function nextPictures(env: Env, home: Home, most: number): Promise<Portion> {
	const rows = await all<Waiting & { sha256: string | null; mime: string | null }>(
		env.DB,
		`SELECT todo.item_id, todo.mark, item.title, CASE WHEN ${bare} THEN file.sha256 END AS sha256, blob.mime
		 FROM meaning_todo todo JOIN item ON item.id = todo.item_id LEFT JOIN file ON file.id = item.thumb_file_id LEFT JOIN blob ON blob.sha256 = file.sha256
		 WHERE todo.scope = 'picture' ORDER BY todo.tries, todo.item_id LIMIT ?`,
		[home === 'cloudflare' ? most : AT_ONCE]
	);
	const parts = await Promise.all(
		rows.map(async (row): Promise<Part | null> => {
			if (home !== 'cloudflare' || !row.sha256 || !/^image\/(jpeg|png|webp)$/.test(row.mime ?? '')) return null;
			const stored = await env.FILES.get(blobKey(row.sha256));
			return stored && { item: row.item_id, scope: 'picture', mark: row.mark, n: 0, page: null, picture: { mime: row.mime!, bytes: new Uint8Array(await stored.arrayBuffer()) } };
		})
	);
	return { parts: parts.filter((part) => part !== null), done: rows.map((row) => ({ item: row.item_id, scope: 'picture', mark: row.mark })) };
}

/** Puts the next items of the first reading in the queue. False when there are none left. */
async function lineUp(db: D1Database, home: Home, after: string): Promise<boolean> {
	const last = await one<{ id: string | null }>(db, 'SELECT MAX(id) AS id FROM (SELECT id FROM item WHERE id > ? ORDER BY id LIMIT ?)', [after, STRIDE]);
	if (!last?.id) {
		await forget(db, 'meaning_after').run();
		return false;
	}
	const may = mayRead(home);
	const add = (scope: Scope, clause: Clause, where: string) =>
		stmt(
			db,
			`INSERT INTO meaning_todo (item_id, scope, mark) SELECT item.id, '${scope}', abs(random()) % 1000000000 FROM item
			 WHERE item.id > ? AND item.id <= ? AND ${may.sql} AND ${clause.sql} AND ${where}
				AND NOT EXISTS (SELECT 1 FROM meaning WHERE meaning.item_id = item.id AND meaning.scope = '${scope}') ON CONFLICT DO NOTHING`,
			[after, last.id, ...clause.params]
		);
	await db.batch([
		add('record', may.record, '1 = 1'),
		add('file', may.file, 'EXISTS (SELECT 1 FROM passage WHERE passage.item_id = item.id)'),
		add('cue', may.file, 'EXISTS (SELECT 1 FROM cue WHERE cue.item_id = item.id)'),
		...(home === 'cloudflare' ? [add('picture', may.file, bare)] : []),
		keep(db, 'meaning_after', last.id)
	]);
	return true;
}

/** Takes out of the queue what may not be read, or is gone. */
function dropClosed(db: D1Database, home: Home) {
	const may = mayRead(home);
	return stmt(
		db,
		`DELETE FROM meaning_todo WHERE NOT EXISTS (SELECT 1 FROM item WHERE item.id = meaning_todo.item_id AND ${may.sql}
			AND ((meaning_todo.scope = 'record' AND ${may.record.sql}) OR (meaning_todo.scope != 'record' AND ${may.file.sql})))`,
		[...may.record.params, ...may.file.params]
	);
}

const now = () => new Date().toISOString().slice(0, 10);

/**
 * Reads a little: `steps` portions, or until a moment in time. The hourly job, a
 * saved change and the page in the Desk all come here. `changes` leaves the first
 * reading alone and only catches up with what was just saved.
 */
export async function readSome(env: Env, budget: { steps: number; until?: number; changes?: boolean }): Promise<{ read: number; more: boolean }> {
	const db = env.DB;
	const set = await settings(db);
	const home = homeOf(env);
	if (!set.has('meaning') || !home) return { read: 0, more: false };
	// The archive was moved, or the model changed. What was made there does not fit here.
	if (set.get('meaning') !== makerOf(home)) {
		await db.batch([...clean(db), keep(db, 'meaning', makerOf(home)), keep(db, 'meaning_after', '')]);
		set.set('meaning_after', '');
	}
	if (env.MEANING && !env.MEANING.state().ready) {
		env.MEANING.fetch();
		return { read: 0, more: true };
	}
	const [day, before] = (set.get('meaning_day') ?? '').split(' ');
	let today = day === now() ? Number(before) || 0 : 0;
	let read = 0;
	let more = true;
	let trouble = '';
	for (let step = 0; step < budget.steps && Date.now() < (budget.until ?? Infinity); step++) {
		if (home === 'cloudflare' && today >= DAILY_TEXTS) {
			trouble = 'today';
			break;
		}
		await dropClosed(db, home).run();
		const waiting = await all<{ scope: Scope; tries: number }>(db, 'SELECT scope, MIN(tries) AS tries FROM meaning_todo GROUP BY scope ORDER BY tries, scope');
		if (!waiting.length || waiting[0].tries > 0) {
			const after = budget.changes ? undefined : (await settings(db)).get('meaning_after');
			if (after !== undefined && (await lineUp(db, home, after))) continue;
			if (!waiting.length || budget.changes) {
				more = false;
				break;
			}
		}
		// Something that failed is tried alone, so that it does not hold up the others.
		const { scope, tries } = waiting[0];
		const most = tries ? 1 : scope === 'picture' ? PICTURES_AT_ONCE : AT_ONCE;
		const portion = scope === 'record' ? await nextRecords(db, most) : scope === 'picture' ? await nextPictures(env, home, most) : await nextPages(db, scope, most);
		try {
			await keepPortion(db, portion, await readParts(env, portion.parts));
		} catch (problem) {
			if (!(problem instanceof HelpError)) throw problem;
			trouble = problem.trouble;
			const tried = [...new Set(portion.parts.map((part) => JSON.stringify([part.item, part.scope])))].map((pair) => JSON.parse(pair));
			await run(db, "UPDATE meaning_todo SET tries = tries + 1 WHERE EXISTS (SELECT 1 FROM json_each(?) AS one WHERE one.value ->> 0 = item_id AND one.value ->> 1 = scope)", [JSON.stringify(tried)]);
			break;
		}
		read += portion.parts.length;
		today += portion.parts.length;
	}
	if (read) await keep(db, 'meaning_day', `${now()} ${today}`).run();
	if (trouble) await keep(db, 'meaning_trouble', trouble).run();
	else if (set.has('meaning_trouble')) await forget(db, 'meaning_trouble').run();
	return { read, more: more && trouble === '' };
}

const readParts = async (env: Env, parts: Part[]) => (parts.length ? readMeaning(env, parts[0].picture ? { pictures: parts.map((part) => part.picture!) } : { words: parts.map((part) => part.words!) }) : []);

/** Keeps the numbers, unless the words changed while they were being read. Then the mark is another one. */
async function keepPortion(db: D1Database, { parts, done }: Portion, numbers: Int8Array[]) {
	await db.batch([
		stmt(
			db,
			`INSERT INTO meaning (item_id, scope, n, page, code, numbers)
			 SELECT new.value ->> 'item', new.value ->> 'scope', new.value ->> 'n', new.value ->> 'page', new.value ->> 'code', unhex(new.value ->> 'numbers')
			 FROM json_each(?) AS new JOIN meaning_todo todo ON todo.item_id = new.value ->> 'item' AND todo.scope = new.value ->> 'scope' AND todo.mark = new.value ->> 'mark'
			 WHERE EXISTS (SELECT 1 FROM item WHERE item.id = todo.item_id) ON CONFLICT DO NOTHING`,
			[JSON.stringify(parts.map(({ item, scope, mark, n, page }, i) => ({ item, scope, mark, n, page, code: codeOf(numbers[i]), numbers: toHex(numbers[i]) })))]
		),
		stmt(
			db,
			"DELETE FROM meaning_todo WHERE EXISTS (SELECT 1 FROM json_each(?) AS one WHERE one.value ->> 'item' = item_id AND one.value ->> 'scope' = scope AND one.value ->> 'mark' = mark)",
			[JSON.stringify(done)]
		)
	]);
}

/** Files whose closing date has just passed may be read now. */
export const readUnsealed = (db: D1Database) =>
	run(db, `INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["file", "cue", "picture"]') WHERE item.status = 'published' AND (item.sealed_until BETWEEN ?1 AND ?2 OR item.open_until BETWEEN ?1 AND ?2)`, [Date.now() - 2 * 86400000, Date.now()]);

// ------------------------------------------------------------------ searching

/** Below this, two texts have nothing to do with each other. Pictures answer more faintly than words. */
const LEAST = { words: 0.66, picture: 0.63 };
/** A result has to stand out from the rest of the archive by this many times the usual spread. */
const STANDS_OUT = 1.9;
/** And be nearly as close as the best one. */
const BEHIND_BEST = 0.07;
const SHORTLIST = 200;
const MOST_LISTS = 25;
const PATIENCE = 4000;

/** The codes of every row, packed. A pack that is missing is made again on the way. */
async function packs(db: D1Database): Promise<string[]> {
	const [last, kept] = await Promise.all([
		one<{ id: number | null }>(db, 'SELECT MAX(id) AS id FROM meaning'),
		all<{ pack: number; codes: string }>(db, 'SELECT pack, codes FROM meaning_pack')
	]);
	if (!last?.id) return [];
	const found = new Map(kept.map((row) => [row.pack, row.codes]));
	const missing = Array.from({ length: Math.floor(last.id / PACK) + 1 }, (_, pack) => pack).filter((pack) => !found.has(pack));
	for (const pack of missing.slice(0, 30)) {
		const made = await one<{ codes: string }>(
			db,
			`INSERT OR REPLACE INTO meaning_pack (pack, codes) SELECT ?, COALESCE(group_concat(printf('%08x', id) || code, ''), '') FROM meaning WHERE id >= ? AND id < ? RETURNING codes`,
			[pack, pack * PACK, (pack + 1) * PACK]
		);
		if (made) found.set(pack, made.codes);
	}
	return [...found.values()];
}

interface Near extends Omit<SearchHit, 'segments'> {
	id: number;
	item_id: string;
	n: number;
	numbers: string;
	about: string;
}

/** Turns a question into numbers, or gives up quietly: the word search has its own answer. */
async function ask(env: Env, query: string): Promise<Int8Array | null> {
	if (env.MEANING && !env.MEANING.state().ready) return null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const enough = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), PATIENCE)));
	const asked = readMeaning(env, { words: [asQuestion(query)] }).then(
		([numbers]) => numbers,
		() => null
	);
	return Promise.race([asked, enough]).finally(() => clearTimeout(timer));
}

/**
 * Records, pages and minutes of talk that are close to the question, one for each
 * item. The order is worked out from all rows, but only rows this viewer may see
 * are looked at any further, and hidden ones never take the place of others.
 */
export async function searchMeaning(env: Env, viewer: Viewer, query: string, options: { limit?: number; without?: string[] } = {}): Promise<SearchHit[]> {
	// Words in quotes are looked for exactly, and nothing else is wanted.
	if (query.length < 3 || /["“”]/.test(query)) return [];
	const [question, codes] = await Promise.all([ask(env, query), packs(env.DB)]);
	if (!question || !codes.length) return [];
	const order = putInOrder(codes, question);
	const record = recordClause(viewer);
	const file = fileClause(viewer);
	const thumb = fileClause(viewer);
	const seen: { row: Near; alike: number }[] = [];
	for (let from = 0; from < order.ids.length && from < SHORTLIST * MOST_LISTS && seen.length < SHORTLIST; from += SHORTLIST) {
		const rows = await all<Near>(
			env.DB,
			`SELECT meaning.id, meaning.item_id, meaning.scope, meaning.n, meaning.page, hex(meaning.numbers) AS numbers,
				item.accession, item.title, item.kind, item.date_text, collection.slug AS collection_slug, collection.title AS collection_title,
				CASE WHEN ${thumb.sql} AND item.content_note = '' THEN item.thumb_file_id END AS thumb, item.content_note <> '' AS noted,
				substr(CASE WHEN item.summary != '' THEN item.summary ELSE item.description END, 1, 400) AS about
			 FROM json_each(?) AS near CROSS JOIN meaning ON meaning.id = near.value JOIN item ON item.id = meaning.item_id JOIN collection ON collection.id = item.collection_id
			 WHERE item.status = 'published' AND ((meaning.scope = 'record' AND ${record.sql}) OR (meaning.scope != 'record' AND ${file.sql}))`,
			[...thumb.params, JSON.stringify([...order.ids.subarray(from, from + SHORTLIST)]), ...record.params, ...file.params]
		);
		for (const row of rows) seen.push({ row, alike: closeness(question, fromHex(row.numbers)) });
	}
	const best = new Map<string, { row: Near; alike: number }>();
	const top = { words: 0, picture: 0 };
	for (const one of seen.sort((a, b) => b.alike - a.alike)) {
		const kind = one.row.scope === 'picture' ? 'picture' : 'words';
		top[kind] ||= one.alike;
		if (one.alike < LEAST[kind] || one.alike < top[kind] - BEHIND_BEST || !standsOut(one.alike, order)) continue;
		if (!best.has(one.row.item_id) && !options.without?.includes(one.row.accession)) best.set(one.row.item_id, one);
	}
	return Promise.all([...best.values()].slice(0, options.limit ?? 8).map(async ({ row }) => toHit(row, await excerpt(env.DB, row))));
}

/** With a handful of records everything is about as far from the question, and this rule would have nothing to go by. */
const standsOut = (alike: number, { ids, usual, spread }: { ids: Uint32Array; usual: number; spread: number }) => ids.length < 20 || Math.cos((Math.PI * (usual - STANDS_OUT * spread)) / 256) <= alike;

/** The start of what was found, from the same words the numbers were made of. */
async function excerpt(db: D1Database, row: Near): Promise<string> {
	const words = row.scope === 'file' ? (await pagesOf(db, row.item_id, row.n, 1))[0]?.body : row.scope === 'cue' ? (await stretchesOf(db, row.item_id))[row.n]?.body : row.about;
	const text = (words ?? '').replace(/\s+/g, ' ').trim();
	return text.length > 220 ? `${text.slice(0, 220).replace(/\s\S*$/, '')} …` : text;
}

const toHit = ({ id: _id, item_id: _item, n: _n, numbers: _numbers, about: _about, ...row }: Near, text: string): SearchHit => ({ ...row, segments: text ? [{ text, hit: false }] : [] });
