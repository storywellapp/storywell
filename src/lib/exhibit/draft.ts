/**
 * An exhibit while it is being made. It is stored as one flat list, but people
 * think in rooms, so the Desk works with rooms and turns them back into a list
 * to save.
 */
import { missingFrom, type ExhibitBlockInput } from './parts.ts';
import { LAYOUTS, type ExhibitBlockKind } from './types.ts';
import { formatTime } from '../shared/transcript.ts';

export interface DraftEntry {
	key: number;
	accession: string;
	place_id: string;
	caption: string;
}

export interface DraftBlock {
	key: number;
	kind: Exclude<ExhibitBlockKind, 'section'>;
	layout: string;
	title: string;
	body: string;
	attribution: string;
	/** Times stay as they were typed, so a half-typed one is never lost. */
	start: string;
	end: string;
	entries: DraftEntry[];
}

export interface DraftRoom {
	key: number;
	/** False only for things that come before the first room. */
	named: boolean;
	layout: string;
	title: string;
	body: string;
	/** The number of the item whose picture opens the room. */
	cover: string;
	blocks: DraftBlock[];
}

let next = 1;
export const newKey = () => next++;

const asTyped = (value: ExhibitBlockInput['start']) => (typeof value === 'number' ? formatTime(value * 1000) : (value ?? ''));

export const newEntry = (entry: { accession?: string; place_id?: string; caption?: string }): DraftEntry => ({
	key: newKey(),
	accession: entry.accession ?? '',
	place_id: entry.place_id ?? '',
	caption: entry.caption ?? ''
});

export function newBlock(input: ExhibitBlockInput & { kind: DraftBlock['kind'] }): DraftBlock {
	return {
		key: newKey(),
		kind: input.kind,
		layout: input.layout || LAYOUTS[input.kind][0],
		title: input.title ?? '',
		body: input.body ?? '',
		attribution: input.attribution ?? '',
		start: asTyped(input.start),
		end: asTyped(input.end),
		entries: (input.entries ?? []).map(newEntry)
	};
}

export function newRoom(input: Partial<ExhibitBlockInput> = {}, named = true): DraftRoom {
	return {
		key: newKey(),
		named,
		layout: input.layout || LAYOUTS.section[0],
		title: input.title ?? '',
		body: input.body ?? '',
		cover: input.entries?.[0]?.accession ?? '',
		blocks: []
	};
}

export function toRooms(blocks: ExhibitBlockInput[]): DraftRoom[] {
	const rooms: DraftRoom[] = [];
	for (const block of blocks) {
		if (block.kind === 'section') rooms.push(newRoom(block));
		else {
			if (!rooms.length) rooms.push(newRoom({}, false));
			rooms[rooms.length - 1].blocks.push(newBlock({ ...block, kind: block.kind }));
		}
	}
	return rooms;
}

export function toBlocks(rooms: DraftRoom[]): ExhibitBlockInput[] {
	return rooms.flatMap((room) => [
		...(room.named
			? [{ kind: 'section' as const, layout: room.layout, title: room.title, body: room.body, entries: room.cover ? [{ accession: room.cover }] : [] }]
			: []),
		...room.blocks.map((block) => ({
			kind: block.kind,
			layout: block.layout,
			title: block.title,
			body: block.body,
			attribution: block.attribution,
			start: block.start,
			end: block.end,
			entries: block.entries.map(({ accession, place_id, caption }) => (block.kind === 'map' ? { place_id, caption } : { accession, caption }))
		}))
	]);
}

export const blockMissing = (block: DraftBlock) => missingFrom({ ...block, entries: block.entries.length });
export const roomMissing = (room: DraftRoom) => (room.named ? missingFrom({ kind: 'section', title: room.title, body: room.body, entries: 0 }) : null);

/** Where the nth saved block sits, so a problem the server found can be shown beside it. */
export function locate(rooms: DraftRoom[], index: number): { room: DraftRoom; block: DraftBlock | null } | null {
	let at = 0;
	for (const room of rooms) {
		if (room.named && at++ === index) return { room, block: null };
		if (index < at + room.blocks.length) return { room, block: room.blocks[index - at] };
		at += room.blocks.length;
	}
	return null;
}
