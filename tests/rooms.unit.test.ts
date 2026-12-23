// Rooms: where things hang, how sizes are read, and what is refused in a scanned object. Nothing here draws.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExhibitBlock, ExhibitItem, ShownExhibit } from '../src/lib/exhibit/types.ts';
import { isGlb, pack, pictureSize, readGlb } from '../src/lib/room/glb.ts';
import { hang, shorten, standAt, type Hall } from '../src/lib/room/hang.ts';
import { disagrees, enlargement, readSize, sayShown, saySize } from '../src/lib/room/size.ts';
import { findLocation, LOCATION, readerFor } from '../src/lib/shared/photo.ts';

let made = 0;
const item = (more: Partial<ExhibitItem> = {}): ExhibitItem => {
	const accession = `X-${++made}`;
	return { accession, title: `Thing ${made}`, kind: 'photograph', creator: '', date_text: '', date_sort: null, credit: '', content_note: '', image: { id: accession, width: 1200, height: 900, alt: '' }, media: null, ...more };
};
const entry = (thing = item(), caption = '') => ({ thing, caption });
const section = (title: string, body = ''): ExhibitBlock => ({ kind: 'section', anchor: title.toLowerCase(), layout: 'plain', title, body, cover: null });
const gallery = (items: ExhibitItem[]): ExhibitBlock => ({ kind: 'gallery', layout: 'wall', title: '', body: '', items: items.map((one) => entry(one)) });
const exhibit = (blocks: ExhibitBlock[], more: Partial<ShownExhibit> = {}): ShownExhibit => ({
	path: '/c/x/exhibits/y', title: 'A title', subtitle: '', summary: '', credits: '', look: 'light', cover: null, archive: 'A', collection: { slug: 'x', title: 'X' }, blocks, room: 'larger', ...more
});
const many = (count: number, more: Partial<ExhibitItem> = {}) => Array.from({ length: count }, () => item(more));
const kinds = (hall: Hall) => hall.things.map((thing) => thing.kind).join(' ');

test('sizes: read where the words are certain', () => {
	const cases: [string, number, number][] = [
		['8 x 10 in', 203, 254],
		['20.3 × 25.4 cm', 203, 254],
		['6 1/2 x 8 in.', 165, 203],
		['6½ x 8¼ inches', 165, 210],
		['8" x 10"', 203, 254],
		['8” × 10”', 203, 254],
		['20 cm x 30 cm', 200, 300],
		['20,3 x 25,4 cm', 203, 254],
		['8 x 10 in. (20.3 x 25.4 cm)', 203, 254],
		['image: 8x10in', 203, 254],
		['H 20 cm x W 30 cm', 200, 300],
		['30 cm w x 20 cm h', 200, 300],
		['12 x 9 x 4 in', 305, 229],
		['1.2 by 2 m', 1200, 2000],
		['5 ft x 6 ft', 1524, 1829]
	];
	for (const [words, height, width] of cases) assert.deepEqual(readSize(words), { height, width }, words);
});

test('sizes: left for a person where they are not', () => {
	for (const words of ['', '30 x 40', 'about a foot tall', 'about 8 x 10 in', 'c. 8 x 10 in', '8 in', '8 x 10 in or 9 x 12 in', 'image 8 x 10 in; sheet 11 x 14 in', '8 x 10 in (30 x 40 cm)', '1,200 x 900 mm', '20 cm x 30', 'L 20 cm x W 30 cm', 'box 4 of 9', '0 x 10 in', '8 x 10 x 3 x 2 in']) {
		assert.equal(readSize(words), null, words);
	}
});

test('sizes: a size that disagrees with the scan is flagged', () => {
	assert.equal(disagrees({ height: 203, width: 254 }, { width: 2000, height: 1600 }), null);
	assert.equal(disagrees({ height: 254, width: 203 }, { width: 2000, height: 1600 }), 'swapped');
	assert.equal(disagrees({ height: 100, width: 400 }, { width: 2000, height: 1600 }), 'shape');
	assert.equal(disagrees({ height: 100, width: 400 }, null), null);
});

test('sizes: one number for the whole exhibit, and plain words for it', () => {
	const most = { height: 2300, width: 3400 };
	const prints = Array.from({ length: 5 }, () => ({ height: 203, width: 254 }));
	assert.equal(enlargement(prints, most), 3);
	assert.equal(enlargement([...prints, { height: 1000, width: 1500 }], most), 2, 'the largest still fits');
	assert.equal(enlargement([{ height: 1800, width: 2000 }], most), 1);
	assert.equal(enlargement([], most), 1);
	assert.equal(sayShown({ how: 'times', times: 3 }), 'Shown 3 times its real size.');
	assert.equal(sayShown({ how: 'unknown' }), 'Size not recorded.');
	assert.equal(saySize({ height: 203, width: 254 }), '8 × 10 in (20.3 × 25.4 cm)');
});

test('hanging: each section is a room, in the exhibit’s order', () => {
	const hall = hang(exhibit([section('One', 'Some words.'), gallery(many(3)), section('Two'), { kind: 'quote', layout: 'large', body: 'Hello.', attribution: 'Me', item: null, start: null }, { kind: 'map', layout: 'wide', title: '', body: '', places: [] }]));
	assert.deepEqual(hall.rooms.map((room) => room.title), ['A title', 'One', 'Two']);
	assert.equal(kinds(hall), 'room room text picture picture picture room quote pointer');
	assert.deepEqual(hall.things.map((thing) => thing.at), hall.things.map((_, index) => index));
	assert.deepEqual(hall.things.flatMap((thing) => thing.number ?? []), [1, 2, 3]);
	assert.equal(hall.pictures, 3);
	const [first, second] = hall.rooms;
	assert.ok(first.exit && second.entrance && first.exit.x === second.entrance.x, 'the doorways line up');
	assert.ok(first.far > second.near, 'there is a wall between them');
	assert.equal(hall.rooms.at(-1)!.exit, null);
});

test('hanging: nothing overlaps, leaves its wall or covers a doorway, however much there is', () => {
	const shapes = [0.5, 0.75, 1, 1.4, 2.4, 4];
	for (const count of [0, 1, 2, 3, 5, 9, 14, 23, 60]) {
		const items = Array.from({ length: count }, (_, n) => item({ image: { id: String(n), width: Math.round(1000 * shapes[n % shapes.length]), height: 1000, alt: '' }, size: n % 3 ? { height: 200 + n * 10, width: Math.round((200 + n * 10) * shapes[n % shapes.length]) } : null }));
		const hall = hang(exhibit([section('One', 'Words '.repeat(80)), gallery(items), section('Two'), gallery(many(2))]));
		assert.equal(hall.things.filter((thing) => thing.kind === 'picture').length, count + 2);
		for (const room of hall.rooms) {
			assert.ok(room.near - room.far <= 14 && room.right - room.left <= 9, `${count}: a room to walk, not a corridor`);
			for (const yaw of [Math.PI / 2, 0, -Math.PI / 2]) {
				const along = (thing: { x: number; z: number }) => (yaw === 0 ? thing.x : yaw > 0 ? -thing.z : thing.z);
				const wall = room.things.filter((thing) => thing.kind !== 'room' && thing.yaw === yaw);
				const low = yaw === 0 ? room.left : yaw > 0 ? -room.near : room.far;
				const high = yaw === 0 ? (room.exit ? room.exit.x - room.exit.width / 2 : room.right) : yaw > 0 ? -room.far : room.near;
				let end = low;
				for (const thing of wall) {
					assert.ok(along(thing) - thing.width / 2 >= end - 0.001, `${count}: ${thing.kind} ${thing.at} overlaps`);
					end = along(thing) + thing.width / 2;
				}
				assert.ok(end <= high + 0.001, `${count}: past the end of its wall`);
			}
			for (const thing of room.things.slice(1)) assert.ok(thing.y - thing.height / 2 > 0.1 && thing.y + thing.height / 2 < room.height, `${count}: ${thing.kind} fits between floor and ceiling`);
		}
	}
});

test('hanging: a long section fills its rooms evenly', () => {
	for (const count of [20, 23, 26, 40]) {
		const rooms = hang(exhibit([section('One'), gallery(many(count))])).rooms.slice(1);
		assert.ok(rooms.length > 1, `${count} pictures in one room`);
		assert.equal(rooms[1].title, 'One, continued');
		assert.ok(rooms.at(-1)!.things.length > 3, `${count}: the last room has ${rooms.at(-1)!.things.length - 1}`);
	}
});

test('hanging: sizes stay true to each other, and an unknown one is never guessed', () => {
	const small = item({ size: { height: 90, width: 120 } });
	const large = item({ size: { height: 180, width: 240 } });
	const [one, two, three] = hang(exhibit([gallery([small, large, item()])])).things.filter((thing) => thing.kind === 'picture');
	assert.ok(Math.abs(two.art!.width / one.art!.width - 2) < 0.01);
	assert.deepEqual(one.shown, two.shown);
	assert.equal(one.shown?.how, 'times');
	assert.deepEqual(three.shown, { how: 'unknown' });
	const real = hang(exhibit([gallery([small, item({ size: { height: 5000, width: 6000 } })])], { room: 'real' })).things.filter((thing) => thing.kind === 'picture');
	assert.equal(real[0].art!.width, 0.12);
	assert.deepEqual(real[0].shown, { how: 'real' });
	assert.deepEqual(real[1].shown, { how: 'smaller' });
	assert.deepEqual(hang(exhibit([gallery([item({ size: { height: 5000, width: 6000 } })])])).things[1].shown, { how: 'smaller' });
});

test('hanging: a paper whose small copy has no size on record keeps the shape of the paper', () => {
	const image = { id: 'p', width: null, height: null, alt: '' };
	const [known, unknown] = hang(exhibit([gallery([item({ image, size: { height: 305, width: 236 } }), item({ image })])])).things.slice(1);
	assert.ok(Math.abs(known.art!.width / known.art!.height - 236 / 305) < 0.01);
	assert.ok(unknown.art!.height > unknown.art!.width);
});

test('hanging: a pair stays on one wall, a scan gets a plinth, and what has no picture hangs as a slip', () => {
	const pair: ExhibitBlock = { kind: 'compare', layout: 'side', title: '', body: '', items: [entry(), entry()] };
	for (const before of [0, 1, 2, 3, 4, 5]) {
		const hall = hang(exhibit([section('One'), gallery([...many(before), item()]), pair]));
		const [a, b] = hall.things.slice(-2);
		assert.equal(a.yaw, b.yaw, `${before} before`);
	}
	const scan = item({ kind: 'object', model: { id: 'm', bytes: 1000, facing: 0 }, size: { height: 120, width: 40 } });
	const hall = hang(exhibit([gallery([scan, item({ image: null })]), { kind: 'recording', layout: 'player', title: '', body: '', item: entry(item({ image: null })), start: null, end: null }]));
	assert.equal(kinds(hall), 'room object slip recording');
	const huge = hang(exhibit([gallery([item({ model: { id: 'm', bytes: 1, facing: 0 }, size: { height: 3000, width: 1000 } })])], { room: 'real' })).things[1];
	assert.ok(huge.height <= 1.101);
	assert.deepEqual(huge.shown, { how: 'smaller' });
});

test('hanging: a cover hangs at the entrance only when it is not further in', () => {
	const cover = item();
	assert.equal(kinds(hang(exhibit([section('One'), gallery([cover])], { cover }))), 'room room picture');
	assert.equal(kinds(hang(exhibit([section('One'), gallery(many(1))], { cover }))), 'room picture room picture');
	assert.equal(kinds(hang(exhibit([]))), 'room');
});

test('standing: always inside the room, with the whole thing in view where there is space', () => {
	const tall = item({ image: { id: 't', width: 500, height: 2000, alt: '' } });
	const hall = hang(exhibit([section('One', 'Words.'), gallery([...many(6), tall]), section('Two'), gallery(many(1))]));
	for (const shape of [0.5, 0.95, 1.3, 2]) {
		for (const thing of hall.things) {
			const { x, z, y, fov, yaw } = standAt(hall, thing, shape);
			const room = hall.rooms[thing.room];
			assert.ok(x > room.left && x < room.right && z <= room.near && z > room.far && y > 1 && y < 2.2, `${thing.kind} at ${shape}`);
			assert.equal(yaw, thing.yaw);
			if (thing.kind !== 'picture') continue;
			const away = Math.hypot(x - thing.x, z - thing.z);
			assert.ok(Math.tan((fov * Math.PI) / 360) * away >= thing.height / 2, 'top and bottom are in view');
		}
	}
});

test('words: long ones are cut at the end of a sentence', () => {
	assert.equal(shorten('Short.', 40), 'Short.');
	assert.equal(shorten('One sentence here. Another that runs on for longer.', 30), 'One sentence here.');
	assert.equal(shorten('a word and another word and yet more words', 20), 'a word and another…');
});

/* ---------------------------------------------------------- scanned objects */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
function scan(change: (json: any) => void = () => {}, extra = new Uint8Array(PNG)) {
	const points = new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
	const inside = new Uint8Array(points.length + extra.length);
	inside.set(points);
	inside.set(extra, points.length);
	const json: any = {
		asset: { version: '2.0', generator: 'test' },
		scene: 0,
		scenes: [{ nodes: [0] }],
		nodes: [{ mesh: 0, extras: { note: 'left behind' } }],
		meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
		materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
		textures: [{ source: 0 }],
		images: [{ bufferView: 1, mimeType: 'image/png' }],
		accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
		bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: extra.length }],
		buffers: [{ byteLength: inside.length }]
	};
	change(json);
	return pack(json, inside);
}
const jsonOf = (file: ArrayBuffer) => JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, new DataView(file).getUint32(12, true))));

test('scans: a plain one is accepted, and only its shape and colors are kept', () => {
	const read = readGlb(scan((json) => {
		json.animations = [{}];
		json.cameras = [{}];
		json.extensionsUsed = ['VENDOR_thing', 'KHR_materials_unlit'];
		json.extensions = { VENDOR_thing: { url: 'https://example.com/x' } };
		json.materials[0].extensions = { KHR_materials_unlit: {}, VENDOR_thing: { uri: 'https://example.com/y' } };
	}));
	assert.ok(read.ok);
	assert.equal(read.triangles, 1);
	assert.ok(isGlb(new Uint8Array(read.file)));
	const words = JSON.stringify(jsonOf(read.file));
	assert.doesNotMatch(words, /example\.com|animations|cameras|extras|VENDOR|generator|uri/);
	assert.match(words, /KHR_materials_unlit/);
	assert.ok(readGlb(read.file).ok, 'what comes out can go in again');
});

test('scans: anything that reaches outside, unpacks a program or pretends to be small is refused', () => {
	const cases: [string, (json: any) => void, RegExp][] = [
		['a buffer elsewhere', (json) => (json.buffers[0].uri = 'https://example.com/a.bin'), /another file/],
		['a buffer in an address', (json) => (json.buffers[0].uri = 'data:application/octet-stream;base64,AAAA'), /another file/],
		['two buffers', (json) => json.buffers.push({ byteLength: 4, uri: 'x.bin' }), /another file/],
		['a picture elsewhere', (json) => (json.images[0] = { uri: 'https://example.com/a.png' }), /kept somewhere else/],
		['a picture both ways', (json) => (json.images[0].uri = '//example.com/a.png'), /kept somewhere else/],
		['draco', (json) => (json.extensionsRequired = ['KHR_draco_mesh_compression']), /compression turned off/],
		['meshopt', (json) => (json.extensionsRequired = ['EXT_meshopt_compression']), /compression turned off/],
		['something unknown', (json) => (json.extensionsRequired = ['VENDOR_fetch']), /not in the file/],
		['points from nowhere', (json) => (json.accessors[0] = { componentType: 5126, count: 900000000, type: 'VEC3' }), /damaged/],
		['points left out', (json) => delete json.accessors[0].bufferView, /leaves out/],
		['points past the end', (json) => (json.accessors[0].count = 4), /damaged/],
		['a view past the end', (json) => (json.bufferViews[0].byteLength = 1e9), /damaged/],
		['a circle', (json) => (json.nodes = [{ children: [1] }, { children: [0], mesh: 0 }]), /damaged/],
		['a part of itself', (json) => (json.nodes = [{ children: [0], mesh: 0 }]), /damaged/],
		['one part in two places', (json) => ((json.nodes = [{ children: [2, 1] }, { children: [2] }, { mesh: 0 }]), 0), /damaged/],
		['a list that is not one', (json) => (json.nodes = 'x'), /damaged/],
		['nothing to see', (json) => (json.nodes = [{}]), /no shape/],
		['too many triangles', (json) => (json.nodes = Array.from({ length: 6000 }, () => ({ mesh: 0 }))), /damaged/]
	];
	for (const [name, change, reason] of cases) {
		const read = readGlb(scan(change));
		assert.ok(!read.ok, `${name} was accepted`);
		assert.match(read.problem, reason, name);
	}
	const vast = Buffer.from(PNG);
	vast.writeUInt32BE(60000, 16);
	const read = readGlb(scan(undefined, new Uint8Array(vast)));
	assert.ok(!read.ok && /too large/.test(read.problem));
});

test('scans: files that are not GLB, or are cut short, are refused without a fuss', () => {
	const whole = scan();
	for (const bytes of [new ArrayBuffer(0), new ArrayBuffer(12), new TextEncoder().encode('<script>alert(1)</script>........').buffer as ArrayBuffer, whole.slice(0, 60), whole.slice(0, whole.byteLength - 70)]) assert.equal(readGlb(bytes).ok, false);
	const old = scan();
	new DataView(old).setUint32(4, 1, true);
	assert.match((readGlb(old) as { problem: string }).problem, /older kind/);
	assert.deepEqual(pictureSize(new Uint8Array(PNG)), { width: 1, height: 1, mime: 'image/png' });
});

test('scans: one that says where it was made is kept back like any other file', async () => {
	const look = (file: ArrayBuffer) => findLocation(readerFor(new Blob([file])), file.byteLength);
	assert.equal(await look(scan()), LOCATION.none);
	assert.equal(await look(scan((json) => (json.asset.extras = { latitude: 33.7, longitude: -84.4 }))), LOCATION.found);
	assert.equal(await look(scan().slice(0, 100)), LOCATION.unsure);
});
