/**
 * Pieces of a map. The world is cut into squares ("tiles"): one square at zoom 0,
 * four at zoom 1, and so on down to zoom 15, where a square is about a
 * kilometer wide. A PMTiles file holds many of them with lists of where each one
 * starts. This file works out which squares a set of places needs, reads those
 * lists, and writes a small file of the same kind. https://docs.protomaps.com/pmtiles
 */
import { gunzipSync, gzipSync } from 'fflate';
import { bytesToHeader, readVarint, zxyToTileId, type Entry, type Header } from 'pmtiles';
import type { Point } from './geo.ts';
import { boxAround, type Box } from './streets.ts';

/** The closest look the map of the world holds. */
export const DEEPEST = 15;
/** Squares in one map at most. A town needs about 60. */
const MOST_TILES = 1400;
/** Squares of one zoom that may cover the whole area. Past this, only the ground close to each place is kept. */
const MOST_WHOLE = 130;
/** From this zoom down to one before the deepest, a ring of extra squares is kept, because a screen shows more than the area itself. */
const RING_FROM = 12;
/** Web maps stop here, short of the poles. */
const EDGE = 85.0511;

export type Tile = [z: number, x: number, y: number];

/** Which square a point is in. */
export function tileAt({ lat, lng }: Point, z: number): Tile {
	const n = 2 ** z;
	const up = (Math.max(-EDGE, Math.min(EDGE, lat)) * Math.PI) / 180;
	const hold = (value: number) => Math.max(0, Math.min(n - 1, Math.floor(value)));
	return [z, hold(((lng + 180) / 360) * n), hold(((1 - Math.asinh(Math.tan(up)) / Math.PI) / 2) * n)];
}

/** The rows and columns of squares over a box: left, top, right, bottom. */
function cover([south, west, north, east]: Box, z: number, ring: number): [number, number, number, number] {
	const [, left, top] = tileAt({ lat: north, lng: west }, z);
	const [, right, bottom] = tileAt({ lat: south, lng: east }, z);
	const last = 2 ** z - 1;
	return [Math.max(0, left - ring), Math.max(0, top - ring), Math.min(last, right + ring), Math.min(last, bottom + ring)];
}

export interface Area {
	box: Box;
	/** The closest zoom in it. */
	deepest: number;
	/** Ids in the order a PMTiles file keeps them. */
	ids: number[];
}

/**
 * The squares for these places. A town gets every zoom for the box around it.
 * Places spread over a state or the world get the whole area from far off, and
 * full detail only close around each place. If that is still too much, the
 * closest looks are left out until it fits.
 */
export function areaFor(points: Point[], most = MOST_TILES, limit = DEEPEST): Area | null {
	const box = boxAround(points, Infinity);
	if (!box) return null;
	const ids = new Set<number>();
	let deepest = 0;
	for (let z = 0; z <= limit; z++) {
		const ring = z >= RING_FROM && z < DEEPEST ? 1 : 0;
		const [left, top, right, bottom] = cover(box, z, ring);
		const boxes = (right - left + 1) * (bottom - top + 1) <= MOST_WHOLE ? [box] : points.map((point) => boxAround([point])!);
		const level = new Set<number>();
		for (const one of boxes) {
			const [l, t, r, b] = cover(one, z, ring);
			for (let x = l; x <= r; x++) for (let y = t; y <= b; y++) level.add(zxyToTileId(z, x, y));
			if (ids.size + level.size > most) break;
		}
		if (ids.size + level.size > most) break;
		for (const id of level) ids.add(id);
		deepest = z;
	}
	return { box, deepest, ids: [...ids].sort((a, b) => a - b) };
}

/** Reads a list of where squares start. */
export function readDirectory(packed: Uint8Array): Entry[] {
	const from = { buf: gunzipSync(packed), pos: 0 };
	const count = readVarint(from);
	const entries: Entry[] = [];
	let tileId = 0;
	for (let i = 0; i < count; i++) entries.push({ tileId: (tileId += readVarint(from)), offset: 0, length: 0, runLength: 1 });
	for (const entry of entries) entry.runLength = readVarint(from);
	for (const entry of entries) entry.length = readVarint(from);
	entries.forEach((entry, i) => {
		const value = readVarint(from);
		// Nought means "straight after the one before".
		entry.offset = value === 0 && i > 0 ? entries[i - 1].offset + entries[i - 1].length : value - 1;
	});
	return entries;
}

export function writeDirectory(entries: Entry[]): Uint8Array {
	const out: number[] = [];
	const put = (value: number) => {
		while (value > 127) {
			out.push((value % 128) + 128);
			value = Math.floor(value / 128);
		}
		out.push(value);
	};
	put(entries.length);
	entries.forEach((entry, i) => put(entry.tileId - (entries[i - 1]?.tileId ?? 0)));
	entries.forEach((entry) => put(entry.runLength));
	entries.forEach((entry) => put(entry.length));
	entries.forEach((entry, i) => put(i > 0 && entry.offset === entries[i - 1].offset + entries[i - 1].length ? 0 : entry.offset + 1));
	return gzipSync(Uint8Array.from(out), { mtime: 0 });
}

export interface Stretch {
	offset: number;
	length: number;
}

/**
 * Joins pieces of a file into few enough stretches to ask for. Asking for a
 * little that is not needed is cheaper than asking again, so the smallest gaps
 * are closed first and only the widest are left out.
 */
export function joinStretches(pieces: Stretch[], most: number, near = 64 * 1024): Stretch[] {
	const inOrder = pieces.toSorted((a, b) => a.offset - b.offset);
	const joined: Stretch[] = [];
	for (const { offset, length } of inOrder) {
		const last = joined.at(-1);
		if (last && offset <= last.offset + last.length + near) last.length = Math.max(last.length, offset + length - last.offset);
		else joined.push({ offset, length });
	}
	if (joined.length <= most) return joined;
	const gaps = joined.slice(1).map((one, i) => ({ at: i + 1, wide: one.offset - joined[i].offset - joined[i].length }));
	const cuts = new Set(gaps.sort((a, b) => b.wide - a.wide).slice(0, most - 1).map(({ at }) => at));
	const out: Stretch[] = [];
	joined.forEach((one, i) => {
		const last = out.at(-1);
		if (last && !cuts.has(i)) last.length = one.offset + one.length - last.offset;
		else out.push({ ...one });
	});
	return out;
}

/** The start of the file: this many bytes hold its header and its first list. */
export const HEAD = 16384;
const HEADER = 127;

/** Reads the header, or null if this is not a map Storywell can use. */
export function readHeader(bytes: Uint8Array): Header | null {
	try {
		const header = bytesToHeader(bytes.slice(0, HEADER).buffer);
		// Vector squares, with everything packed as gzip.
		return header.specVersion === 3 && header.tileType === 1 && header.internalCompression === 2 && header.tileCompression === 2 ? header : null;
	} catch {
		return null;
	}
}

export interface Kept {
	id: number;
	/** Squares with the same key hold the same thing, such as open sea, and are kept once. */
	key: string | number;
	bytes: Uint8Array;
}

/** Writes a PMTiles file. `kept` is in the order of the ids. */
export function writeArchive(kept: Kept[], about: { box: Box; metadata: Record<string, unknown>; zooms: [number, number] }): Uint8Array<ArrayBuffer> {
	const entries: Entry[] = [];
	const contents = new Map<string | number, Stretch & { bytes: Uint8Array }>();
	let end = 0;
	for (const { id, key, bytes } of kept) {
		let content = contents.get(key);
		if (!content) {
			content = { offset: end, length: bytes.length, bytes };
			contents.set(key, content);
			end += bytes.length;
		}
		const last = entries.at(-1);
		if (last && last.offset === content.offset && last.tileId + last.runLength === id) last.runLength++;
		else entries.push({ tileId: id, offset: content.offset, length: content.length, runLength: 1 });
	}
	const root = writeDirectory(entries);
	if (HEADER + root.length > HEAD) throw new RangeError('Too many pieces for one list.');
	const metadata = gzipSync(new TextEncoder().encode(JSON.stringify(about.metadata)), { mtime: 0 });
	const start = HEADER + root.length + metadata.length;
	const out = new Uint8Array(start + end);
	const view = new DataView(out.buffer);
	out.set(new TextEncoder().encode('PMTiles'));
	out[7] = 3;
	const [south, west, north, east] = about.box;
	[HEADER, root.length, HEADER + root.length, metadata.length, start, 0, start, end, kept.length, entries.length, contents.size].forEach((value, i) => view.setBigUint64(8 + i * 8, BigInt(value), true));
	// In order, gzip lists, gzip squares, vector.
	out.set([1, 2, 2, 1, ...about.zooms], 96);
	[west, south, east, north].forEach((value, i) => view.setInt32(102 + i * 4, Math.round(value * 1e7), true));
	out[118] = about.zooms[1];
	[(west + east) / 2, (south + north) / 2].forEach((value, i) => view.setInt32(119 + i * 4, Math.round(value * 1e7), true));
	out.set(root, HEADER);
	out.set(metadata, HEADER + root.length);
	for (const { offset, bytes } of contents.values()) out.set(bytes, start + offset);
	return out;
}
