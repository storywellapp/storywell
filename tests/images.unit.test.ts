import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { findLocation, LOCATION, type ReadBytes } from '../src/lib/shared/photo.ts';
import { byFileName, numberPages, pagesBefore, tiffPages, wordsNote } from '../src/lib/shared/pages.ts';
import { deflateSync } from 'node:zlib';
import { zipSync } from 'fflate';
import { exif, heic, jpeg, movie, oldWord, pdf, placeNotes, png, tiff, track, webp, PLACE_TEXT } from './support/photos.mjs';

/** Reads from memory and counts how often it is asked. */
function reader(bytes: Uint8Array) {
	const reads: number[] = [];
	const read: ReadBytes = async (offset, length) => {
		reads.push(length);
		return bytes.subarray(offset, offset + length);
	};
	return { reads, find: () => findLocation(read, bytes.length) };
}
const find = (bytes: Uint8Array) => reader(bytes).find();

test('location: a phone photograph gives away where it was taken, in every common format', async () => {
	for (const little of [true, false]) {
		const block = exif({ place: true, little });
		assert.equal(await find(jpeg({ exif: block })), LOCATION.found, 'JPEG');
		assert.equal(await find(png({ exif: block })), LOCATION.found, 'PNG');
		assert.equal(await find(webp({ exif: block })), LOCATION.found, 'WebP');
		assert.equal(await find(heic({ exif: block })), LOCATION.found, 'HEIC');
		assert.equal(await find(tiff({ place: true, little })), LOCATION.found, 'TIFF');
	}
});

test('location: camera details without a place are not a location', async () => {
	const block = exif({ place: false });
	for (const make of [jpeg, png, webp, heic]) assert.equal(await find(make({ exif: block })), LOCATION.none, make.name);
	assert.equal(await find(tiff({ place: false })), LOCATION.none);
	assert.equal(await find(jpeg({})), LOCATION.none);
	assert.equal(await find(png({})), LOCATION.none);
});

test('location: a camera with no signal writes empty coordinates, which say nothing', async () => {
	assert.equal(await find(jpeg({ exif: exif({ place: true, empty: true }) })), LOCATION.none);
});

test('location: coordinates that editing software wrote as text are found too', async () => {
	const note = '<rdf:Description exif:GPSLatitude="33,45.1N" exif:GPSLongitude="84,23.4W"/>';
	assert.equal(await find(jpeg({ xmp: note })), LOCATION.found);
	assert.equal(await find(jpeg({ xmp: '<rdf:Description dc:title="Porch"/>' })), LOCATION.none);
	assert.equal(await find(png({ xmp: note })), LOCATION.found);
	assert.equal(await find(webp({ xmp: note })), LOCATION.found);
});

test('location: a file that breaks off, or cannot be read, is "could not tell"', async () => {
	assert.equal(await find(jpeg({ exif: exif({ place: true }).subarray(0, 12) })), LOCATION.unsure);
	assert.equal(await find(heic({ exif: null, named: true })), LOCATION.unsure);
	assert.equal(await findLocation(async () => Promise.reject(new Error('gone')), 100), LOCATION.unsure);
});

const here = () => jpeg({ exif: exif({ place: true }) });
const nowhere = () => jpeg({ exif: exif({ place: false }) });
const letters = (text: string) => new Uint8Array(Buffer.from(text, 'latin1'));

test('location: a large picture is not read whole', async () => {
	const large = new Uint8Array(30 * 1024 * 1024);
	large.set(nowhere());
	const { reads, find: look } = reader(large);
	assert.equal(await look(), LOCATION.none);
	assert.ok(reads.reduce((a, b) => a + b, 0) < 1024 * 1024, `read ${reads}`);
});

test('location: videos and phone recordings say where they were made', async () => {
	for (const brand of ['qt  ', 'mp42', '3gp5', 'M4A ']) {
		for (const [name, note] of Object.entries(placeNotes)) {
			for (const end of [true, false]) assert.equal(await find(movie({ brand, notes: [note], end })), LOCATION.found, `${brand} ${name} ${end}`);
		}
		assert.equal(await find(movie({ brand })), LOCATION.none, brand);
		assert.equal(await find(movie({ brand, tracks: [track('avc1'), track('mp4a')] })), LOCATION.none, brand);
	}
	// A track of notes made second by second, which only the camera's maker can read in full.
	assert.equal(await find(movie({ tracks: [track('gpmd')] })), LOCATION.unsure);
	// A recording that broke off before its header was written.
	assert.equal(await find(movie({ end: true }).subarray(0, 60)), LOCATION.unsure);
});

test('location: a photograph inside a PDF or a Word file counts too', async () => {
	const image = '/Type /XObject /Subtype /Image /Width 9';
	assert.equal(await find(pdf([`${image} /Filter /DCTDecode`, here()])), LOCATION.found);
	assert.equal(await find(pdf([`${image} /Filter /DCTDecode`, nowhere()], [`${image} /Filter /DCTDecode`, here()])), LOCATION.found, 'any of them');
	assert.equal(await find(pdf([`${image} /Filter [/FlateDecode /DCTDecode]`, deflateSync(here())])), LOCATION.found, 'packed twice');
	const note = '<x:xmpmeta><rdf:Description exif:GPSLatitude="12,34.1N"/></x:xmpmeta>';
	assert.equal(await find(pdf(['/Type /Metadata /Subtype /XML', letters(note)])), LOCATION.found);
	assert.equal(await find(pdf(['/Type /Metadata /Subtype /XML /Filter /FlateDecode', deflateSync(letters(note))])), LOCATION.found);
	assert.equal(await find(pdf(['/Type /EmbeddedFile /Filter /FlateDecode', deflateSync(here())])), LOCATION.found, 'attached');
	assert.equal(await find(pdf([`${image} /Filter /DCTDecode`, Buffer.alloc(300, 0x5a)])), LOCATION.unsure, 'locked, so nobody can tell');

	// A photograph far into a long file, where two readings meet.
	for (const gap of [4, 5]) {
		const long = pdf(['/Filter /FlateDecode', Buffer.alloc(gap * 1024 * 1024 - 250)], [`${image} /Filter /DCTDecode`, here()]);
		assert.equal(await find(long), LOCATION.found, `${gap} MB in`);
	}
	for (const level of [0, 6] as const) {
		assert.equal(await find(zipSync({ 'word/document.xml': letters('<w/>'), 'word/media/image1.jpeg': new Uint8Array(here()) }, { level })), LOCATION.found, `Word, ${level}`);
		assert.equal(await find(zipSync({ 'word/document.xml': letters('<w/>'), 'word/media/image1.jpeg': new Uint8Array(nowhere()) }, { level })), LOCATION.none, `Word, ${level}`);
	}
	assert.equal(await find(oldWord(here())), LOCATION.found);
	assert.equal(await find(oldWord(nowhere())), LOCATION.none);
});

test('location: a drone writes the place only as text, in letters of its own choosing', async () => {
	for (const name of ['drone-dji:GpsLatitude', 'drone-dji:Latitude', 'exif:gpslatitude', 'EXIF:GPSLATITUDE']) {
		const xmp = `<rdf:Description ${name}="+12.34"/>`;
		for (const make of [jpeg, png, webp]) assert.equal(await find(make({ xmp })), LOCATION.found, `${make.name} ${name}`);
	}
	assert.equal(await find(jpeg({ xmp: '<rdf:Description GCamera:MotionPhoto="1"/>' })), LOCATION.unsure, 'a video is hidden behind the picture');
});

test('location: a kind of file nobody has taught it is "could not tell", never "no"', async () => {
	const more = '\0'.repeat(200);
	const kinds = {
		Photoshop: `8BPS\0\x01${more}`,
		'Canon CR3': `\0\0\0\x18ftypcrx \0\0\0\x01${more}`,
		'Panasonic RW2': `IIU\0\x18\0\0\0${more}`,
		'JPEG XL': `\xff\x0a${more}`,
		'JPEG XL, boxed': `\0\0\0\x0cJXL \x0d\x0a\x87\x0a${more}`,
		'JPEG 2000': `\0\0\0\x0cjP  \x0d\x0a\x87\x0a${more}`,
		'very large TIFF': `II+\0${more}`,
		'made up': `\x01\x02\x03${more}`
	};
	for (const [name, start] of Object.entries(kinds)) assert.equal(await find(letters(start)), LOCATION.unsure, name);
});

test('location: ordinary papers and recordings are not held back', async () => {
	const more = '\0\x01\x02'.repeat(100);
	const kinds = {
		empty: '',
		notes: 'Bring the ledger. Ask about latitude and GPSLatitude.\r\n',
		table: 'accession,latitude,longitude\nHS-0001,12.34,-45.6\n',
		'old accents': 'Caf\xe9 r\xe9union, 1978',
		'text of two bytes': '\xff\xfeH\0i\0',
		'web page': '<!doctype html><p>Hello',
		RTF: '{\\rtf1 Hello}',
		MP3: `ID3\x04\0\0\0\0\x0a\0TIT2${more}`,
		'MP3 without notes': `\xff\xfb\x90\x64${more}`,
		WAV: `RIFF\x24\x01\0\0WAVEfmt ${more}`,
		'long WAV': `RF64\xff\xff\xff\xffWAVE${more}`,
		Ogg: `OggS\0\x02${more}`,
		FLAC: `fLaC\0\0\0\x22${more}`,
		WebM: `\x1aE\xdf\xa3\x9f${more}`,
		AVI: `RIFF\x24\x01\0\0AVI LIST${more}`,
		GIF: `GIF89a${more}`,
		'old Word': Buffer.from(oldWord()).toString('latin1')
	};
	for (const [name, start] of Object.entries(kinds)) assert.equal(await find(letters(start)), LOCATION.none, name);
	assert.equal(await find(pdf(['/Filter /FlateDecode', deflateSync(letters('BT (Hello) Tj ET'))])), LOCATION.none, 'PDF');
	assert.equal(await find(pdf(['/Subtype /Image /Filter /DCTDecode', nowhere()], ['/Type /Metadata /Subtype /XML', letters('<x:xmpmeta><rdf:RDF/></x:xmpmeta>')])), LOCATION.none, 'PDF of a scan');
	assert.equal(await find(pdf(['/Type /EmbeddedFile /Filter /FlateDecode', deflateSync(letters('<invoice/>'))])), LOCATION.none, 'PDF with a table attached');
	const chance = Buffer.concat([Buffer.alloc(40, 0xff), Buffer.from([0xff, 0xd8]), Buffer.alloc(70000, 0xff), Buffer.from([0xff, 0xd8, 0xff, 0x61, 0, 4, 1, 1, 0xff, 0x33])]);
	assert.equal(await find(pdf(['/Filter /JBIG2Decode', chance])), LOCATION.none, 'the bytes that start a photograph, by chance');
	const files = { 'notes.txt': letters('Hello'), 'data.bin': letters(more), '__MACOSX/._a.jpg': letters(`\0\x05\x16\x07${more}`), 'a.zip': zipSync({}) };
	assert.equal(await find(zipSync(files)), LOCATION.none, 'ZIP');
	assert.equal(await find(zipSync({})), LOCATION.none, 'empty ZIP');
	// The same kinds, when they do name a place.
	for (const start of [kinds.MP3, kinds.WebM, kinds.WAV]) assert.equal(await find(letters(start + PLACE_TEXT)), LOCATION.found);
	assert.equal(await find(letters(kinds.MP3 + [...PLACE_TEXT].join('\0'))), LOCATION.found, 'two bytes to a letter');
	assert.equal(await find(new Uint8Array(Buffer.concat([letters(kinds.MP3), here()]))), LOCATION.found, 'its cover');
	assert.equal(await find(letters('<x:xmpmeta exif:GPSLatitude="12,34.1N"/>')), LOCATION.found, 'notes that belong to a photograph');
});

test('location: the real recordings and papers that come with Storywell are not held back', async () => {
	for (const name of ['sample-interview.m4a', 'sample-interview-public.m4a']) {
		assert.equal(await find(new Uint8Array(readFileSync(new URL(`../scripts/fixtures/${name}`, import.meta.url)))), LOCATION.none, name);
	}
});

test('location: a file made to be read forever gets an answer quickly', async () => {
	const size = 90 * 1024 * 1024;
	const filled = (start: Uint8Array, byte: number) => {
		const out = new Uint8Array(size).fill(byte);
		out.set(start);
		return out;
	};
	// A TIFF whose directory lists itself thousands of times over as the place.
	const rounds = Buffer.alloc(8 + 2 + 4096 * 12 + 4);
	rounds.write('II*\0');
	rounds.writeUInt32LE(8, 4);
	rounds.writeUInt16LE(4096, 8);
	for (let i = 0; i < 4096; i++) {
		rounds.writeUInt16LE(0x8825, 10 + i * 12);
		rounds.writeUInt32LE(8, 10 + i * 12 + 8);
	}
	rounds.writeUInt32LE(8, 10 + 4096 * 12);
	const boxes = Buffer.concat([movie(), Buffer.alloc(16 * 1024 * 1024)]);
	for (let at = movie().length; at < boxes.length; at += 8) boxes.write('\0\0\0\x08free', at, 'latin1');
	const files: [string, Uint8Array][] = [
		['a JPEG of filler', filled(new Uint8Array([0xff, 0xd8]), 0xff)],
		['a JPEG of empty parts', filled(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]), 0)],
		['a PNG of empty parts', filled(png().subarray(0, 8), 0)],
		['a WebP of empty parts', filled(webp().subarray(0, 12), 0)],
		['a TIFF that goes round', rounds],
		['a video of empty parts', boxes],
		['a PDF of beginnings', filled(letters('%PDF-1.7\n'), 0xff)],
		['a PDF of pictures', letters('%PDF-1.7\n' + 'obj/DCT stream\n'.repeat(1024 * 1024))],
		['a PDF of notes', letters('%PDF-1.7\n' + 'obj/Type/Metadata stream\n'.repeat(1024 * 1024))]
	];
	for (const [name, bytes] of files) {
		const { reads, find: look } = reader(bytes);
		const began = performance.now();
		const found = await look();
		const took = performance.now() - began;
		if (name !== 'a PDF of beginnings') assert.equal(found, LOCATION.unsure, name);
		if (process.env.TIMES) console.log(name, Math.round(took), reads.length);
		assert.ok(took < 6000, `${name} took ${Math.round(took)} ms`);
		assert.ok(reads.length <= 501, `${name} asked ${reads.length} times`);
	}
	// A small file that unpacks into a vast one.
	const bomb = pdf(['/Type /Metadata /Filter /FlateDecode', deflateSync(Buffer.alloc(200 * 1024 * 1024))]);
	assert.equal(await find(bomb), LOCATION.unsure);
});

test('pages: numbered straight through the files of one item', () => {
	const files = [
		{ id: 'a', pages: null },
		{ id: 'b', pages: 3 },
		{ id: 'c', pages: 1 }
	];
	assert.deepEqual([...pagesBefore(files)], [['a', 0], ['b', 1], ['c', 4]]);
	const pages = numberPages(files);
	assert.equal(pages.length, 5);
	assert.deepEqual(pages[3], { number: 4, fileId: 'b', page: 3 });
	assert.deepEqual(numberPages([]), []);
});

test('pages: scans sort the way a person counts', () => {
	assert.deepEqual(['letter-10.jpg', 'letter-2.jpg', 'Letter-1.jpg'].sort(byFileName), ['Letter-1.jpg', 'letter-2.jpg', 'letter-10.jpg']);
});

test('words: readers are told when software read them and nobody has checked', () => {
	assert.match(wordsNote('machine', false), /read by software and may contain mistakes/);
	assert.match(wordsNote('machine', true), /steward has checked/);
	assert.match(wordsNote('typed', false), /typed out by a person/);
	assert.doesNotMatch(wordsNote('', false), /software/);
});

/** A TIFF with one directory for each kind given: 0 is a page, 1 a small copy, 4 a mask. */
function pagedTiff(kinds: number[], little: boolean) {
	const bytes = new Uint8Array(8 + kinds.length * 18);
	const view = new DataView(bytes.buffer);
	view.setUint16(0, little ? 0x4949 : 0x4d4d);
	view.setUint16(2, 42, little);
	view.setUint32(4, 8, little);
	kinds.forEach((kind, index) => {
		const at = 8 + index * 18;
		view.setUint16(at, 1, little);
		view.setUint16(at + 2, 254, little);
		view.setUint16(at + 4, 4, little);
		view.setUint32(at + 6, 1, little);
		view.setUint32(at + 10, kind, little);
		view.setUint32(at + 14, index === kinds.length - 1 ? 0 : at + 18, little);
	});
	return bytes;
}

test('pages: a TIFF that holds several pages is counted, so the steward can be told', async () => {
	const count = (bytes: Uint8Array) => tiffPages(async (offset, length) => bytes.subarray(offset, offset + length));
	for (const little of [true, false]) {
		assert.equal(await count(pagedTiff([0], little)), 1);
		assert.equal(await count(pagedTiff([0, 0, 0], little)), 3);
		assert.equal(await count(pagedTiff([0, 1, 4], little)), 1, 'small copies and masks are not pages');
	}
	assert.equal(await count(pagedTiff([0, 0, 0], true).subarray(0, 30)), 1, 'a file that breaks off');
	assert.equal(await count(jpeg({})), 1, 'not a TIFF');
	assert.equal(await count(new Uint8Array(0)), 1, 'empty');
});
