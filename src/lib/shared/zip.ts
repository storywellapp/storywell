/**
 * Just enough of the ZIP format to put files that are already squeezed, such as
 * photographs and sound, into one download without reading them twice. Sizes and
 * places beyond 4 GB use the ZIP64 form, which every current system opens.
 */
export interface ZipEntry {
	path: string;
	size: number;
	crc32: number;
	/** Where its header begins in the ZIP file. */
	offset: number;
	at: Date;
}

const BIG = 0xffffffff;
const UTF8 = 0x0800;

const dosTime = (at: Date) => ((at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1)) & 0xffff;
const dosDate = (at: Date) => (((Math.max(1980, at.getFullYear()) - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()) & 0xffff;

function pack(parts: [bytes: 2 | 4 | 8, value: number][], ...tail: Uint8Array[]): Uint8Array<ArrayBuffer> {
	const head = parts.reduce((sum, [bytes]) => sum + bytes, 0);
	const out = new Uint8Array(head + tail.reduce((sum, one) => sum + one.length, 0));
	const view = new DataView(out.buffer);
	let at = 0;
	for (const [bytes, value] of parts) {
		if (bytes === 2) view.setUint16(at, value, true);
		else if (bytes === 4) view.setUint32(at, value, true);
		else view.setBigUint64(at, BigInt(value), true);
		at += bytes;
	}
	for (const one of tail) {
		out.set(one, at);
		at += one.length;
	}
	return out;
}

/** What goes right before the file's own bytes. */
export function zipHeader(entry: ZipEntry): Uint8Array<ArrayBuffer> {
	const name = new TextEncoder().encode(entry.path);
	const big = entry.size >= BIG;
	const extra = big ? pack([[2, 1], [2, 16], [8, entry.size], [8, entry.size]]) : new Uint8Array();
	return pack(
		[
			[4, 0x04034b50],
			[2, big ? 45 : 20],
			[2, UTF8],
			[2, 0],
			[2, dosTime(entry.at)],
			[2, dosDate(entry.at)],
			[4, entry.crc32],
			[4, big ? BIG : entry.size],
			[4, big ? BIG : entry.size],
			[2, name.length],
			[2, extra.length]
		],
		name,
		extra
	);
}

/** The list at the end, which is what programs read first. `start` is where it begins. */
export function zipEnd(entries: ZipEntry[], start: number): Uint8Array<ArrayBuffer>[] {
	const list = entries.map((entry) => {
		const name = new TextEncoder().encode(entry.path);
		const bigSize = entry.size >= BIG;
		const bigOffset = entry.offset >= BIG;
		const wide: [8, number][] = [...(bigSize ? ([[8, entry.size], [8, entry.size]] as [8, number][]) : []), ...(bigOffset ? ([[8, entry.offset]] as [8, number][]) : [])];
		const extra = wide.length ? pack([[2, 1], [2, wide.length * 8], ...wide]) : new Uint8Array();
		const needs = wide.length ? 45 : 20;
		return pack(
			[
				[4, 0x02014b50],
				[2, needs],
				[2, needs],
				[2, UTF8],
				[2, 0],
				[2, dosTime(entry.at)],
				[2, dosDate(entry.at)],
				[4, entry.crc32],
				[4, bigSize ? BIG : entry.size],
				[4, bigSize ? BIG : entry.size],
				[2, name.length],
				[2, extra.length],
				[2, 0],
				[2, 0],
				[2, 0],
				[4, 0],
				[4, bigOffset ? BIG : entry.offset]
			],
			name,
			extra
		);
	});
	const size = list.reduce((sum, one) => sum + one.length, 0);
	const wide = start >= BIG || size >= BIG || entries.length >= 0xffff;
	const end = pack([
		[4, 0x06054b50],
		[2, 0],
		[2, 0],
		[2, Math.min(entries.length, 0xffff)],
		[2, Math.min(entries.length, 0xffff)],
		[4, wide ? BIG : size],
		[4, wide ? BIG : start],
		[2, 0]
	]);
	if (!wide) return [...list, end];
	return [
		...list,
		pack([[4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, entries.length], [8, entries.length], [8, size], [8, start]]),
		pack([[4, 0x07064b50], [4, 0], [8, start + size], [4, 1]]),
		end
	];
}
