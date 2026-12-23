// A small invented map of the world, in the layout the real one has, so that no
// test asks the real service. Every square holds a bit of land and one street
// named after the square it is in.

import { gzipSync } from 'node:zlib';
import { tileIdToZxy } from 'pmtiles';
import { areaFor, writeDirectory } from '../../src/lib/shared/tiles.ts';

const number = (value) => {
	const out = [];
	for (; value > 127; value = Math.floor(value / 128)) out.push((value % 128) + 128);
	return [...out, value];
};
const field = (id, bytes) => [...number(id * 8 + 2), ...number(bytes.length), ...bytes];
const plain = (id, value) => [...number(id * 8), ...number(value)];
const words = (text) => [...Buffer.from(text)];
const zigzag = (value) => (value < 0 ? -value * 2 - 1 : value * 2);

/** One layer with one shape. `steps` are moves from the top left corner. */
function layer(name, type, steps, tags) {
	const keys = Object.keys(tags);
	const geometry = [9, ...steps[0].map(zigzag), ((steps.length - 1) << 3) | 2, ...steps.slice(1).flat().map(zigzag), ...(type === 3 ? [15] : [])];
	const feature = [...field(2, keys.flatMap((_, i) => [i, i])), ...plain(3, type), ...field(4, geometry.flatMap(number))];
	return field(3, [...plain(15, 2), ...field(1, words(name)), ...field(2, feature), ...keys.flatMap((key) => field(3, words(key))), ...keys.flatMap((key) => field(4, field(1, words(String(tags[key]))))), ...plain(5, 4096)]);
}

/** What one square holds, unpacked. */
export function square(id) {
	const [z, x, y] = tileIdToZxy(id);
	return Buffer.from([
		...layer('earth', 3, [[0, 0], [4096, 0], [0, 4096], [-4096, 0]], { kind: 'earth' }),
		...layer('roads', 2, [[0, 2048], [2048, 100], [2048, -100]], { kind: 'major_road', kind_detail: 'primary', name: `Test Street ${z}/${x}/${y}` })
	]);
}

/** A PMTiles file with the squares around these points, and lists that point to further lists, as in the real one. */
export function world(points, { perList = 25, gap = 0 } = {}) {
	const ids = areaFor(points).ids;
	const packed = ids.map((id) => gzipSync(square(id)));
	let at = 0;
	const entries = ids.map((tileId, i) => {
		const entry = { tileId, offset: at, length: packed[i].length, runLength: 1 };
		// As in the real one, neighbors lie side by side, and the rest of the world lies between here and there.
		at += packed[i].length + (ids[i + 1] - tileId > 64 ? gap : 0);
		return entry;
	});
	const lists = [];
	const root = [];
	let listAt = 0;
	for (let from = 0; from < entries.length; from += perList) {
		const list = writeDirectory(entries.slice(from, from + perList));
		root.push({ tileId: entries[from].tileId, offset: listAt, length: list.length, runLength: 0 });
		listAt += list.length;
		lists.push(list);
	}
	const first = writeDirectory(root);
	const start = 16384;
	const file = Buffer.alloc(start + listAt + at);
	file.write('PMTiles', 0);
	file[7] = 3;
	[127, first.length, 127 + first.length, 0, start, listAt, start + listAt, at, ids.length, ids.length, ids.length].forEach((value, i) => file.writeBigUInt64LE(BigInt(value), 8 + i * 8));
	Buffer.from([1, 2, 2, 1, 0, 15]).copy(file, 96);
	Buffer.from(first).copy(file, 127);
	Buffer.concat(lists).copy(file, start);
	packed.forEach((bytes, i) => bytes.copy(file, start + listAt + entries[i].offset));
	return file;
}

/** Answers a request for part of a file: status, headers and bytes. */
export function partOf(file, range) {
	const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(range ?? '') ?? [];
	if (from === undefined) return [200, {}, file];
	const end = Math.min(Number(to), file.length - 1);
	return [206, { 'content-range': `bytes ${from}-${end}/${file.length}` }, file.subarray(Number(from), end + 1)];
}
