import { canOpenFiles, canSeeEntity, canSeeRecord, loadItemCircles, type Access, type Viewer } from './access.ts';
import { checkedCue } from './cues.ts';
import { all, newId, one, placeholders, stmt } from './db.ts';
import { featureOn } from './features.ts';
import type { ItemRow } from './items.ts';
import { shownPoint } from '../shared/geo.ts';

export const BLOCK_KINDS = ['heading', 'text', 'item', 'quote', 'place'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export interface StoryRow {
	id: string;
	collection_id: string;
	slug: string;
	title: string;
	summary: string;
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

export interface BlockRow {
	id: string;
	story_id: string;
	sort: number;
	kind: BlockKind;
	body: string;
	item_id: string | null;
	place_id: string | null;
	at: number | null;
	caption: string;
	attribution: string;
}

/** What the editor sends. Items are named by number, places by id. */
export interface BlockInput {
	kind: BlockKind;
	body?: string;
	accession?: string;
	place_id?: string;
	at?: number | null;
	caption?: string;
	attribution?: string;
}

const clip = (value: unknown, max: number) => String(value ?? '').slice(0, max);

/** Checks every block against this collection, so a story never points outside it. */
export async function cleanBlocks(db: D1Database, collectionId: string, input: unknown): Promise<{ blocks: Omit<BlockRow, 'id' | 'story_id'>[] } | { problem: string }> {
	if (!Array.isArray(input) || input.length > 300) return { problem: 'A story can hold up to 300 blocks.' };
	const accessions = [...new Set(input.map((block: BlockInput) => clip(block?.accession, 40).trim()).filter(Boolean))];
	const placeIds = [...new Set(input.map((block: BlockInput) => clip(block?.place_id, 40)).filter(Boolean))];
	const items = accessions.length
		? await all<{ id: string; accession: string }>(
				db,
				`SELECT id, accession FROM item WHERE collection_id = ? AND accession IN (${placeholders(accessions)})`,
				[collectionId, ...accessions]
			)
		: [];
	const places = placeIds.length
		? await all<{ id: string }>(db, `SELECT id FROM place WHERE collection_id = ? AND id IN (${placeholders(placeIds)})`, [collectionId, ...placeIds])
		: [];
	const blocks: Omit<BlockRow, 'id' | 'story_id'>[] = [];
	for (const [index, raw] of (input as BlockInput[]).entries()) {
		const kind = BLOCK_KINDS.find((k) => k === raw?.kind);
		if (!kind) return { problem: 'One of the blocks is not a kind Storywell knows.' };
		const accession = clip(raw.accession, 40).trim();
		const item = accession ? items.find((row) => row.accession.toLowerCase() === accession.toLowerCase()) : null;
		if (accession && !item) return { problem: `There is no item ${accession} in this collection.` };
		if (kind === 'item' && !item) return { problem: 'Each item block needs an item number.' };
		const place = raw.place_id ? places.find((row) => row.id === raw.place_id) : null;
		if (kind === 'place' && !place) return { problem: 'Each place block needs a place.' };
		const at = Number(raw.at);
		blocks.push({
			sort: index,
			kind,
			body: clip(raw.body, kind === 'text' ? 20000 : 4000).trim(),
			item_id: item?.id ?? null,
			place_id: kind === 'place' ? place!.id : null,
			at: Number.isFinite(at) && at >= 0 && raw.at !== null && raw.at !== undefined && String(raw.at) !== '' ? Math.floor(at) : null,
			caption: clip(raw.caption, 1000).trim(),
			attribution: clip(raw.attribution, 300).trim()
		});
	}
	return { blocks };
}

export function blockStatements(db: D1Database, storyId: string, blocks: Omit<BlockRow, 'id' | 'story_id'>[]) {
	return [
		stmt(db, 'DELETE FROM story_block WHERE story_id = ?', [storyId]),
		...blocks.map((block) =>
			stmt(
				db,
				`INSERT INTO story_block (id, story_id, sort, kind, body, item_id, place_id, at, caption, attribution) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[newId(), storyId, block.sort, block.kind, block.body, block.item_id, block.place_id, block.at, block.caption, block.attribution]
			)
		)
	];
}

export interface ShownItem {
	accession: string;
	title: string;
	kind: string;
	date_text: string;
	thumb: string | null;
	/** What the picture shows, for people who cannot see it. */
	alt: string;
	open: boolean;
	interview: boolean;
	canListen: boolean;
}

/** An item as one reader may see it, or null if they may not see it at all. */
export async function itemFor(db: D1Database, viewer: Viewer, itemId: string | null, cache = new Map<string, ShownItem | null>()) {
	if (!itemId) return null;
	if (cache.has(itemId)) return cache.get(itemId)!;
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [itemId]);
	let shown: ShownItem | null = null;
	if (item && item.status !== 'withdrawn') {
		const circles = await loadItemCircles(db, item.id);
		if (canSeeRecord(viewer, item, circles)) {
			const open = canOpenFiles(viewer, item, circles);
			const interview = (await one(db, 'SELECT 1 FROM interview WHERE item_id = ?', [item.id])) !== null;
			shown = {
				accession: item.accession,
				title: item.title,
				kind: item.kind,
				date_text: item.date_text,
				thumb: open ? item.thumb_file_id : null,
				alt: open ? item.alt_text : '',
				open,
				interview,
				canListen: open && interview
			};
		}
	}
	cache.set(itemId, shown);
	return shown;
}

export interface ShownPlace {
	id: string;
	name: string;
	summary: string;
	point: { lat: number; lng: number; approximate: boolean } | null;
}

export async function placeFor(db: D1Database, viewer: Viewer, placeId: string | null): Promise<ShownPlace | null> {
	if (!placeId) return null;
	const place = await one<{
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
	}>(db, `SELECT * FROM place WHERE id = ? AND ${featureOn('place', 'places')}`, [placeId]);
	if (!place || !canSeeEntity(viewer, place)) return null;
	return { id: place.id, name: place.name, summary: place.summary, point: shownPoint(place.precision, place.lat, place.lng) };
}

export type ShownBlock =
	| { kind: 'heading'; body: string }
	| { kind: 'text'; body: string }
	| { kind: 'item'; item: ShownItem; caption: string }
	| { kind: 'quote'; body: string; attribution: string; item: ShownItem | null; at: number | null }
	| { kind: 'place'; place: ShownPlace; caption: string };

/** Each block as this reader may see it. Anything they may not see simply drops out. */
export async function blocksFor(db: D1Database, viewer: Viewer, storyId: string): Promise<ShownBlock[]> {
	const rows = await all<BlockRow>(db, 'SELECT * FROM story_block WHERE story_id = ? ORDER BY sort', [storyId]);
	const cache = new Map<string, ShownItem | null>();
	const out: ShownBlock[] = [];
	for (const row of rows) {
		if (row.kind === 'heading' || row.kind === 'text') {
			if (row.body) out.push({ kind: row.kind, body: row.body });
		} else if (row.kind === 'item') {
			const item = await itemFor(db, viewer, row.item_id, cache);
			if (item) out.push({ kind: 'item', item, caption: row.caption });
		} else if (row.kind === 'quote') {
			// A quote drawn from an item is the item's words, so it follows the item's files.
			const item = row.item_id ? await itemFor(db, viewer, row.item_id, cache) : null;
			if (row.item_id && !item?.open) continue;
			if (row.item_id && row.at !== null && (await privateAt(db, row.item_id, row.at))) continue;
			if (row.body) out.push({ kind: 'quote', body: row.body, attribution: row.attribution, item, at: item?.canListen ? row.at : null });
		} else {
			const place = await placeFor(db, viewer, row.place_id);
			if (place) out.push({ kind: 'place', place, caption: row.caption });
		}
	}
	return out;
}

/**
 * Whether a moment in a recording falls in a line or stretch kept private, or in
 * a transcript written by software that nobody has checked yet.
 */
async function privateAt(db: D1Database, itemId: string, second: number): Promise<boolean> {
	const ms = second * 1000;
	const line = await one(db, 'SELECT 1 FROM cue WHERE item_id = ? AND restricted = 1 AND start_ms <= ? AND end_ms > ? LIMIT 1', [itemId, ms + 999, ms]);
	if (line) return true;
	const unchecked = await one(db, `SELECT 1 FROM cue WHERE item_id = ? AND start_ms <= ? AND end_ms > ? AND NOT ${checkedCue()} LIMIT 1`, [itemId, ms + 999, ms]);
	if (unchecked) return true;
	const interview = await one<{ terms: string }>(db, 'SELECT terms FROM interview WHERE item_id = ?', [itemId]);
	const ranges: [number, number][] = JSON.parse(interview?.terms || '{}').private_ranges ?? [];
	return ranges.some(([from, to]) => ms + 999 >= from && ms < to);
}

export function storySlug(title: string): string {
	return (
		title
			.normalize('NFD')
			.replace(/\p{M}/gu, '')
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, 60) || 'story'
	);
}
