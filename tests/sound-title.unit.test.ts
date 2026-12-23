import assert from 'node:assert/strict';
import { test } from 'node:test';
import { soundTitle } from '../src/lib/shared/sound-title.ts';

const latin = (text: string) => Buffer.from(text, 'latin1');
const sevens = (n: number) => Buffer.from([(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]);
const four = (n: number) => { const out = Buffer.alloc(4); out.writeUInt32BE(n); return out; };
const sound = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(400, 0x55)]);
const part = (version: number, id: string, body: Buffer, how = 0) =>
	version === 2 ? Buffer.concat([latin(id), four(body.length).subarray(1), body]) : Buffer.concat([latin(id), version === 4 ? sevens(body.length) : four(body.length), Buffer.from([0, how]), body]);
const tagged = (version: number, parts: Buffer[], flags = 0) => {
	const list = Buffer.concat([...parts, Buffer.alloc(20)]);
	return Buffer.concat([latin('ID3'), Buffer.from([version, 0, flags]), sevens(list.length), list, sound]);
};
const old = (title: Buffer) => Buffer.concat([sound, latin('TAG'), title, Buffer.alloc(125 - title.length)]);

let given = 0;
const titleOf = (file: Buffer) => soundTitle(async (offset, length) => {
	const piece = new Uint8Array(file.subarray(offset, offset + length));
	given += piece.length;
	return piece;
}, file.length);
const utf16 = (text: string) => Buffer.from(text, 'utf16le');

test('the title in an MP3, in every alphabet it can be written in', async () => {
	const typed = 'Mina’s story: Đà Nẵng, 1968';
	assert.equal(await titleOf(tagged(4, [part(4, 'TIT2', Buffer.concat([Buffer.from([3]), Buffer.from(typed)]))])), typed);
	assert.equal(await titleOf(tagged(3, [part(3, 'TIT2', Buffer.concat([Buffer.from([1, 0xff, 0xfe]), utf16(`${typed}\0`)]))])), typed);
	assert.equal(await titleOf(tagged(3, [part(3, 'TIT2', Buffer.concat([Buffer.from([1, 0xfe, 0xff]), utf16(typed).swap16()]))])), typed);
	assert.equal(await titleOf(tagged(4, [part(4, 'TIT2', Buffer.concat([Buffer.from([2]), utf16(typed).swap16()]))])), typed);
	assert.equal(await titleOf(tagged(3, [part(3, 'TIT2', latin('\0Café São João'))])), 'Café São João');
	assert.equal(await titleOf(tagged(2, [part(2, 'TT2', latin('\0From an old program'))])), 'From an old program');
	assert.equal(await titleOf(old(latin('Side A, José'))), 'Side A, José');
});

test('the title after a large cover picture is found without reading the picture', async () => {
	given = 0;
	const cover = part(3, 'APIC', Buffer.alloc(3_000_000, 1));
	assert.equal(await titleOf(tagged(3, [cover, part(3, 'TIT2', latin('\0After the cover'))])), 'After the cover');
	assert.ok(given < 10_000, `${given} bytes were read`);
});

test('marks around the title are undone, and the first of several is used', async () => {
	assert.equal(await titleOf(tagged(4, [part(4, 'TIT2', latin('\x03One\0Two'))])), 'One');
	assert.equal(await titleOf(tagged(4, [part(4, 'TIT2', latin('\0\0\0\x05\0Noted'), 1)])), 'Noted');
	assert.equal(await titleOf(tagged(3, [part(3, 'TIT2', latin('\x07\0Grouped'), 0x20)])), 'Grouped');
	const split = Buffer.concat([latin('TIT2'), four(9), Buffer.from([0, 0, 1, 0xff, 0x00, 0xfe]), utf16('Abc')]);
	assert.equal(await titleOf(tagged(3, [split], 0x80)), 'Abc');
	assert.equal(await titleOf(tagged(3, [part(3, 'TIT2', latin('\0 Two\r\n lines\t here '))])), 'Two lines here');
	assert.equal(await titleOf(tagged(4, [part(4, 'TIT2', Buffer.concat([Buffer.from([3]), Buffer.from('\u202eabc')]))])), 'abc');
});

test('no title, an empty one, or nonsense says nothing, and the older place is tried', async () => {
	assert.equal(await titleOf(sound), '');
	assert.equal(await titleOf(Buffer.alloc(0)), '');
	assert.equal(await titleOf(old(Buffer.alloc(30, 0x20))), '');
	assert.equal(await titleOf(tagged(3, [part(3, 'TIT2', latin('\0   '))])), '');
	assert.equal(await titleOf(tagged(3, [part(3, 'TIT2', latin('\0 - '))])), '');
	assert.equal(await titleOf(Buffer.concat([tagged(3, [part(3, 'TPE1', latin('\0Somebody'))]), old(latin('From the end'))])), 'From the end');
	assert.equal(await titleOf(Buffer.concat([tagged(3, [part(3, 'TIT2', latin('\0Packed'), 0x80)]), old(latin('From the end'))])), 'From the end');
});

test('a damaged or hostile file never fails, and little of it is read', async () => {
	const good = tagged(3, [part(3, 'TIT2', latin('\0Good'))]);
	for (let cut = 0; cut < 60; cut++) assert.equal(typeof (await titleOf(good.subarray(0, cut))), 'string');
	assert.equal(await titleOf(tagged(3, [Buffer.concat([latin('TIT2'), four(0xffffffff), Buffer.from([0, 0]), latin('\0Too long')])])), '');
	assert.equal(await titleOf(tagged(3, [part(3, 'TIT2', latin('\x09No such alphabet'))])), '');
	given = 0;
	assert.equal(await titleOf(tagged(3, Array.from({ length: 50_000 }, () => part(3, 'TXXX', latin('x'))))), '');
	assert.equal(await titleOf(tagged(3, [part(3, 'APIC', Buffer.alloc(2_000_000, 0xff))], 0x80)), '');
	assert.ok(given < 300_000, `${given} bytes were read`);
	assert.equal([...(await titleOf(tagged(3, [part(3, 'TIT2', Buffer.concat([latin('\0'), Buffer.alloc(100_000, 0x61)]))])))].length, 300);
	// The same bytes every time, so that a failure can be looked at.
	let seed = 7;
	const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
	for (let turn = 0; turn < 3000; turn++) {
		const file = Buffer.from(good);
		for (let i = 0; i < 6; i++) file[Math.floor(next() * 40)] = Math.floor(next() * 256);
		assert.equal(typeof (await titleOf(file)), 'string');
	}
});
