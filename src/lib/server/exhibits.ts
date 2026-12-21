import { canOpenFiles, canSeeEntity, canSeeRecord, entityClause, loadCirclesFor, type Access, type ItemCircles, type Viewer } from './access.ts';
import type { CollectionRow } from './collections.ts';
import { all, newId, one, stmt } from './db.ts';
import { chooseFiles } from './files.ts';
import { lockedByNarrator, readTerms, type NarratorTerms } from './interviews.ts';
import type { ItemRow } from './items.ts';
import { loadSite } from './site.ts';
import { missingFrom, MOST_BLOCKS, MOST_ENTRIES, PART, readSeconds, type ExhibitBlockInput } from '../exhibit/parts.ts';
import {
	EXHIBIT_BLOCK_KINDS,
	LAYOUTS,
	type Entry,
	type ExhibitBlock,
	type ExhibitBlockKind,
	type ExhibitImage,
	type ExhibitItem,
	type ExhibitMedia,
	type ExhibitPlace,
	type Look,
	type ShownExhibit
} from '../exhibit/types.ts';
import { readFeatures } from '../shared/features.ts';
import { shownPoint } from '../shared/geo.ts';
import { slug } from '../shared/markdown.ts';
import { kindLabel, rightsLabel } from '../shared/vocab.ts';

export interface ExhibitRow {
	id: string;
	collection_id: string;
	slug: string;
	title: string;
	subtitle: string;
	summary: string;
	credits: string;
	look: Look;
	cover_item_id: string | null;
	access: Access;
	circle_id: string | null;
	status: 'draft' | 'review' | 'published';
	submitted_by: string | null;
	created_by: string | null;
	created_at: number;
	updated_at: number;
	published_at: number | null;
}

export interface ExhibitBlockRow {
	id: string;
	exhibit_id: string;
	sort: number;
	kind: ExhibitBlockKind;
	layout: string;
	title: string;
	body: string;
	attribution: string;
	start_s: number | null;
	end_s: number | null;
}

export interface ExhibitEntryRow {
	block_id: string;
	sort: number;
	item_id: string | null;
	place_id: string | null;
	caption: string;
}

/** A collection, as far as an exhibit needs to know it. */
export type ExhibitCollection = Pick<CollectionRow, 'id' | 'slug' | 'title' | 'features'>;

export const exhibitSlug = (title: string) => slug(title).slice(0, 60).replace(/-$/, '') || 'exhibit';

/* ------------------------------------------------------------------ saving */

export type CleanBlock = Omit<ExhibitBlockRow, 'id' | 'exhibit_id' | 'sort'> & { entries: Omit<ExhibitEntryRow, 'block_id' | 'sort'>[] };

const clip = (value: unknown, max: number) => (typeof value === 'string' ? value : '').slice(0, max);

/** Whether an item has a sound or video file among its originals. */
const HAS_MEDIA = `EXISTS (SELECT 1 FROM file JOIN blob ON blob.sha256 = file.sha256 WHERE file.item_id = item.id
	AND file.role = 'original' AND (blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%'))`;

/**
 * Checks every block against this collection, so an exhibit never points
 * outside it. A block that is only half filled in may be saved, since people
 * work in more than one sitting. `unfinished` in this file finds those before
 * anything is published, and visitors never see them.
 */
export async function cleanExhibitBlocks(
	db: D1Database,
	collectionId: string,
	input: unknown
): Promise<{ blocks: CleanBlock[] } | { problem: string; block: number | null }> {
	if (!Array.isArray(input) || input.length > MOST_BLOCKS) return { problem: `An exhibit can hold up to ${MOST_BLOCKS} parts.`, block: null };
	const list = input as (ExhibitBlockInput | null)[];
	const wanted = list.map((raw) =>
		(Array.isArray(raw?.entries) ? raw.entries : [])
			.slice(0, 500)
			.map((entry) => ({ accession: clip(entry?.accession, 40).trim(), placeId: clip(entry?.place_id, 40).trim(), caption: clip(entry?.caption, 1000).trim() }))
			.filter((entry) => entry.accession || entry.placeId)
	);
	const [items, places] = await Promise.all([
		all<{ id: string; accession: string; media: number }>(
			db,
			`SELECT id, accession, ${HAS_MEDIA} AS media FROM item WHERE collection_id = ? AND accession COLLATE NOCASE IN (SELECT value FROM json_each(?))`,
			[collectionId, JSON.stringify([...new Set(wanted.flat().map((entry) => entry.accession).filter(Boolean))])]
		),
		all<{ id: string }>(db, 'SELECT id FROM place WHERE collection_id = ? AND id IN (SELECT value FROM json_each(?))', [
			collectionId,
			JSON.stringify([...new Set(wanted.flat().map((entry) => entry.placeId).filter(Boolean))])
		])
	]);
	const byAccession = new Map(items.map((item) => [item.accession.toLowerCase(), item]));
	const placeIds = new Set(places.map((place) => place.id));

	const blocks: CleanBlock[] = [];
	for (const [index, raw] of list.entries()) {
		const refuse = (problem: string) => ({ problem, block: index });
		const kind = EXHIBIT_BLOCK_KINDS.find((known) => known === raw?.kind);
		if (!raw || !kind) return refuse('One of the parts is not a kind Storywell knows.');
		const name = PART[kind].name;
		const layout = raw.layout || LAYOUTS[kind][0];
		if (!(LAYOUTS[kind] as readonly string[]).includes(layout)) return refuse(`“${name}” cannot be laid out that way.`);
		const chosen = wanted[index];
		if (chosen.length > MOST_ENTRIES[kind]) {
			if (kind === 'compare') return refuse('“Side by side” takes exactly two items.');
			return refuse(MOST_ENTRIES[kind] ? `“${name}” can hold up to ${MOST_ENTRIES[kind]}.` : `“${name}” does not hold items or places.`);
		}
		const entries: CleanBlock['entries'] = [];
		for (const entry of chosen) {
			if (kind === 'map') {
				if (!placeIds.has(entry.placeId)) return refuse('One of the places on a map is not in this collection.');
				entries.push({ item_id: null, place_id: entry.placeId, caption: entry.caption });
				continue;
			}
			const item = byAccession.get(entry.accession.toLowerCase());
			if (!item) return refuse(entry.accession ? `There is no item ${entry.accession} in this collection.` : `“${name}” takes items, not places.`);
			if (kind === 'recording' && !item.media) return refuse(`${item.accession} has no sound or video file, so it cannot be played as a recording.`);
			entries.push({ item_id: item.id, place_id: null, caption: entry.caption });
		}
		const timed = kind === 'recording' || kind === 'quote';
		const start = timed ? readSeconds(raw.start) : null;
		const end = kind === 'recording' ? readSeconds(raw.end) : null;
		if (start === undefined || end === undefined) return refuse('Write times as minutes and seconds, such as 1:23.');
		if (end !== null && end <= (start ?? 0)) return refuse('A recording has to end after it starts.');
		blocks.push({
			kind,
			layout,
			title: clip(raw.title, 200).trim(),
			body: clip(raw.body, 20000).trim(),
			attribution: kind === 'quote' ? clip(raw.attribution, 300).trim() : '',
			start_s: start,
			end_s: end,
			entries
		});
	}
	return { blocks };
}

/** Replaces everything in an exhibit. Three statements however long it is. */
export function exhibitStatements(db: D1Database, exhibitId: string, blocks: CleanBlock[]) {
	const rows = blocks.map(({ entries, ...block }, sort) => ({ ...block, sort, id: newId(), entries }));
	const entries = rows.flatMap((block) => block.entries.map((entry, sort) => ({ ...entry, sort, block_id: block.id })));
	const read = (names: string[]) => names.map((name) => `json_extract(value, '$.${name}')`).join(', ');
	return [
		stmt(db, 'DELETE FROM exhibit_block WHERE exhibit_id = ?', [exhibitId]),
		stmt(
			db,
			`INSERT INTO exhibit_block (exhibit_id, id, sort, kind, layout, title, body, attribution, start_s, end_s)
			 SELECT ?, ${read(['id', 'sort', 'kind', 'layout', 'title', 'body', 'attribution', 'start_s', 'end_s'])} FROM json_each(?)`,
			[exhibitId, JSON.stringify(rows.map(({ entries: _entries, ...block }) => block))]
		),
		stmt(
			db,
			`INSERT INTO exhibit_entry (block_id, sort, item_id, place_id, caption)
			 SELECT ${read(['block_id', 'sort', 'item_id', 'place_id', 'caption'])} FROM json_each(?)`,
			[JSON.stringify(entries)]
		)
	];
}

export async function loadExhibitParts(db: D1Database, exhibitId: string) {
	const [blocks, rows] = await Promise.all([
		all<ExhibitBlockRow>(db, 'SELECT * FROM exhibit_block WHERE exhibit_id = ? ORDER BY sort', [exhibitId]),
		all<ExhibitEntryRow>(
			db,
			`SELECT exhibit_entry.* FROM exhibit_entry JOIN exhibit_block ON exhibit_block.id = exhibit_entry.block_id
			 WHERE exhibit_block.exhibit_id = ? ORDER BY exhibit_block.sort, exhibit_entry.sort`,
			[exhibitId]
		)
	]);
	const entries = new Map<string, ExhibitEntryRow[]>(blocks.map((block) => [block.id, []]));
	for (const row of rows) entries.get(row.block_id)?.push(row);
	return { blocks, entries };
}

/** Why this exhibit is not ready to be published, or null. */
export async function unfinished(db: D1Database, exhibitId: string): Promise<string | null> {
	const { blocks, entries } = await loadExhibitParts(db, exhibitId);
	if (!blocks.some((block) => block.kind !== 'section')) return 'There is nothing in this exhibit yet.';
	const missing = blocks.flatMap((block) => missingFrom({ ...block, entries: entries.get(block.id)!.length }) ?? []);
	if (!missing.length) return null;
	return `${missing.length === 1 ? 'One part is' : `${missing.length} parts are`} not finished. Fill ${missing.length === 1 ? 'it' : 'them'} in or remove ${missing.length === 1 ? 'it' : 'them'} first.`;
}

/* ----------------------------------------------------------------- showing */

/** Picture types every browser can show. Others need the web-size copy. */
const SHOWN_IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

type Line = ExhibitMedia['lines'][number];

interface Loaded {
	item: ExhibitItem;
	/** Whether this reader may open the item's files at all. */
	open: boolean;
	lines: Line[];
}

interface ItemFileRow {
	id: string;
	item_id: string;
	role: 'original' | 'thumb';
	mime: string;
	width: number | null;
	height: number | null;
	web: number;
	words: number;
}

/**
 * Items as one reader may see them, in a handful of queries however many there
 * are. Items they may not see, and withdrawn ones, are simply not in the answer.
 * `lines` names the items whose transcripts are wanted.
 */
async function loadItems(db: D1Database, viewer: Viewer, itemIds: string[], lines: Set<string>): Promise<Map<string, Loaded>> {
	const out = new Map<string, Loaded>();
	const ids = [...new Set(itemIds)];
	if (!ids.length) return out;
	const list = JSON.stringify(ids);
	const [rows, circles, creditLines] = await Promise.all([
		all<ItemRow>(db, "SELECT * FROM item WHERE id IN (SELECT value FROM json_each(?)) AND status != 'withdrawn'", [list]),
		loadCirclesFor(db, ids),
		// An organization that keeps its own credit line gets it printed word for word.
		all<{ item_id: string; value: string }>(
			db,
			`SELECT item_field.item_id, item_field.value FROM item_field JOIN field ON field.id = item_field.field_id
			 WHERE field.shown = 1 AND lower(field.label) = 'credit line' AND item_field.item_id IN (SELECT value FROM json_each(?))`,
			[list]
		)
	]);
	const visible = rows.filter((row) => canSeeRecord(viewer, row, circles.get(row.id)!));
	const open = new Set(visible.filter((row) => canOpenFiles(viewer, row, circles.get(row.id)!)).map((row) => row.id));

	const files = open.size
		? await all<ItemFileRow>(
				db,
				`SELECT file.id, file.item_id, file.role, blob.mime, file.width, file.height, rendition.file_id IS NOT NULL AS web,
					EXISTS (SELECT 1 FROM cue WHERE cue.file_id = file.id AND cue.restricted = 0) AS words
				 FROM file JOIN blob ON blob.sha256 = file.sha256 LEFT JOIN rendition ON rendition.file_id = file.id
				 WHERE file.item_id IN (SELECT value FROM json_each(?)) ORDER BY file.item_id, file.sort, file.created_at, file.id`,
				[JSON.stringify([...open])]
			)
		: [];
	const picks = new Map<string, { image?: ItemFileRow; thumb?: ItemFileRow; media?: ItemFileRow }>();
	for (const row of visible) if (open.has(row.id)) picks.set(row.id, {});
	const thumbs = new Set(visible.map((row) => row.thumb_file_id));
	for (const file of files) {
		const pick = picks.get(file.item_id)!;
		if (file.role === 'thumb') {
			if (thumbs.has(file.id)) pick.thumb = file;
		} else if (/^(audio|video)\//.test(file.mime)) pick.media ??= file;
		else if (SHOWN_IMAGES.includes(file.mime) || (file.mime.startsWith('image/') && file.web)) pick.image ??= file;
	}
	// The same decision as when the bytes are asked for, so nothing here leads to a refusal.
	const served = await chooseFiles(
		db,
		viewer,
		[...picks.values()].flatMap((pick) => [pick.image, pick.thumb, pick.media].flatMap((file) => (file ? [file.id] : []))),
		{ original: false }
	);

	const spoken = [...picks].flatMap(([itemId, pick]) => (lines.has(itemId) && pick.media && served.has(pick.media.id) ? [{ itemId, fileId: pick.media.id }] : []));
	const words = await openLines(db, spoken);

	const credited = new Map(creditLines.map((row) => [row.item_id, row.value]));
	for (const row of visible) {
		const pick = picks.get(row.id) ?? {};
		const picture = [pick.image, pick.thumb].find((file) => file && served.get(file.id)?.mime.startsWith('image/'));
		const recording = pick.media && served.get(pick.media.id);
		out.set(row.id, {
			open: open.has(row.id),
			lines: words.get(row.id) ?? [],
			item: {
				accession: row.accession,
				title: row.title,
				kind: row.kind,
				creator: row.creator,
				date_text: row.date_text,
				date_sort: row.date_sort,
				credit: creditFor(row, credited.get(row.id)),
				content_note: row.content_note,
				image: picture ? imageOf(row, picture) : null,
				media:
					pick.media && recording
						? { id: pick.media.id, type: recording.mime.startsWith('video/') ? 'video' : 'audio', captions: pick.media.words === 1, lines: [] }
						: null
			}
		});
	}
	return out;
}

function imageOf(row: ItemRow, file: ItemFileRow): ExhibitImage {
	return { id: file.id, width: file.width, height: file.height, alt: row.alt_text.trim() || `${kindLabel(row.kind)}: ${row.title}` };
}

function creditFor(row: ItemRow, own: string | undefined): string {
	const parts = own?.trim()
		? [own, rightsLabel(row.rights)]
		: [row.creator, row.source, row.rights_holder === row.creator ? '' : row.rights_holder, rightsLabel(row.rights)];
	const clean = parts.map((part) => part.trim().replace(/\.$/, '')).filter(Boolean);
	return clean.length ? `${[...new Set(clean)].join('. ')}.` : '';
}

/** Transcript lines anyone may read: never one marked private, nor one inside a stretch the narrator kept back. */
async function openLines(db: D1Database, files: { itemId: string; fileId: string }[]): Promise<Map<string, Line[]>> {
	const out = new Map<string, Line[]>(files.map((file) => [file.itemId, []]));
	if (!files.length) return out;
	const [cues, terms] = await Promise.all([
		all<{ item_id: string; start_ms: number; end_ms: number; speaker: string; body: string }>(
			db,
			`SELECT item_id, start_ms, end_ms, speaker, body FROM cue
			 WHERE restricted = 0 AND file_id IN (SELECT value FROM json_each(?)) ORDER BY start_ms, id`,
			[JSON.stringify(files.map((file) => file.fileId))]
		),
		narratorTerms(db, files.map((file) => file.itemId))
	]);
	for (const cue of cues) {
		if (lockedByNarrator(terms.get(cue.item_id) ?? {}, cue)) continue;
		out.get(cue.item_id)?.push({ at: cue.start_ms / 1000, end: cue.end_ms / 1000, speaker: cue.speaker, text: cue.body });
	}
	return out;
}

async function narratorTerms(db: D1Database, itemIds: string[]): Promise<Map<string, NarratorTerms>> {
	const rows = await all<{ item_id: string; terms: string }>(db, 'SELECT item_id, terms FROM interview WHERE item_id IN (SELECT value FROM json_each(?))', [
		JSON.stringify(itemIds)
	]);
	return new Map(rows.map((row) => [row.item_id, readTerms(row.terms)]));
}

const between = (lines: Line[], start: number | null, end: number | null) =>
	lines.filter((line) => line.end > (start ?? 0) && (end === null || line.at < end));

/**
 * Items as this reader may see them, by id, ready for a page or another
 * website. Anything they may not see is missing from the answer. Ask for
 * `lines` to have the open words of each recording as well.
 */
export async function exhibitItems(
	db: D1Database,
	viewer: Viewer,
	itemIds: string[],
	options: { lines?: boolean } = {}
): Promise<Map<string, ExhibitItem>> {
	const loaded = await loadItems(db, viewer, itemIds, new Set(options.lines ? itemIds : []));
	return new Map(
		[...loaded].map(([id, { item, lines }]) => [id, options.lines && item.media ? { ...item, media: { ...item.media, lines } } : item] as const)
	);
}

export async function exhibitPlaces(db: D1Database, viewer: Viewer, placeIds: string[]): Promise<Map<string, ExhibitPlace>> {
	if (!placeIds.length) return new Map();
	const rows = await all<{
		id: string;
		collection_id: string;
		name: string;
		summary: string;
		lat: number | null;
		lng: number | null;
		precision: string;
		access: Access;
		circle_id: string | null;
		status: string;
	}>(db, 'SELECT * FROM place WHERE id IN (SELECT value FROM json_each(?))', [JSON.stringify([...new Set(placeIds)])]);
	return new Map(
		rows
			.filter((row) => canSeeEntity(viewer, row))
			.map((row) => [row.id, { id: row.id, name: row.name, summary: row.summary, point: shownPoint(row.precision, row.lat, row.lng) }])
	);
}

const plainWords = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Which quotes repeat something kept private: they begin at a private moment,
 * or they carry the words of a private line. A line can become private long
 * after somebody quoted it, so this is asked every time.
 */
async function privateQuotes(db: D1Database, quotes: { blockId: string; itemId: string; body: string; start: number | null }[]): Promise<Set<string>> {
	if (!quotes.length) return new Set();
	const ids = [...new Set(quotes.map((quote) => quote.itemId))];
	const [cues, terms] = await Promise.all([
		all<{ item_id: string; start_ms: number; end_ms: number; body: string }>(
			db,
			'SELECT item_id, start_ms, end_ms, body FROM cue WHERE restricted = 1 AND item_id IN (SELECT value FROM json_each(?))',
			[JSON.stringify(ids)]
		),
		narratorTerms(db, ids)
	]);
	const out = new Set<string>();
	for (const quote of quotes) {
		const moment = quote.start === null ? null : { start_ms: quote.start * 1000, end_ms: quote.start * 1000 + 1000 };
		const words = plainWords(quote.body);
		const repeats = (line: string) => line.length >= 12 && words.length >= 12 && (words.includes(line) || line.includes(words));
		const kept = cues.some(
			(cue) => cue.item_id === quote.itemId && ((moment && cue.start_ms < moment.end_ms && cue.end_ms > moment.start_ms) || repeats(plainWords(cue.body)))
		);
		if (kept || (moment && lockedByNarrator(terms.get(quote.itemId) ?? {}, moment))) out.add(quote.blockId);
	}
	return out;
}

/** An address inside the page for each room, never the same twice. */
function anchors() {
	const used = new Set(['main']);
	return (title: string, number: number) => {
		const base = slug(title) || `room-${number}`;
		let anchor = base;
		for (let n = 2; used.has(anchor); n++) anchor = `${base}-${n}`;
		used.add(anchor);
		return anchor;
	};
}

/**
 * An exhibit exactly as one reader sees it, once it is settled that they may
 * see the exhibit itself. Entries they may not see drop out, and a block with
 * nothing left goes with them.
 */
export async function exhibitFor(db: D1Database, viewer: Viewer, exhibit: ExhibitRow, collection: Pick<ExhibitCollection, 'slug' | 'title'>): Promise<ShownExhibit> {
	const { blocks: rows, entries } = await loadExhibitParts(db, exhibit.id);
	const every = [...entries.values()].flat();
	const recorded = rows.filter((row) => row.kind === 'recording').flatMap((row) => entries.get(row.id)!.flatMap((entry) => entry.item_id ?? []));
	const quotes = rows.flatMap((row) => {
		const itemId = row.kind === 'quote' ? entries.get(row.id)![0]?.item_id : null;
		return itemId ? [{ blockId: row.id, itemId, body: row.body, start: row.start_s }] : [];
	});
	const [items, places, hushed, site] = await Promise.all([
		loadItems(db, viewer, [exhibit.cover_item_id, ...every.map((entry) => entry.item_id)].filter((id) => id !== null), new Set(recorded)),
		exhibitPlaces(db, viewer, every.flatMap((entry) => entry.place_id ?? [])),
		privateQuotes(db, quotes),
		loadSite(db)
	]);
	const withPicture = (id: string | null | undefined) => {
		const found = id ? items.get(id)?.item : null;
		return found?.image ? found : null;
	};

	const show = (row: ExhibitBlockRow): ExhibitBlock | null => {
		const own = entries.get(row.id)!;
		const { layout, title, body } = row;
		const shown: Entry<ExhibitItem>[] = own.flatMap((entry) => {
			const found = entry.item_id ? items.get(entry.item_id) : null;
			return found ? [{ thing: found.item, caption: entry.caption }] : [];
		});
		if (row.kind === 'text') return title || body ? { kind: 'text', layout, title, body } : null;
		if (row.kind === 'quote') {
			// Words from an item follow that item's files, as they do in a story.
			const source = own[0]?.item_id ? items.get(own[0].item_id) : null;
			if (!body || (own.length && !source?.open) || hushed.has(row.id)) return null;
			return { kind: 'quote', layout, body, attribution: row.attribution, item: source?.item ?? null, start: source?.item.media ? row.start_s : null };
		}
		if (row.kind === 'item') return shown[0] ? { kind: 'item', layout, title, body, item: shown[0] } : null;
		if (row.kind === 'gallery') return shown.length ? { kind: 'gallery', layout, title, body, items: shown } : null;
		if (row.kind === 'compare') {
			if (shown.length === 2) return { kind: 'compare', layout, title, body, items: [shown[0], shown[1]] };
			return shown[0] ? { kind: 'item', layout: LAYOUTS.item[0], title, body, item: shown[0] } : null;
		}
		if (row.kind === 'timeline') {
			const dated = shown.toSorted((a, b) => (a.thing.date_sort ?? Infinity) - (b.thing.date_sort ?? Infinity) || 0);
			return dated.length ? { kind: 'timeline', layout, title, body, items: dated } : null;
		}
		if (row.kind === 'recording') {
			const found = own[0]?.item_id ? items.get(own[0].item_id) : null;
			if (!found?.item.media) return null;
			const media = { ...found.item.media, lines: between(found.lines, row.start_s, row.end_s) };
			return { kind: 'recording', layout, title, body, item: { thing: { ...found.item, media }, caption: own[0].caption }, start: row.start_s, end: row.end_s };
		}
		if (row.kind === 'map') {
			const seen = own.flatMap((entry) => {
				const place = entry.place_id ? places.get(entry.place_id) : null;
				return place ? [{ thing: place, caption: entry.caption }] : [];
			});
			return seen.length ? { kind: 'map', layout, title, body, places: seen } : null;
		}
		return null;
	};

	const anchor = anchors();
	const blocks: ExhibitBlock[] = [];
	let number = 0;
	for (let at = 0; at < rows.length; ) {
		const room = rows[at].kind === 'section' ? rows[at++] : null;
		const inside: ExhibitBlock[] = [];
		const from = at;
		for (; at < rows.length && rows[at].kind !== 'section'; at++) {
			const block = show(rows[at]);
			if (block) inside.push(block);
		}
		if (room) {
			number++;
			const cover = withPicture(entries.get(room.id)![0]?.item_id);
			// A room whose contents have all gone would be a title over nothing.
			const emptied = at > from && !inside.length;
			if (room.body || cover || (room.title && !emptied)) {
				blocks.push({ kind: 'section', anchor: anchor(room.title, number), layout: room.layout, title: room.title, body: room.body, cover });
			}
		}
		blocks.push(...inside);
	}

	return {
		path: `/c/${collection.slug}/exhibits/${exhibit.slug}`,
		title: exhibit.title,
		subtitle: exhibit.subtitle,
		summary: exhibit.summary,
		credits: exhibit.credits,
		look: exhibit.look,
		cover: withPicture(exhibit.cover_item_id),
		archive: site.name,
		collection: { slug: collection.slug, title: collection.title },
		blocks
	};
}

/** The exhibit's own record, if this reader may see it and the collection shows exhibits. */
export async function findExhibit(db: D1Database, viewer: Viewer, slugOrId: string, collection: ExhibitCollection): Promise<ExhibitRow | null> {
	if (!readFeatures(collection.features).exhibits) return null;
	const row = await one<ExhibitRow>(db, 'SELECT * FROM exhibit WHERE collection_id = ? AND (slug = ? OR id = ?) ORDER BY slug = ? DESC LIMIT 1', [
		collection.id,
		slugOrId,
		slugOrId,
		slugOrId
	]);
	return row && canSeeEntity(viewer, row) ? row : null;
}

export async function showExhibit(db: D1Database, viewer: Viewer, slugOrId: string, collection: ExhibitCollection): Promise<ShownExhibit | null> {
	const row = await findExhibit(db, viewer, slugOrId, collection);
	return row ? exhibitFor(db, viewer, row, collection) : null;
}

export interface ListedExhibit {
	id: string;
	slug: string;
	title: string;
	subtitle: string;
	summary: string;
	status: ExhibitRow['status'];
	published_at: number | null;
	cover: ExhibitItem | null;
}

/** Exhibits this reader may see, newest first, each with its cover if they may see that too. */
export async function listExhibits(
	db: D1Database,
	viewer: Viewer,
	collection: Pick<ExhibitCollection, 'id' | 'features'>,
	options: { published?: boolean; limit?: number } = {}
): Promise<ListedExhibit[]> {
	if (!readFeatures(collection.features).exhibits) return [];
	const access = entityClause(viewer, 'exhibit');
	const rows = await all<ExhibitRow>(
		db,
		`SELECT * FROM exhibit WHERE collection_id = ? AND ${access.sql} ${options.published ? "AND status = 'published'" : ''}
		 ORDER BY published_at IS NULL, published_at DESC, title LIMIT ?`,
		[collection.id, ...access.params, options.limit ?? 200]
	);
	const covers = await exhibitItems(db, viewer, rows.flatMap((row) => row.cover_item_id ?? []));
	return rows.map((row) => ({
		id: row.id,
		slug: row.slug,
		title: row.title,
		subtitle: row.subtitle,
		summary: row.summary,
		status: row.status,
		published_at: row.published_at,
		cover: (row.cover_item_id && covers.get(row.cover_item_id)) || null
	}));
}

/* ----------------------------------------------------------------- the Desk */

/** Someone with no more than what the exhibit itself needs: anyone, one circle's member, or a steward. */
export function audienceOf(exhibit: Pick<ExhibitRow, 'access' | 'circle_id' | 'collection_id'>): Viewer {
	return {
		memberId: null,
		name: null,
		isOwner: false,
		steward: exhibit.access === 'stewards' ? [exhibit.collection_id] : [],
		contributor: [],
		circles: exhibit.access === 'circle' && exhibit.circle_id ? [exhibit.circle_id] : []
	};
}

export interface PickItem {
	accession: string;
	title: string;
	kind: string;
	date_text: string;
	/** For the steward's own eyes: the picture as it is, whoever may see it. */
	thumb: string | null;
	media: { id: string; type: 'audio' | 'video' } | null;
	/** Whether visitors to this exhibit would see all of it, only its title, or nothing. */
	shows: 'all' | 'title' | 'nothing';
	/** Said plainly beside the item, when visitors would not see all of it. */
	note: string;
}

type PickRow = ItemRow & { picture: string | null; media_id: string | null; media_mime: string | null; files: number };

const FIRST_FILE = (types: string) => `(SELECT file.id FROM file JOIN blob ON blob.sha256 = file.sha256 WHERE file.item_id = item.id
	AND file.role = 'original' AND (${types}) ORDER BY file.sort, file.created_at, file.id LIMIT 1)`;
const PICK_COLUMNS = `item.*, COALESCE(item.thumb_file_id, ${FIRST_FILE(SHOWN_IMAGES.map((mime) => `blob.mime = '${mime}'`).join(' OR '))}) AS picture,
	${FIRST_FILE("blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%'")} AS media_id,
	(SELECT blob.mime FROM file JOIN blob ON blob.sha256 = file.sha256 WHERE file.item_id = item.id AND file.role = 'original'
		AND (blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%') ORDER BY file.sort, file.created_at, file.id LIMIT 1) AS media_mime,
	(SELECT COUNT(*) FROM file WHERE file.item_id = item.id AND file.role = 'original') AS files`;

function standing(row: PickRow, seen: Loaded | undefined): Pick<PickItem, 'shows' | 'note'> {
	const nothing = (note: string) => ({ shows: 'nothing' as const, note });
	const title = (note: string) => ({ shows: 'title' as const, note });
	if (row.status === 'withdrawn') return nothing('Withdrawn. It does not show anywhere.');
	if (!seen) {
		if (row.status === 'draft') return nothing('A draft, not public yet. Visitors will not see it until it is published.');
		if (row.status === 'review') return nothing('Waiting for review, not public yet. Visitors will not see it until it is approved.');
		if (row.record_access === 'stewards') return nothing('Only stewards can see this item. Visitors will not.');
		return nothing('Only people in chosen circles can see this item. Other visitors will not.');
	}
	if (!row.files) return title('There is no file with this record. Visitors will see its title.');
	if (!seen.open) {
		if (row.sealed_until && row.sealed_until > Date.now()) return title(`Closed until ${new Date(row.sealed_until).getUTCFullYear()}. Visitors will see only its title.`);
		return title('Its file is not open to everyone. Visitors will see only its title.');
	}
	if (row.media_id && !seen.item.media) return title('It has private parts and no public copy yet, so visitors cannot play it.');
	return { shows: 'all', note: '' };
}

async function pickItems(db: D1Database, exhibit: ExhibitRow, rows: PickRow[]): Promise<PickItem[]> {
	const seen = await loadItems(db, audienceOf(exhibit), rows.map((row) => row.id), new Set());
	return rows.map((row) => ({
		accession: row.accession,
		title: row.title,
		kind: row.kind,
		date_text: row.date_text,
		thumb: row.picture,
		media: row.media_id ? { id: row.media_id, type: row.media_mime?.startsWith('video/') ? 'video' : 'audio' } : null,
		...standing(row, seen.get(row.id))
	}));
}

/** The items already in an exhibit, for its editor. */
export async function chosenItems(db: D1Database, exhibit: ExhibitRow): Promise<PickItem[]> {
	const rows = await all<PickRow>(
		db,
		`SELECT ${PICK_COLUMNS} FROM item WHERE item.collection_id = ? AND (item.id = ? OR item.id IN (
			SELECT exhibit_entry.item_id FROM exhibit_entry JOIN exhibit_block ON exhibit_block.id = exhibit_entry.block_id WHERE exhibit_block.exhibit_id = ?))`,
		[exhibit.collection_id, exhibit.cover_item_id, exhibit.id]
	);
	return pickItems(db, exhibit, rows);
}

export const PICK_PAGE = 48;

/** One page of the picker. Every word typed has to be somewhere in the record. */
export async function searchToPick(db: D1Database, exhibit: ExhibitRow, options: { q: string; only: '' | 'pictures' | 'recordings'; page: number }) {
	const words = options.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
	const record = "lower(item.accession || ' ' || item.local_id || ' ' || item.title || ' ' || item.creator || ' ' || item.date_text || ' ' || item.place || ' ' || item.series || ' ' || item.summary)";
	const kinds = { '': '', recordings: `AND ${HAS_MEDIA}`, pictures: `AND ${FIRST_FILE("blob.mime LIKE 'image/%'")} IS NOT NULL` }[options.only];
	const rows = await all<PickRow>(
		db,
		`SELECT ${PICK_COLUMNS} FROM item WHERE item.collection_id = ? AND item.status != 'withdrawn' ${kinds}
			${words.map(() => `AND instr(${record}, ?) > 0`).join(' ')}
		 ORDER BY item.date_sort IS NULL, item.date_sort, item.accession LIMIT ? OFFSET ?`,
		[exhibit.collection_id, ...words, PICK_PAGE + 1, options.page * PICK_PAGE]
	);
	return { items: await pickItems(db, exhibit, rows.slice(0, PICK_PAGE)), more: rows.length > PICK_PAGE };
}

export interface PickPlace {
	id: string;
	name: string;
	shows: 'all' | 'title' | 'nothing';
	note: string;
}

export async function placesToPick(db: D1Database, exhibit: ExhibitRow): Promise<PickPlace[]> {
	const rows = await all<{ id: string; name: string; status: string }>(db, 'SELECT id, name, status FROM place WHERE collection_id = ? ORDER BY name COLLATE NOCASE', [
		exhibit.collection_id
	]);
	const seen = await exhibitPlaces(db, audienceOf(exhibit), rows.map((row) => row.id));
	return rows.map(({ id, name, status }) => {
		const place = seen.get(id);
		if (!place) {
			const why = status === 'published' ? 'Not everyone may see this place, so visitors will not.' : 'Not public yet. Visitors will not see it until it is published.';
			return { id, name, shows: 'nothing', note: why };
		}
		if (!place.point) return { id, name, shows: 'title', note: 'Its location is kept off maps. Visitors will see its name beside the map.' };
		return { id, name, shows: 'all', note: '' };
	});
}
