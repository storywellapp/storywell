import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createServer, type ViteDevServer } from 'vite';
import { chronology, clock, drawMap, hang, sharedCredit } from '../src/lib/exhibit/layout.ts';
import { sample } from '../src/lib/exhibit/sample.ts';
import { drawWay } from '../src/lib/exhibit/way.ts';
import { EXHIBIT_BLOCK_KINDS, LAYOUTS, type ExhibitBlock, type ExhibitItem, type ShownExhibit } from '../src/lib/exhibit/types.ts';

let vite: ViteDevServer;
let show: (exhibit: ShownExhibit, more?: Record<string, unknown>) => string;

before(async () => {
	vite = await createServer({
		configFile: false,
		logLevel: 'error',
		appType: 'custom',
		plugins: [svelte({ configFile: false, compilerOptions: { runes: true } })],
		server: { middlewareMode: true, hmr: false, ws: false, watch: null }
	});
	const { default: View } = await vite.ssrLoadModule('/src/lib/exhibit/ExhibitView.svelte');
	const { render } = await vite.ssrLoadModule('svelte/server');
	show = (exhibit, more = {}) => render(View, { props: { exhibit, ...more } }).body;
});
after(() => vite.close());

const tags = (html: string, name: string) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map(([tag]) => tag);
const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
/** The same exhibit with other blocks in it. */
const only = (blocks: ExhibitBlock[], more: Partial<ShownExhibit> = {}): ShownExhibit => ({ ...sample(), cover: null, credits: '', blocks, ...more });

const blank: ExhibitItem = {
	accession: 'X-1',
	title: 'Untitled',
	kind: 'photograph',
	creator: '',
	date_text: '',
	date_sort: null,
	credit: '',
	content_note: '',
	image: { id: 'f1', width: null, height: null, alt: '' },
	media: null
};

test('the sample holds every kind of block in every layout', () => {
	const blocks = sample().blocks;
	for (const kind of EXHIBIT_BLOCK_KINDS) {
		for (const layout of LAYOUTS[kind]) assert.ok(blocks.some((block) => block.kind === kind && block.layout === layout), `${kind}, ${layout}`);
	}
});

test('an exhibit can be placed in another website as it is', () => {
	for (const [base, heading] of [['', 1], ['https://archive.example', 2]] as const) {
		const html = show(sample('dark'), { base, heading });
		assert.doesNotMatch(html, /<style|<script|<link|javascript:/i);
		assert.doesNotMatch(html, /\son[a-z]+=/i, 'no handlers in the markup');
		const classes = [...html.matchAll(/\sclass="([^"]*)"/g)].flatMap(([, value]) => value.split(/\s+/)).filter(Boolean);
		assert.ok(classes.length > 100);
		assert.deepEqual([...new Set(classes.filter((name) => !name.startsWith('sw-')))], [], 'every class begins with sw-');
		const images = tags(html, 'img');
		assert.ok(images.length > 20);
		for (const image of images) {
			assert.ok(attribute(image, 'alt'), `alt text: ${image}`);
			assert.ok(attribute(image, 'width') && attribute(image, 'height'), `size: ${image}`);
			assert.match(attribute(image, 'src')!, /\/file\/[a-z0-9-]+\?size=web$/);
			assert.equal(attribute(image, 'crossorigin'), base ? 'anonymous' : undefined);
		}
		assert.equal(images.filter((image) => attribute(image, 'loading') !== 'lazy').length, 1, 'only the opening picture loads at once');
		if (base) {
			const inside = [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map(([, url]) => url);
			assert.deepEqual(inside.filter((url) => !/^(https:\/\/|#)/.test(url)), [], 'every address is whole');
		}
		assert.equal(tags(html, 'h1').length, heading === 1 ? 1 : 0);
	}
});

test('every id is used once, and every part named in the contents is there', () => {
	const html = show(sample());
	const ids = [...html.matchAll(/\sid="([^"]*)"/g)].map(([, id]) => id);
	assert.equal(new Set(ids).size, ids.length);
	for (const [, id] of html.matchAll(/href="#([^"]*)"/g)) assert.ok(ids.includes(id), id);
	for (const [, id] of html.matchAll(/aria-labelledby="([^"]*)"/g)) assert.ok(ids.includes(id), id);
});

test('nothing typed by a person becomes markup or a script address', () => {
	const bad = '<img src=x onerror=alert(1)> "quoted" [press](javascript:alert(1)) [out](/\\evil.example)';
	const item: ExhibitItem = { ...blank, title: bad, creator: bad, date_text: bad, credit: bad, content_note: bad, accession: '"><b>', image: { ...blank.image!, alt: bad } };
	const entry = { thing: item, caption: bad };
	const place = { thing: { id: '"><b>', name: bad, summary: bad, point: { lat: 1, lng: 1, approximate: false } }, caption: bad };
	const html = show(
		only(
			[
				{ kind: 'section', anchor: 'a', layout: 'cover', title: bad, body: bad, cover: item },
				{ kind: 'text', layout: 'column', title: bad, body: bad },
				{ kind: 'quote', layout: 'large', body: bad, attribution: bad, item, start: 3 },
				{ kind: 'item', layout: 'wide', title: bad, body: bad, item: entry },
				{ kind: 'gallery', layout: 'wall', title: bad, body: bad, items: [entry, entry] },
				{ kind: 'recording', layout: 'player', title: bad, body: bad, start: 1, end: 9, item: { thing: { ...item, media: { id: '"><b>', type: 'audio', captions: true, lines: [{ at: 1, end: 2, speaker: bad, text: bad }] } }, caption: bad } },
				{ kind: 'map', layout: 'wide', title: bad, body: bad, places: [place] },
				{ kind: 'timeline', layout: 'line', title: bad, body: bad, items: [entry] }
			],
			{ title: bad, subtitle: bad, summary: bad, credits: bad }
		)
	);
	assert.equal(html.match(/<img src=x|<b>|(href|src|cite)="(javascript|[^"]*evil)[^"]*"/)?.[0], undefined);
	const names = [...html.matchAll(/<[a-z][\w-]*((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/g)].flatMap(([, all]) => [...all.matchAll(/([\w:-]+)="[^"]*"/g)].map(([, name]) => name));
	assert.ok(names.length > 50 && !names.some((name) => name.startsWith('on')));
});

test('a note covers the picture or recording, without needing JavaScript', () => {
	const noted = { ...blank, content_note: 'Shows a burial.' };
	const picture = show(only([{ kind: 'item', layout: 'wide', title: '', body: '', item: { thing: noted, caption: '' } }]));
	assert.match(picture, /<details class="sw-noted"><summary[^>]*>.*Shows a burial\..*<\/summary>[^]*<img/s);
	assert.doesNotMatch(picture, /<details[^>]*\sopen/);
	const media = { id: 'm1', type: 'audio' as const, captions: false, lines: [] };
	const heard = show(only([{ kind: 'recording', layout: 'player', title: '', body: '', start: 5, end: 65, item: { thing: { ...noted, media }, caption: '' } }]));
	assert.match(heard, /<details class="sw-noted">[^]*<audio[^>]*src="\/file\/m1#t=5,65"[^>]*controls/);
});

test('what a reader may not open is left out without breaking the page', () => {
	const closed = { ...blank, image: null };
	const entry = { thing: closed, caption: '' };
	const html = show(
		only([
			{ kind: 'section', anchor: 'a', layout: 'cover', title: 'One', body: '', cover: null },
			{ kind: 'item', layout: 'full', title: '', body: '', item: entry },
			{ kind: 'gallery', layout: 'wall', title: '', body: '', items: [] },
			{ kind: 'recording', layout: 'player', title: '', body: '', start: null, end: null, item: entry },
			{ kind: 'map', layout: 'wide', title: '', body: '', places: [{ thing: { id: 'p', name: 'Hidden', summary: '', point: null }, caption: '' }] },
			{ kind: 'quote', layout: 'column', body: '', attribution: '', item: null, start: null }
		])
	);
	assert.doesNotMatch(html, /<img|<audio|<svg|undefined|NaN/);
	assert.match(html, /This recording cannot be played here/);
	assert.match(html, /Not drawn on the map/);
});

test('rows of pictures keep their order and come out even', () => {
	const ratios = [0.68, 1.45, 0.7, 1.42, 0.68, 1.26, 1.25, 1.29];
	const rows = hang(ratios);
	assert.deepEqual(rows.flat(), [0, 1, 2, 3, 4, 5, 6, 7]);
	assert.deepEqual(rows.map((row) => row.length), [4, 4]);
	assert.deepEqual(hang([]), []);
	assert.deepEqual(hang([1.5]), [[0]]);
	assert.equal(hang(Array.from({ length: 60 }, () => 0.75)).flat().length, 60);
});

test('time runs forward, with undated things last', () => {
	const at = (title: string, date_sort: number | null, date_text = String(date_sort)) => ({ thing: { ...blank, title, date_sort, date_text }, caption: '' });
	const line = chronology([at('c', null, ''), at('b', 19090101, '1909'), at('a2', 1868), at('a1', 18680101, '1868')]);
	assert.deepEqual(line.map(({ entry }) => entry.thing.title), ['a2', 'a1', 'b', 'c']);
	assert.deepEqual(line.map(({ date }) => date), ['1868', '', '1909', '']);
	assert.deepEqual(line.map(({ apart }) => apart), [0, 0, 3, 0]);
	assert.equal(clock(75.9), '1:15');
	assert.equal(clock(3723), '1:02:03');
});

test('the drawn map keeps every place on the paper', () => {
	const place = (id: string, lat: number, lng: number, approximate = false) => ({ thing: { id, name: id, summary: '', point: { lat, lng, approximate } }, caption: '' });
	for (const places of [
		[place('one', 33.75, -84.39)],
		[place('one', 33.75, -84.39, true)],
		[place('north', 34.2, -84.39), place('south', 33.1, -84.391)],
		[place('Lagos', 6.5, 3.4), place('Atlanta', 33.7, -84.4), place('Bahia', -12.9, -38.5)]
	]) {
		const drawn = drawMap(places)!;
		for (const { x, y } of drawn.spots) assert.ok(x > 5 && x < 95 && y > 5 && y < 95, `${x}, ${y}`);
		assert.ok(drawn.bar > 2 && drawn.bar < 60 && drawn.across.length < 60, `scale ${drawn.bar}`);
	}
	assert.equal(drawMap([]), null);
});

test('one credit is printed once', () => {
	const from = (credit: string) => ({ thing: { ...blank, credit }, caption: '' });
	assert.equal(sharedCredit([from('A'), from('A')]), 'A');
	assert.equal(sharedCredit([from('A'), from('B')]), '');
	assert.equal(sharedCredit([from('A')]), '');
});

test('the stylesheet and script can be handed to other websites', () => {
	const css = readFileSync('src/lib/exhibit/exhibit.css', 'utf8').replace(/\/\*[^]*?\*\//g, '');
	assert.doesNotMatch(css, /@import|url\(|@font-face/, 'asks for nothing else');
	assert.doesNotMatch(css, /@media(?! \(prefers-reduced-motion)/, 'never asks how wide the window is');
	for (const [, name] of css.matchAll(/\.([a-z][\w-]*)/gi)) assert.ok(/^sw-/.test(name), name);
	const js = readFileSync('src/lib/exhibit/enhance.js', 'utf8');
	assert.doesNotMatch(js, /\bimport\b|innerHTML|outerHTML|insertAdjacentHTML|\beval\b|https?:\/\/(?!www\.w3\.org)/);
});

const at = (n: number, lat: number, lng: number, approximate = false) => ({ n, name: `Stop ${n}`, point: { lat, lng, approximate } });

test('the way of a tour is drawn inside its frame, and close numbers do not cover each other', () => {
	const stops = [at(1, 33.755, -84.381), at(2, 33.7551, -84.3808), at(3, 33.7555, -84.372), { n: 4, name: 'Kept', point: null }, at(5, 33.76, -84.37, true)];
	const drawn = drawWay({ stops, route: [[-84.381, 33.755], [-84.375, 33.7552], [-84.372, 33.7555]], streets: null })!;
	assert.deepEqual(drawn.spots.map(({ n }) => n), [1, 2, 3], 'a hidden place is not drawn, nor an area too large for the drawing');
	for (const { x, y } of drawn.spots) assert.ok(x > 5 && x < 95 && y > 5 && y < 95);
	const [one, two, three] = drawn.spots;
	assert.equal(three.lift, 0);
	assert.ok(one.lift && two.lift && one.lift !== two.lift, 'one goes above the line and the other below it');
	assert.match(drawn.route, /^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+){2}$/);
	assert.ok(drawn.shape >= 1.2 && drawn.shape <= 1.9);

	assert.equal(drawWay({ stops: [{ n: 1, name: 'Kept', point: null }], route: null, streets: null }), null);
	assert.equal(drawWay({ stops: [at(1, 33.755, -84.381)], route: null, streets: null }), null, 'one dot on an empty ground helps nobody');
	const vague = drawWay({ stops: [at(1, 33.75, -84.38, true), at(2, 33.76, -84.39, true)], route: null, streets: null })!;
	assert.equal(vague.route, '', 'nobody is led to a guess');
	assert.ok(vague.spots.every((spot) => spot.approximate && spot.r > 3));
});

test('a tour names its stops, and has a way out to the archive even without its introduction', () => {
	const tour = { facts: '2 stops', care: 'Mind the curb.', walk: '/c/a/tours/b/walk', stops: [at(1, 33.755, -84.381), { n: 2, name: 'Kept', point: null }], route: null, from_streets: false };
	const section = (n: number): ExhibitBlock => ({ kind: 'section', anchor: `stop-${n}`, layout: 'plain', title: `Stop ${n}`, body: '', cover: null, stop: { n, place: null, landmark: 'By the pump' } });
	const html = show(only([section(1), { kind: 'text', layout: 'column', title: '', body: 'Words' }, section(2)], { path: '/c/a/tours/b', tour }), { base: 'https://archive.example', heading: 2 });
	assert.equal(html.match(/href="https:\/\/archive\.example\/c\/a\/tours\/b"><span>Open the full tour/g)?.length, 2);
	assert.equal(html.match(/tours\/b\/walk"/g)?.length, 2);
	assert.match(html, /<nav class="sw-rooms" aria-label="The stops"/);
	assert.match(html, /data-part="Stop"/);
	assert.doesNotMatch(html, /This exhibit/);
	const classes = [...html.matchAll(/\sclass="([^"]*)"/g)].flatMap(([, value]) => value.split(/\s+/)).filter(Boolean);
	assert.deepEqual(classes.filter((name) => !name.startsWith('sw-')), []);
});
