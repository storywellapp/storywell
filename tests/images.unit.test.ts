import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findLocation, LOCATION, type ReadBytes } from '../src/lib/shared/photo.ts';
import { byFileName, numberPages, pagesBefore, wordsNote } from '../src/lib/shared/pages.ts';
import { exif, heic, jpeg, png, tiff, webp } from './support/photos.mjs';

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

test('location: other files are left alone, and a large picture is not read whole', async () => {
	assert.equal(await find(new TextEncoder().encode('%PDF-1.7 GPSLatitude')), LOCATION.none);
	assert.equal(await find(new Uint8Array(0)), LOCATION.none);
	const large = new Uint8Array(30 * 1024 * 1024);
	large.set(jpeg({ exif: exif({ place: false }) }));
	const { reads, find: look } = reader(large);
	assert.equal(await look(), LOCATION.none);
	assert.ok(reads.reduce((a, b) => a + b, 0) < 1024 * 1024, `read ${reads}`);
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
