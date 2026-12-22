// Builds very small picture files with or without a location inside, so no real
// photograph of a real place is needed to test that places stay hidden.

const bytes = (...parts) => Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part))));
const u16 = (value, little) => {
	const out = Buffer.alloc(2);
	little ? out.writeUInt16LE(value) : out.writeUInt16BE(value);
	return out;
};
const u32 = (value, little) => {
	const out = Buffer.alloc(4);
	little ? out.writeUInt32LE(value) : out.writeUInt32BE(value);
	return out;
};

/** An EXIF block: a TIFF header, one directory, and a second one for the place. */
export function exif({ place, empty = false, little = true, extra = [[0x0112, 1]] }) {
	const entry = (tag, type, count, value) => bytes(u16(tag, little), u16(type, little), u32(count, little), value);
	const short = (value) => bytes(u16(value, little), [0, 0]);
	const entries = [...extra.map(([tag, value]) => entry(tag, 3, 1, short(value))), ...(place ? [[0x8825]] : [])].filter(Buffer.isBuffer);
	const count = entries.length + (place ? 1 : 0);
	const gps = 8 + 2 + count * 12 + 4;
	const values = gps + 2 + 4 * 12 + 4;
	const directory = bytes(u16(count, little), ...entries, ...(place ? [entry(0x8825, 4, 1, u32(gps, little))] : []), u32(0, little));
	const head = bytes(little ? 'II*\0' : 'MM\0*', u32(8, little));
	if (!place) return bytes(head, directory);
	const angle = (degrees, minutes) => bytes(...[degrees, 1, minutes, 1, 0, 1].map((n) => u32(empty ? 0 : n, little)));
	return bytes(
		head,
		directory,
		u16(4, little),
		entry(1, 2, 2, 'N\0\0\0'),
		entry(2, 5, 3, u32(values, little)),
		entry(3, 2, 2, 'W\0\0\0'),
		entry(4, 5, 3, u32(values + 24, little)),
		u32(0, little),
		angle(12, 34),
		angle(45, 6)
	);
}

export const tiff = ({ place, little = true }) => exif({ place, little, extra: [[256, 1], [257, 1]] });

const segment = (marker, data) => bytes([0xff, marker], u16(data.length + 2, false), data);
export function jpeg({ exif, xmp } = {}) {
	return bytes(
		[0xff, 0xd8],
		segment(0xe0, bytes('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0])),
		...(exif ? [segment(0xe1, bytes('Exif\0\0', exif))] : []),
		...(xmp ? [segment(0xe1, bytes('http://ns.adobe.com/xap/1.0/\0', xmp))] : []),
		segment(0xda, bytes([1, 1, 0, 0, 63, 0])),
		[1, 2, 3, 0xff, 0xd9]
	);
}

/** Adds an EXIF block to a real JPEG, right after its start. */
export const withPlace = (original) => bytes([0xff, 0xd8], segment(0xe1, bytes('Exif\0\0', exif({ place: true }))), original.subarray(2));

const chunk = (kind, data) => bytes(u32(data.length, false), kind, data, [0, 0, 0, 0]);
export const png = ({ exif, xmp } = {}) =>
	bytes(
		'\x89PNG\r\n\x1a\n',
		chunk('IHDR', Buffer.alloc(13)),
		...(xmp ? [chunk('iTXt', bytes('XML:com.adobe.xmp\0\0\0\0\0', xmp))] : []),
		chunk('IDAT', Buffer.alloc(40)),
		...(exif ? [chunk('eXIf', exif)] : []),
		chunk('IEND', Buffer.alloc(0))
	);

const part = (kind, data) => bytes(kind, u32(data.length, true), data, data.length % 2 ? [0] : []);
export function webp({ exif, xmp } = {}) {
	const body = bytes('WEBP', part('VP8 ', Buffer.alloc(21)), ...(exif ? [part('EXIF', exif)] : []), ...(xmp ? [part('XMP ', Buffer.from(xmp))] : []));
	return bytes('RIFF', u32(body.length, true), body);
}

const box = (kind, data) => bytes(u32(data.length + 8, false), kind, data);
export const heic = ({ exif, named = Boolean(exif) } = {}) =>
	bytes(
		box('ftyp', bytes('heic', u32(0, false), 'mif1heic')),
		box('meta', bytes(Buffer.alloc(4), named ? box('infe', bytes([2, 0, 0, 0, 0, 1, 0, 0], 'Exif\0')) : Buffer.alloc(8))),
		box('mdat', exif ? bytes(u32(6, false), 'Exif\0\0', exif) : Buffer.alloc(32))
	);
