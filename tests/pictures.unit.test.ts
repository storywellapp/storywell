import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHeic } from '../src/lib/picture/heic.ts';
import { Smaller, turned } from '../src/lib/picture/smaller.ts';
import { readTiff, type OpenJpeg } from '../src/lib/picture/tiff.ts';

const WHOLE = 100_000;
const file = (name: string) => new Uint8Array(readFileSync(new URL(`fixtures/pictures/${name}`, import.meta.url)));
const noJpeg: OpenJpeg = () => assert.fail('there is no JPEG in it');
const tiff = (name: string, longSide = WHOLE) => readTiff(file(name), longSide, noJpeg);
type Read = Awaited<ReturnType<typeof readTiff>>;
const dot = ({ pixels, across }: Read, x: number, y: number) => [...pixels.subarray((y * across + x) * 4, (y * across + x) * 4 + 3)];
/** The picture as rows of letters, so that a failure shows what went wrong. */
const drawing = (read: Read) => Array.from({ length: read.down }, (_, y) => Array.from({ length: read.across }, (_, x) => (dot(read, x, y)[0] < 128 ? '#' : '.')).join(''));

test('fax: runs of every length, and rows that lean both ways, in Group 3 and Group 4', async () => {
	// Black from the first number to the second, from the third to the fourth, and so on.
	const lengths = [...Array(64).keys(), ...Array.from({ length: 40 }, (_, i) => (i + 1) * 64)];
	const rows = [
		...lengths.map((length) => [length, length * 2]),
		...Array.from({ length: 60 }, (_, y) => Array.from({ length: 100 }, (_, k) => 20 + k * 50 + ((y * (k + 3)) % 9)))
	];
	for (const name of ['runs-g3.tif', 'runs-g3-2d.tif', 'runs-g4.tif']) {
		const read = await tiff(name);
		assert.deepEqual([read.width, read.height], [5200, rows.length], name);
		rows.forEach((edges, y) => {
			const found: number[] = [];
			for (let x = 0, black = false; x <= 5200; x++) {
				const now = x < 5200 && dot(read, x, y)[0] === 0;
				if (now !== black) found.push(x);
				black = now;
			}
			assert.deepEqual(found, edges[0] === edges[1] ? [] : edges, `${name}, row ${y}`);
		});
	}
});

test('fax: real files, whichever end of a byte they begin at, and with spaces between rows', async () => {
	const plain = drawing(await tiff('seq-1c-1b-fax3-71f6a21a.tiff'));
	assert.ok(plain.join('').includes('#') && plain.join('').includes('.'));
	for (const name of ['seq-1c-1b-fax3-lsb-71f6a21a.tiff', 'seq-1c-1b-fax3-fillbits-71f6a21a.tiff']) assert.deepEqual(drawing(await tiff(name)), plain, name);
	for (const name of ['g4-fillorder-test.tif', 'g4-multi.tiff', 'g4_orientation_1.tif']) {
		const all = drawing(await tiff(name)).join('');
		const ink = all.split('#').length / all.length;
		assert.ok(ink > 0 && ink < 0.2, `${name} is black on white, not the other way round`);
	}
	const portrait = drawing(await tiff('hopper_g4.tif'));
	assert.equal(portrait.length, 128);
	assert.match(portrait[127], /#{16}/, 'the last row was read');
});

test('fax: a page that was scanned on its side comes out upright', async () => {
	// Their maker drew the words anew in each file, so the edges of the letters differ a little.
	const upright = await tiff('g4_orientation_1.tif', 148);
	for (const name of ['g4_orientation_6.tif', 'g4_orientation_7.tif']) {
		const read = await tiff(name, 148);
		assert.deepEqual([read.width, read.height, read.across, read.down], [590, 88, 148, 22], name);
		const apart = read.pixels.reduce((sum, value, i) => sum + Math.abs(value - upright.pixels[i]), 0) / read.pixels.length;
		assert.ok(apart < 4, `${name} differs by ${apart}`);
	}
	const small = { width: 3, height: 2, across: 3, down: 2, pixels: new Uint8ClampedArray([0, 1, 2, 3, 4, 5].flatMap((n) => [n, n, n, 255])) };
	const ways = [1, 2, 3, 4, 5, 6, 7, 8].map((way) => {
		const { pixels, across } = turned(small, way);
		return [across, ...Array.from({ length: 6 }, (_, i) => pixels[i * 4])].join('');
	});
	assert.deepEqual(ways, ['3012345', '3210543', '3543210', '3345012', '2031425', '2304152', '2524130', '2251403']);
});

test('fax: a page cut short keeps what could be read, and one that makes no sense is refused', async () => {
	const whole = await tiff('runs-g4.tif');
	const cut = (share: number) => {
		const bytes = file('runs-g4.tif');
		// The strip comes first in this file, right after the eight bytes at the front.
		const strip = new DataView(bytes.buffer).getUint32(4, true) - 8;
		return bytes.fill(0, 8 + Math.floor(strip * share), 8 + strip);
	};
	const most = await readTiff(cut(0.9), WHOLE, noJpeg);
	assert.deepEqual(drawing(most).slice(0, 104), drawing(whole).slice(0, 104));
	assert.deepEqual(dot(most, 25, 163), [255, 255, 255], 'the missing end looks like paper');
	await assert.rejects(readTiff(cut(0.01), WHOLE, noJpeg), /damaged/);
	await assert.rejects(readTiff(new Uint8Array(100), WHOLE, noJpeg));
});

/** Four fields of color, with a black corner at the top left. */
const field = (x: number, y: number) => (x < 12 && y < 12 ? [0, 0, 0] : y < 32 ? (x < 48 ? [220, 30, 30] : [30, 180, 60]) : x < 48 ? [40, 60, 200] : [240, 240, 240]);

test('TIFF: colors come out the same from tiles, from separate planes, and from either order of bytes', async () => {
	for (const name of ['tiled-16.tif', 'planes-packbits.tif', 'big-endian-16.tif']) {
		const read = await tiff(name);
		assert.deepEqual([read.width, read.height, read.across, read.down], [96, 64, 96, 64], name);
		for (let y = 0; y < 64; y++) for (let x = 0; x < 96; x++) assert.deepEqual(dot(read, x, y), field(x, y), `${name} at ${x}, ${y}`);
	}
});

test('TIFF: JPEG strips are handed to the browser whole, and say what their colors are', async () => {
	const seen: Uint8Array[] = [];
	const read = await readTiff(file('jpeg.tif'), WHOLE, async (bytes) => {
		seen.push(bytes);
		return { width: 96, height: 16, data: new Uint8ClampedArray(96 * 16 * 4).fill(40 * seen.length) };
	});
	assert.equal(seen.length, 4);
	for (const bytes of seen) {
		assert.deepEqual([...bytes.subarray(0, 4)], [0xff, 0xd8, 0xff, 0xee]);
		assert.equal(Buffer.from(bytes.subarray(6, 11)).toString(), 'Adobe');
		assert.notEqual(Buffer.from(bytes).indexOf(Buffer.from([0xff, 0xdb])), -1, 'its tables');
		assert.equal(Buffer.from(bytes).indexOf(Buffer.from([0xff, 0xd8]), 2), -1, 'one beginning');
	}
	assert.deepEqual([0, 16, 32, 48].map((y) => dot(read, 5, y)[0]), [40, 80, 120, 160]);
});

test('smaller: every dot counts, so a thin line fades but does not vanish', () => {
	const smaller = new Smaller(100, 100, 40);
	for (let y = 0; y < 100; y++) smaller.add(Uint8Array.from({ length: 300 }, (_, i) => (Math.floor(i / 3) === 50 ? 0 : 200)));
	const { across, down, pixels } = smaller.small;
	assert.deepEqual([across, down], [40, 40]);
	assert.ok(Math.abs(pixels[(20 * 40 + 20) * 4] - 120) <= 1, 'one dot in two and a half is black');
	assert.ok(Math.abs(pixels[(39 * 40 + 39) * 4] - 200) <= 1);
});

test('HEIC: an iPhone’s picture comes out upright and in the colors of the web', async () => {
	const program = new Uint8Array(readFileSync(new URL('../node_modules/libheif-js/libheif-wasm/libheif.wasm', import.meta.url))).buffer;
	const read = readHeic(file('turned.heic'), WHOLE, program);
	assert.deepEqual([read.width, read.height], [64, 96]);
	// A quarter turn to the right takes the bottom left corner to the top left.
	for (const [x, y] of [[20, 24], [50, 30], [10, 70], [50, 70], [59, 4]]) {
		const [found, wanted] = [dot(read, x, y), field(y, 63 - x)];
		assert.ok(found.every((value, i) => Math.abs(value - wanted[i]) <= 8), `at ${x}, ${y}: ${found}, not ${wanted}`);
	}
	const half = readHeic(file('turned.heic'), 48, program);
	assert.deepEqual([half.width, half.height, half.across, half.down], [64, 96, 32, 48]);
	assert.throws(() => readHeic(file('turned.heic').subarray(0, 300), WHOLE, program));
});
