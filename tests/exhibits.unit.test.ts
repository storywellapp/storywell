import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANONYMOUS, type Viewer } from '../src/lib/server/access.ts';
import {
	chosenItems,
	cleanExhibitBlocks,
	exhibitFor,
	exhibitItems,
	exhibitSlug,
	exhibitStatements,
	listExhibits,
	searchToPick,
	showExhibit,
	unfinished,
	type CleanBlock,
	type ExhibitRow
} from '../src/lib/server/exhibits.ts';
import { chooseFile } from '../src/lib/server/files.ts';
import { locate, toBlocks, toRooms } from '../src/lib/exhibit/draft.ts';
import { missingFrom, readSeconds, STARTING_POINTS, type ExhibitBlockInput } from '../src/lib/exhibit/parts.ts';
import { LAYOUTS } from '../src/lib/exhibit/types.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';

const collection = { id: 'mill', slug: 'mill', title: 'The Mill', features: '{}' };
const steward: Viewer = { ...ANONYMOUS, memberId: 'm1', steward: ['mill'] };
const cousin: Viewer = { ...ANONYMOUS, memberId: 'm2', circles: ['families'] };

/** A small collection with one of everything that could leak. */
function world() {
	const { db, add, sqlite, counts } = database();
	add('collection', { id: 'mill', slug: 'mill', prefix: 'HS', title: 'The Mill' });
	add('collection', { id: 'other', slug: 'other', prefix: 'OT', title: 'Another' });
	add('circle', { id: 'families', collection_id: 'mill', name: 'Families' });
	const item = (n: number, row: Record<string, unknown> = {}, mime: string | null = 'image/jpeg') => {
		const id = `item${n}`;
		add('item', { id, collection_id: 'mill', accession: `HS-000${n}`, title: `Item ${n}`, kind: 'photograph', status: 'published', record_access: 'public', file_access: 'public', ...row });
		if (mime) {
			add('blob', { sha256: `sha${n}`, size: 10, mime });
			add('file', { id: `file${n}`, item_id: id, sha256: `sha${n}`, name: `${n}.bin`, width: 1200, height: 800 });
		}
		return id;
	};
	item(1, { creator: 'Ada Cole', source: 'Cole family', rights: 'NKC', date_sort: 19120101, alt_text: 'Six women at a gate.' });
	item(2, { date_sort: 18930101 });
	item(3, { title: 'SECRET draft', status: 'draft' });
	item(4, { title: 'SECRET stewards', record_access: 'stewards', file_access: 'stewards' });
	item(5, { title: 'Closed file', file_access: 'stewards' });
	item(6, { title: 'SECRET withdrawn', status: 'withdrawn' });
	item(7, { title: 'SECRET family', record_access: 'circle', file_access: 'circle' });
	add('item_circle', { item_id: 'item7', circle_id: 'families', scope: 'record' });
	add('item_circle', { item_id: 'item7', circle_id: 'families', scope: 'file' });
	item(8, { title: 'Interview', kind: 'oral-history' }, 'audio/mp4');
	const cue = (id: string, start: number, end: number, body: string, restricted = 0) =>
		add('cue', { id, item_id: 'item8', file_id: 'file8', start_ms: start * 1000, end_ms: end * 1000, speaker: 'Lena', body, restricted });
	cue('c1', 0, 10, 'Before the part.');
	cue('c2', 10, 20, 'We cooked in the front room.');
	cue('c3', 20, 30, 'SECRET my aunt never forgave them', 1);
	cue('c4', 30, 40, 'SECRET in a stretch kept back');
	cue('c5', 40, 50, 'The steps are still there.');
	add('interview', { item_id: 'item8', narrator: 'Lena', terms: JSON.stringify({ private_ranges: [[30000, 40000]] }) });
	const place = (id: string, row: Record<string, unknown> = {}) =>
		add('place', { id, collection_id: 'mill', name: id, summary: '', lat: 1.23456, lng: 2.34567, precision: 'exact', access: 'public', status: 'published', ...row });
	place('row');
	place('kitchen', { precision: 'approximate' });
	place('grave', { precision: 'hidden' });
	place('SECRETplace', { access: 'stewards' });
	add('item', { id: 'foreign', collection_id: 'other', accession: 'OT-0001', title: 'Elsewhere', status: 'published', record_access: 'public', file_access: 'public' });
	add('place', { id: 'foreignplace', collection_id: 'other', name: 'Elsewhere' });
	const publicCopy = () => {
		add('blob', { sha256: 'copy8', size: 9, mime: 'audio/mp4' });
		add('access_copy', { file_id: 'file8', sha256: 'copy8', name: 'public.m4a' });
	};
	return { db, add, sqlite, counts, publicCopy };
}

const exhibit = (row: Partial<ExhibitRow> = {}): ExhibitRow => ({
	id: 'ex1',
	collection_id: 'mill',
	slug: 'fed',
	title: 'Fed',
	subtitle: '',
	summary: '',
	credits: '',
	look: 'light',
	cover_item_id: null,
	access: 'public',
	circle_id: null,
	status: 'published',
	submitted_by: null,
	created_by: null,
	created_at: 1,
	updated_at: 1,
	published_at: 1,
	...row
});

async function put(w: ReturnType<typeof world>, input: unknown[], row: Partial<ExhibitRow> = {}) {
	const made = exhibit(row);
	w.add('exhibit', made);
	const cleaned = await cleanExhibitBlocks(w.db, 'mill', input);
	assert.ok('blocks' in cleaned, 'problem' in cleaned ? cleaned.problem : '');
	await w.db.batch(exhibitStatements(w.db, made.id, (cleaned as { blocks: CleanBlock[] }).blocks));
	return made;
}

const refused = async (w: ReturnType<typeof world>, block: unknown) => {
	const result = await cleanExhibitBlocks(w.db, 'mill', [block]);
	assert.ok('problem' in result, `should have refused ${JSON.stringify(block)}`);
	return (result as { problem: string }).problem;
};

test('saving: blocks may only hold things from this collection, in known shapes', async () => {
	const w = world();
	assert.match(await refused(w, { kind: 'iframe' }), /not a kind/);
	assert.match(await refused(w, null), /not a kind/);
	assert.match(await refused(w, { kind: 'item', layout: 'floating', entries: [{ accession: 'HS-0001' }] }), /laid out/);
	assert.match(await refused(w, { kind: 'item', entries: [{ accession: 'OT-0001' }] }), /no item OT-0001/);
	assert.match(await refused(w, { kind: 'map', entries: [{ place_id: 'foreignplace' }] }), /not in this collection/);
	assert.match(await refused(w, { kind: 'gallery', entries: [{ place_id: 'row' }] }), /takes items/);
	assert.match(await refused(w, { kind: 'text', entries: [{ accession: 'HS-0001' }] }), /does not hold/);
	assert.match(await refused(w, { kind: 'compare', entries: [1, 2, 5].map((n) => ({ accession: `HS-000${n}` })) }), /exactly two/);
	assert.match(await refused(w, { kind: 'recording', entries: [{ accession: 'HS-0001' }] }), /no sound or video/);
	assert.match(await refused(w, { kind: 'recording', start: '0:30', end: '0:20', entries: [{ accession: 'HS-0008' }] }), /end after it starts/);
	assert.match(await refused(w, { kind: 'recording', start: 'soon', entries: [{ accession: 'HS-0008' }] }), /1:23/);
	assert.match(await refused(w, { kind: 'gallery', entries: Array(61).fill({ accession: 'HS-0001' }) }), /up to 60/);
	assert.ok('problem' in (await cleanExhibitBlocks(w.db, 'mill', Array(301).fill({ kind: 'text' }))));
	assert.ok('problem' in (await cleanExhibitBlocks(w.db, 'mill', 'text')));
});

test('saving: numbers are matched in any case, times become seconds, and defaults are filled in', async () => {
	const w = world();
	const result = await cleanExhibitBlocks(w.db, 'mill', [{ kind: 'recording', start: '1:23', end: '1:02:03', entries: [{ accession: 'hs-0008', caption: ' Lena ' }] }]);
	assert.deepEqual('blocks' in result && result.blocks[0], {
		kind: 'recording',
		layout: LAYOUTS.recording[0],
		title: '',
		body: '',
		attribution: '',
		start_s: 83,
		end_s: 3723,
		entries: [{ item_id: 'item8', place_id: null, caption: 'Lena' }]
	});
	assert.equal(readSeconds(''), null);
	assert.equal(readSeconds('1:2:3:4'), undefined);
	assert.equal(readSeconds(-1), undefined);
});

test('starting points save as they are, and nothing unfinished can be published or seen', async () => {
	for (const [index, point] of STARTING_POINTS.entries()) {
		const w = world();
		const made = await put(w, point.blocks, { id: `start${index}` });
		assert.match((await unfinished(w.db, made.id))!, /not finished/);
		const shown = await showExhibit(w.db, ANONYMOUS, 'fed', collection);
		assert.deepEqual(shown?.blocks, [], point.key);
	}
	assert.equal(missingFrom({ kind: 'compare', title: '', body: '', entries: 1 }), 'Choose one more item to compare.');
	assert.equal(missingFrom({ kind: 'compare', title: '', body: '', entries: 2 }), null);
});

test('showing: a visitor sees only what is open to them, and emptied blocks go too', async () => {
	const w = world();
	const all = [1, 2, 3, 4, 6, 7].map((n) => ({ accession: `HS-000${n}`, caption: n > 2 ? `SECRET caption ${n}` : `Caption ${n}` }));
	await put(w, [
		{ kind: 'section', title: 'Pictures' },
		{ kind: 'gallery', layout: 'grid', entries: all },
		{ kind: 'timeline', entries: all },
		{ kind: 'item', title: 'SECRET title over a hidden item', entries: [{ accession: 'HS-0004' }] },
		{ kind: 'compare', entries: [{ accession: 'HS-0001', caption: 'Left' }, { accession: 'HS-0003', caption: 'SECRET right' }] },
		{ kind: 'quote', body: 'SECRET words from a closed file', entries: [{ accession: 'HS-0005' }] },
		{ kind: 'quote', body: 'Words from nobody’s item', attribution: 'A neighbor' },
		{ kind: 'map', entries: [{ place_id: 'row' }, { place_id: 'kitchen' }, { place_id: 'grave' }, { place_id: 'SECRETplace', caption: 'SECRET' }] },
		{ kind: 'section', title: 'SECRET room whose contents are all hidden', entries: [{ accession: 'HS-0004' }] },
		{ kind: 'item', entries: [{ accession: 'HS-0003' }] },
		{ kind: 'section', title: 'Pictures', entries: [{ accession: 'HS-0001' }] }
	], { cover_item_id: 'item7' });

	const shown = (await showExhibit(w.db, ANONYMOUS, 'fed', collection))!;
	assert.doesNotMatch(JSON.stringify(shown), /SECRET/);
	assert.equal(shown.cover, null);
	assert.deepEqual(shown.blocks.map((block) => block.kind), ['section', 'gallery', 'timeline', 'item', 'quote', 'map', 'section']);
	const [first, gallery, timeline, was, , map, last] = shown.blocks;
	assert.ok(gallery.kind === 'gallery' && timeline.kind === 'timeline' && was.kind === 'item' && map.kind === 'map' && first.kind === 'section' && last.kind === 'section');
	assert.deepEqual(gallery.items.map((entry) => entry.caption), ['Caption 1', 'Caption 2']);
	assert.deepEqual(timeline.items.map((entry) => entry.thing.accession), ['HS-0002', 'HS-0001'], 'in order of date');
	assert.equal(was.layout, 'wide');
	assert.deepEqual([first.anchor, last.anchor], ['pictures', 'pictures-2']);
	assert.deepEqual(gallery.items[0].thing.image, { id: 'file1', width: 1200, height: 800, alt: 'Six women at a gate.' });
	assert.equal(gallery.items[1].thing.image?.alt, 'Photograph: Item 2');
	assert.equal(gallery.items[0].thing.credit, 'Ada Cole. Cole family. No known copyright.');
	assert.deepEqual(map.places.map((entry) => entry.thing.point), [
		{ lat: 1.23456, lng: 2.34567, approximate: false },
		{ lat: 1.23, lng: 2.35, approximate: true },
		null
	]);

	const family = JSON.stringify(await showExhibit(w.db, cousin, 'fed', collection));
	assert.match(family, /SECRET family/);
	assert.doesNotMatch(family, /SECRET (draft|stewards|withdrawn|title|words)|SECRETplace/);
	const kept = JSON.stringify(await showExhibit(w.db, steward, 'fed', collection));
	assert.match(kept, /SECRET draft/);
	assert.doesNotMatch(kept, /SECRET withdrawn/, 'withdrawn is gone for everyone');
});

test('showing: an exhibit follows its own access, status and the collection’s settings', async () => {
	const w = world();
	const text = [{ kind: 'text', body: 'Words' }];
	await put(w, text, { id: 'a', slug: 'draft', status: 'draft' });
	await put(w, text, { id: 'b', slug: 'review', status: 'review' });
	await put(w, text, { id: 'c', slug: 'stewards', access: 'stewards' });
	await put(w, text, { id: 'd', slug: 'family', access: 'circle', circle_id: 'families' });
	await put(w, text, { id: 'e', slug: 'open' });
	const sees = async (viewer: Viewer, on = collection) => {
		const out = [];
		for (const slug of ['draft', 'review', 'stewards', 'family', 'open']) if (await showExhibit(w.db, viewer, slug, on)) out.push(slug);
		assert.deepEqual((await listExhibits(w.db, viewer, on)).map((row) => row.slug).sort(), [...out].sort(), 'the list agrees with the page');
		return out;
	};
	assert.deepEqual(await sees(ANONYMOUS), ['open']);
	assert.deepEqual(await sees(cousin), ['family', 'open']);
	assert.deepEqual(await sees(steward), ['draft', 'review', 'stewards', 'family', 'open']);
	assert.deepEqual(await sees(steward, { ...collection, features: '{"exhibits":false}' }), []);
	assert.equal((await showExhibit(w.db, ANONYMOUS, 'e', collection))?.path, '/c/mill/exhibits/open', 'found by id as well');
	assert.equal(await showExhibit(w.db, ANONYMOUS, 'open', { ...collection, id: 'other' }), null);
});

test('recordings: only what may be heard, only the open lines, only between the times', async () => {
	const w = world();
	await put(w, [
		{ kind: 'recording', title: 'SECRET until there is a public copy', start: '0:05', end: '0:45', entries: [{ accession: 'HS-0008' }] },
		{ kind: 'quote', body: 'We cooked in the front room.', start: 12, entries: [{ accession: 'HS-0008' }] },
		{ kind: 'quote', body: 'SECRET at a private moment', start: 22, entries: [{ accession: 'HS-0008' }] },
		{ kind: 'quote', body: 'SECRET in the stretch kept back', start: 35, entries: [{ accession: 'HS-0008' }] },
		{ kind: 'quote', body: '“SECRET my aunt never forgave them.”', entries: [{ accession: 'HS-0008' }] }
	]);
	const before = (await showExhibit(w.db, ANONYMOUS, 'fed', collection))!;
	assert.equal(await chooseFile(w.db, ANONYMOUS, 'file8'), null, 'no public copy, so no bytes');
	assert.deepEqual(before.blocks.map((block) => block.kind), ['quote']);
	assert.ok(before.blocks[0].kind === 'quote' && before.blocks[0].start === null && before.blocks[0].item?.media === null);
	assert.doesNotMatch(JSON.stringify(before), /SECRET/);

	w.publicCopy();
	const after = (await showExhibit(w.db, ANONYMOUS, 'fed', collection))!;
	const [recording, quote] = after.blocks;
	assert.ok(recording.kind === 'recording' && quote.kind === 'quote' && after.blocks.length === 2);
	assert.equal(quote.start, 12);
	assert.deepEqual(quote.item?.media?.lines, [], 'the words travel only with the recording');
	assert.deepEqual(recording.item.thing.media, {
		id: 'file8',
		type: 'audio',
		captions: true,
		lines: [
			{ at: 0, end: 10, speaker: 'Lena', text: 'Before the part.' },
			{ at: 10, end: 20, speaker: 'Lena', text: 'We cooked in the front room.' },
			{ at: 40, end: 50, speaker: 'Lena', text: 'The steps are still there.' }
		]
	});
	const asSteward = (await showExhibit(w.db, steward, 'fed', collection))!;
	assert.doesNotMatch(JSON.stringify(asSteward.blocks.filter((block) => block.kind === 'recording').map((block) => block.kind === 'recording' && block.item)), /SECRET/);
	const items = await exhibitItems(w.db, ANONYMOUS, ['item8', 'item4', 'item3'], { lines: true });
	assert.deepEqual([...items.keys()], ['item8']);
	assert.equal(items.get('item8')?.media?.lines.length, 3);
});

test('showing: a sealed file closes the picture and keeps the record', async () => {
	const w = world();
	w.sqlite.exec(`UPDATE item SET sealed_until = ${Date.now() + 1e9} WHERE id = 'item1'`);
	const found = (await exhibitItems(w.db, ANONYMOUS, ['item1'])).get('item1');
	assert.equal(found?.title, 'Item 1');
	assert.equal(found?.image, null);
});

test('showing: an organization’s own credit line is printed, unless it keeps it to itself', async () => {
	const w = world();
	w.add('field', { id: 'f1', collection_id: 'mill', key: 'credit', label: 'Credit line', shown: 1 });
	w.add('item_field', { item_id: 'item1', field_id: 'f1', value: 'Gift of the Cole family, 1994.' });
	assert.equal((await exhibitItems(w.db, ANONYMOUS, ['item1'])).get('item1')?.credit, 'Gift of the Cole family, 1994. No known copyright.');
	w.sqlite.exec("UPDATE field SET shown = 0, label = 'Credit line'");
	assert.doesNotMatch((await exhibitItems(w.db, ANONYMOUS, ['item1'])).get('item1')!.credit, /Gift/);
});

test('showing: the number of queries does not grow with the number of items', async () => {
	const w = world();
	const row = await put(w, [{ kind: 'gallery', entries: [{ accession: 'HS-0001' }] }]);
	w.counts.queries = 0;
	await exhibitFor(w.db, ANONYMOUS, row, collection);
	const small = w.counts.queries;
	const large = await put(w, Array.from({ length: 40 }, () => ({ kind: 'gallery', entries: [1, 2, 5, 7, 8].map((n) => ({ accession: `HS-000${n}` })) })), { id: 'ex2', slug: 'big' });
	w.counts.queries = 0;
	await exhibitFor(w.db, ANONYMOUS, large, collection);
	assert.ok(w.counts.queries <= small + 1, `${small} queries became ${w.counts.queries}`);
	assert.ok(small <= 12, `${small} queries`);
});

test('the picker says plainly what visitors would see', async () => {
	const w = world();
	const row = await put(w, [{ kind: 'gallery', entries: [1, 3, 4, 5, 6, 7, 8].map((n) => ({ accession: `HS-000${n}` })) }]);
	const notes = Object.fromEntries((await chosenItems(w.db, row)).map((item) => [item.accession, [item.shows, item.note]]));
	assert.deepEqual(notes['HS-0001'], ['all', '']);
	assert.match(notes['HS-0003'].join(' '), /^nothing A draft/);
	assert.match(notes['HS-0004'].join(' '), /^nothing Only stewards/);
	assert.match(notes['HS-0005'].join(' '), /^title Its file is not open/);
	assert.match(notes['HS-0006'].join(' '), /^nothing Withdrawn/);
	assert.match(notes['HS-0007'].join(' '), /^nothing Only people in chosen circles/);
	assert.match(notes['HS-0008'].join(' '), /^title It has private parts and no public copy/);
	const forFamily = await chosenItems(w.db, { ...row, access: 'circle', circle_id: 'families' });
	assert.equal(forFamily.find((item) => item.accession === 'HS-0007')?.shows, 'all');
	const found = await searchToPick(w.db, row, { q: 'item 2', only: '', page: 0 });
	assert.deepEqual(found.items.map((item) => item.accession), ['HS-0002']);
	assert.deepEqual((await searchToPick(w.db, row, { q: '', only: 'recordings', page: 0 })).items.map((item) => item.accession), ['HS-0008']);
	assert.ok(!(await searchToPick(w.db, row, { q: '', only: '', page: 0 })).items.some((item) => item.accession === 'HS-0006'));
});

test('addresses are made from titles', () => {
	assert.equal(exhibitSlug('Fed by the Second Kitchen!'), 'fed-by-the-second-kitchen');
	assert.equal(exhibitSlug('…'), 'exhibit');
});

test('the Desk turns a list into rooms and back again without losing anything', () => {
	const flat: ExhibitBlockInput[] = [
		{ kind: 'text', layout: 'large', title: '', body: 'Before any room' },
		{ kind: 'section', layout: 'cover', title: 'One', body: '', entries: [{ accession: 'HS-0001' }] },
		{ kind: 'recording', layout: 'player', title: '', body: '', start: 83, end: null, entries: [{ accession: 'HS-0008', caption: 'Lena' }] },
		{ kind: 'section', layout: 'plain', title: 'Two', body: '' },
		{ kind: 'map', layout: 'wide', title: '', body: '', entries: [{ place_id: 'row', caption: '' }] }
	];
	const rooms = toRooms(flat);
	assert.deepEqual(rooms.map((room) => [room.named, room.title, room.blocks.length]), [[false, '', 1], [true, 'One', 1], [true, 'Two', 1]]);
	const back = toBlocks(rooms);
	assert.deepEqual(back.map((block) => [block.kind, block.layout, block.title, block.body]), flat.map((block) => [block.kind, block.layout, block.title, block.body]));
	assert.equal(back[2].start, '1:23');
	assert.deepEqual(back[1].entries, [{ accession: 'HS-0001' }]);
	assert.deepEqual(back[4].entries, [{ place_id: 'row', caption: '' }]);
	assert.deepEqual(toBlocks(toRooms(back)), back, 'a second trip changes nothing');
	assert.equal(locate(rooms, 0)?.block?.kind, 'text');
	assert.equal(locate(rooms, 1)?.room.title, 'One');
	assert.equal(locate(rooms, 1)?.block, null);
	assert.equal(locate(rooms, 4)?.block?.kind, 'map');
	assert.equal(locate(rooms, 9), null);
});

test('a draft transcript nobody has checked stays out of exhibits, and so does a quote taken from it', async () => {
	const w = world();
	w.publicCopy();
	await put(w, [
		{ kind: 'recording', start: '0:05', end: '0:45', entries: [{ accession: 'HS-0008' }] },
		{ kind: 'quote', body: 'We cooked in the front room.', start: 12, entries: [{ accession: 'HS-0008' }] }
	]);
	const show = async () => (await showExhibit(w.db, ANONYMOUS, 'fed', collection))!.blocks;
	w.sqlite.exec("UPDATE file SET text_source = 'machine', text_checked_at = NULL WHERE id = 'file8'");
	const unchecked = await show();
	assert.deepEqual(unchecked.map((block) => block.kind), ['recording'], 'the recording still plays, without its words');
	assert.ok(unchecked[0].kind === 'recording' && !unchecked[0].item.thing.media?.captions && unchecked[0].item.thing.media?.lines.length === 0);
	w.sqlite.exec("UPDATE file SET text_checked_at = 1 WHERE id = 'file8'");
	const checked = await show();
	assert.deepEqual(checked.map((block) => block.kind), ['recording', 'quote']);
	assert.ok(checked[0].kind === 'recording' && checked[0].item.thing.media?.lines.length === 3);
});

test('a collection that turns places off shows none in its exhibits', async () => {
	const w = world();
	await put(w, [{ kind: 'text', body: 'Words' }, { kind: 'map', entries: [{ place_id: 'row' }] }]);
	const kinds = async () => (await showExhibit(w.db, ANONYMOUS, 'fed', collection))!.blocks.map((block) => block.kind);
	assert.deepEqual(await kinds(), ['text', 'map']);
	w.sqlite.exec(`UPDATE collection SET features = '{"places":false}' WHERE id = 'mill'`);
	assert.deepEqual(await kinds(), ['text']);
});
