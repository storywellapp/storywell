import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanFile, plainName } from '../src/lib/shared/clean.ts';
import { findLocation, LOCATION, readerFor } from '../src/lib/shared/photo.ts';
import { exif, jpeg } from './support/photos.mjs';

const text = (value: string) => new TextEncoder().encode(value);
const u32 = (value: number) => new Uint8Array([value >>> 24, value >>> 16, value >>> 8, value]);
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((part) => [...part]));
const box = (name: string, ...parts: Uint8Array[]) => {
	const inside = join(...parts);
	return join(u32(inside.length + 8), text(name), inside);
};
const bytesOf = async (blob: Blob | null) => new Uint8Array(await blob!.arrayBuffer());
const holds = (bytes: Uint8Array, words: string) => Buffer.from(bytes).includes(words);
const place = async (blob: Blob) => findLocation(readerFor(blob), blob.size);

test('clean: a photograph loses its place and every note, and keeps its picture and the way it is turned', async () => {
	const taken = jpeg({ exif: exif({ place: true, extra: [[0x0112, 6]] }) } as never) as Uint8Array;
	const comment = join(new Uint8Array([0xff, 0xfe, 0, 8]), text('Secret'));
	const photo = new Blob([join(taken.subarray(0, 2), comment, taken.subarray(2), text('and a few seconds of film behind the picture'))]);
	assert.equal(await place(photo), LOCATION.found);
	const clean = await cleanFile(photo);
	assert.equal(await place(clean!), LOCATION.none);
	const bytes = await bytesOf(clean);
	assert.ok(!holds(bytes, 'Secret') && !holds(bytes, 'seconds of film'));
	assert.ok(holds(bytes, 'Exif'), 'which way is up is still there');
	assert.deepEqual([...bytes.subarray(-2)], [0xff, 0xd9]);
	assert.deepEqual(await bytesOf(await cleanFile(clean!)), bytes, 'cleaning twice changes nothing more');
});

test('clean: a drawing or a screenshot loses its notes', async () => {
	const chunk = (name: string, inside: Uint8Array) => join(u32(inside.length), text(name), inside, u32(0));
	const png = new Blob([join(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', new Uint8Array(13)), chunk('tEXt', text('Author\0Secret')), chunk('eXIf', text('MM Secret')), chunk('IDAT', text('the picture')), chunk('IEND', new Uint8Array()), text('Secret'))]);
	const bytes = await bytesOf(await cleanFile(png));
	assert.ok(holds(bytes, 'the picture') && !holds(bytes, 'Secret'));
	const le = (value: number) => u32(value).reverse();
	const webpInside = join(text('WEBP'), text('VP8X'), le(10), new Uint8Array([0x0c, 0, 0, 0, 1, 0, 0, 1, 0, 0]), text('VP8 '), le(4), text('pict'), text('EXIF'), le(6), text('Secret'));
	const webp = await bytesOf(await cleanFile(new Blob([join(text('RIFF'), le(webpInside.length), webpInside)])));
	assert.ok(holds(webp, 'pict') && !holds(webp, 'Secret'));
	assert.equal(webp[20], 0, 'and no longer says that it has any');
	assert.equal(new DataView(webp.buffer).getUint32(4, true), webp.length - 8);
});

/** One film track, and one track in which the camera wrote where it was. */
function film() {
	const picture = text('PICTURES');
	const path = text('33.7490,-84.3880');
	const top = box('ftyp', text('qt  '), u32(0));
	const start = top.length + 8;
	const track = (kind: string, at: number, length: number) =>
		box('trak', box('tkhd', u32(0), u32(3870000000), u32(3870000000), u32(1)), box('udta', text('Secret')), box('mdia', box('mdhd', u32(0), u32(3870000000), u32(3870000000), u32(600)), box('hdlr', u32(0), u32(0), text(kind), new Uint8Array(12)), box('minf', box('stbl', box('stsc', u32(0), u32(1), u32(1), u32(2), u32(1)), box('stsz', u32(0), u32(0), u32(2), u32(length / 2), u32(length / 2)), box('stco', u32(0), u32(1), u32(at))))));
	const moov = box('moov', box('mvhd', u32(0), u32(3870000000), u32(3870000000), u32(600)), track('vide', start, picture.length), track('meta', start + picture.length, path.length), box('udta', box('©xyz', text('+33.7490-084.3880/'))), box('meta', text('Secret')));
	return new Blob([join(top, box('mdat', picture, path), moov)]);
}

test('clean: a film loses its place, its times and the path the camera wrote down, and nothing moves', async () => {
	const before = film();
	assert.notEqual(await place(before), LOCATION.none);
	const clean = await cleanFile(before);
	assert.equal(clean!.size, before.size, 'the places its index points to are still right');
	const bytes = await bytesOf(clean);
	for (const secret of ['Secret', '33.7490', '-84.3880', 'udta']) assert.ok(!holds(bytes, secret), secret);
	assert.ok(!holds(bytes, String.fromCharCode(...u32(3870000000))), 'no day and minute');
	assert.ok(holds(bytes, 'PICTURES'));
	assert.equal(await place(clean!), LOCATION.none);
});

test('clean: a sound loses its labels, and an unknown kind of file is not called clean', async () => {
	const mp3 = join(text('ID3'), new Uint8Array([4, 0, 0, 0, 0, 0, 6]), text('Secret'), new Uint8Array([0xff, 0xfb, 0x90, 0]), new Uint8Array(200), text('TAG'), text('Secret'.padEnd(125)));
	const bytes = await bytesOf(await cleanFile(new Blob([mp3])));
	assert.equal(bytes.length, 204);
	assert.ok(!holds(bytes, 'Secret'));
	assert.equal(await cleanFile(new Blob([text('%PDF-1.7 a letter with a name in it')])), null);
	assert.equal(await cleanFile(new Blob([text('GIF89a')])), null);
	assert.equal(await cleanFile(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff])])), null, 'and neither is a broken one');
	assert.equal(plainName('photo', 3, 'image/jpeg'), 'photo-3.jpg');
	assert.equal(plainName('film', 1, 'video/quicktime'), 'film-1.mov');
});
