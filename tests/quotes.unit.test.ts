// A quote must not go on publishing words that were later made private.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANONYMOUS } from '../src/lib/server/access.ts';
import { cleanExhibitBlocks, exhibitStatements, showExhibit } from '../src/lib/server/exhibits.ts';
import { blocksFor, blockStatements } from '../src/lib/server/stories.ts';
import { repeatsKept, type SpokenLine } from '../src/lib/shared/kept-words.ts';
// @ts-expect-error plain JavaScript
import { database } from './support/d1.mjs';

const kept = (text: string): SpokenLine => ({ text, state: 'kept' });
const open = (text: string): SpokenLine => ({ text, state: 'open' });
const unread = (text: string): SpokenLine => ({ text, state: 'unread' });

/** An interview where three stretches were made private after it was quoted. */
const told = [
	open('We lived on Harbor Street until the mill closed.'),
	kept('My uncle Ray took the payroll money from the office that night'),
	kept('and buried half of it under the porch.'),
	open('Nobody on the street would talk to the police.'),
	kept('Ray did it.'),
	open('And then we went to the church on Sunday, like always.'),
	kept('And then we went to the sheriff.'),
	open('I was nine years old.')
];

test('quotes: words from a private line are caught however they were copied', () => {
	const hidden = repeatsKept(told);
	const caught = {
		'the whole line': 'My uncle Ray took the payroll money from the office that night.',
		'part of a private line and the next open one': 'half of it under the porch. Nobody on the street would talk to the police.',
		'an open line running into part of a private one': 'We lived on Harbor Street until the mill closed. My uncle Ray took',
		'four words': 'They say he took the payroll money, and I believe it.',
		'two private lines, two words from each': '“that night and buried”',
		'shortened with an ellipsis': 'My uncle … buried half',
		'shortened with dots': 'Ray took ... the porch',
		'shortened with dots in brackets': 'Uncle Ray [. . .] under the porch',
		'a short private line among open ones': 'Nobody on the street would talk to the police. Ray did it. I was nine years old.',
		'only the short line': 'Ray did it',
		'capitals and punctuation': 'MY UNCLE, RAY: TOOK...',
		'a quote shorter than four words': 'the payroll money'
	};
	for (const [how, quote] of Object.entries(caught)) assert.equal(hidden(quote), true, how);
});

test('quotes: ordinary phrases and open words are left alone', () => {
	const hidden = repeatsKept(told);
	const fine = {
		'an open line': 'We lived on Harbor Street until the mill closed.',
		'two open lines': 'Nobody on the street would talk to the police … I was nine years old.',
		'ordinary words that an open line also has': 'And then we went to the church on Sunday',
		'three words in common': 'The church bought the payroll office in 1950.',
		'the same words in another order': 'That office paid my uncle. The money was for Ray and the night shift.',
		'no words at all': '“…”',
		nothing: ''
	};
	for (const [why, quote] of Object.entries(fine)) assert.equal(hidden(quote), false, why);
	assert.equal(hidden('And then we went to the sheriff'), true, 'the ordinary words lead into one that is not');
	assert.equal(repeatsKept([kept('and then we went to it')])('and then we went to it'), true, 'ordinary words count when no open line has them');
	assert.equal(repeatsKept([kept('and then we went to it'), unread('and then we went to it')])('and then we went to it'), true, 'an unchecked line is not an open one');
	assert.equal(repeatsKept([kept('Yes.'), open('Yes, I was born there.')])('Yes, I was born there.'), false, 'a private yes');
	assert.equal(repeatsKept([open('Everyone knew.')])('Everyone knew.'), false, 'nothing is private');
	assert.equal(repeatsKept([kept(''), kept('  …  ')])('Everyone knew.'), false, 'a private line whose words are gone');
});

test('quotes: apostrophes, accents and hidden characters make no difference', () => {
	const hidden = repeatsKept([kept("Don't tell José's mother"), kept('El niño se escondió allí'), kept('Đừng kể chuyện đó')]);
	assert.equal(hidden('He said “don’t tell Jose’s mother”'), true);
	assert.equal(hidden('dont tell Jose\u0301s mother'), true);
	assert.equal(hidden('El nino se escondio'), true);
	assert.equal(hidden('Don\u00ad\'t te\u200bll José\'s mother'), true);
	assert.equal(hidden('đừng kể chuyện đó'), true);
	assert.equal(hidden('El niño cantaba allí'), false);
});

test('quotes: scripts written without spaces, and scripts whose vowels are marks', () => {
	const chinese = repeatsKept([open('我們住在碼頭旁邊的老街'), kept('那天晚上我叔叔拿走了工資'), open('後來工廠關門了')]);
	assert.equal(chinese('我叔叔拿走了工資,後來工廠關門了'), true);
	assert.equal(chinese('叔叔……拿走了工資'), true);
	assert.equal(chinese('我們住在碼頭旁邊的老街'), false);
	const japanese = repeatsKept([open('港の近くに住んでいました。'), kept('叔父が給料を盗んでいました。')]);
	assert.equal(japanese('叔父が給料を盗んだ'), true);
	assert.equal(japanese('港の近くに住んでいました'), false, 'a shared verb ending is not a shared secret');
	const thai = repeatsKept([kept('ลุงของฉันเอาเงินเดือนไปซ่อน'), open('เราอยู่ใกล้ท่าเรือ')]);
	assert.equal(thai('ลุงของฉันเอาเงินเดือน'), true);
	assert.equal(thai('เราอยู่ใกล้ท่าเรือ'), false);
	const hindi = repeatsKept([kept('मेरे चाचा ने पैसे चुराए थे'), open('हम बंदरगाह के पास रहते थे')]);
	assert.equal(hindi('चाचा ने पैसे चुराए'), true);
	assert.equal(hindi('मेरी चाची ने पैसा चुराया'), false, 'different vowels are different words');
	assert.equal(repeatsKept([kept('삼촌이 그날 밤 월급을 가져갔어요')])('삼촌이 그날 밤 월급을'), true);
	assert.equal(repeatsKept([kept('سَرَقَ عمي المال من المكتب')])('سرق عمي المال من'), true);
});

/** One interview, told aloud above, quoted in an exhibit and in a story. */
async function quoted(quotes: { body: string; at?: number }[]) {
	const { db, add, sqlite } = database();
	add('collection', { id: 'mill', slug: 'mill', prefix: 'HS', title: 'The Mill' });
	add('item', { id: 'i1', collection_id: 'mill', accession: 'HS-0001', title: 'Interview', kind: 'oral-history', status: 'published', record_access: 'public', file_access: 'public' });
	add('blob', { sha256: 'sha1', size: 10, mime: 'audio/mp4' });
	add('file', { id: 'f1', item_id: 'i1', sha256: 'sha1', name: '1.m4a' });
	add('interview', { item_id: 'i1', narrator: 'Lena', terms: '{}' });
	told.forEach((line, at) => add('cue', { id: `c${at}`, item_id: 'i1', file_id: 'f1', start_ms: at * 10000, end_ms: at * 10000 + 10000, speaker: 'Lena', body: line.text, restricted: 0 }));
	add('exhibit', { id: 'e1', collection_id: 'mill', slug: 'fed', title: 'Fed', status: 'published', access: 'public' });
	add('story', { id: 's1', collection_id: 'mill', slug: 'fed', title: 'Fed', status: 'published', access: 'public' });
	const cleaned = await cleanExhibitBlocks(db, 'mill', [{ kind: 'text', body: 'Words' }, ...quotes.map(({ body, at }) => ({ kind: 'quote', body, start: at ?? null, entries: [{ accession: 'HS-0001' }] }))]);
	assert.ok('blocks' in cleaned);
	await db.batch(exhibitStatements(db, 'e1', cleaned.blocks));
	await db.batch(blockStatements(db, 's1', quotes.map(({ body, at }, sort) => ({ sort, kind: 'quote' as const, body, item_id: 'i1', place_id: null, at: at ?? null, caption: '', attribution: '' }))));
	const shown = async () => {
		const exhibit = await showExhibit(db, ANONYMOUS, 'fed', { id: 'mill', slug: 'mill', title: 'The Mill', features: '{}' });
		const story = await blocksFor(db, ANONYMOUS, 's1');
		const words = (blocks: { kind: string; body?: unknown }[]) => blocks.filter((block) => block.kind === 'quote').map((block) => block.body);
		return { exhibit: words(exhibit!.blocks), story: words(story) };
	};
	const close = () => told.forEach((line, at) => sqlite.exec(`UPDATE cue SET restricted = ${line.state === 'kept' ? 1 : 0} WHERE id = 'c${at}'`));
	return { db, sqlite, shown, close };
}

test('quotes: making lines private takes quotes from them out of exhibits and stories, with or without a time', async () => {
	const safe = 'Nobody on the street would talk to the police.';
	const leaks = ['half of it under the porch. Nobody on the street would talk', 'until the mill closed. My uncle Ray took', 'My uncle … buried half', 'to the police. Ray did it. And then'];
	const w = await quoted([{ body: safe, at: 32 }, ...leaks.map((body) => ({ body })), { body: leaks[1], at: 5 }]);
	const all = [safe, ...leaks, leaks[1]];
	assert.deepEqual(await w.shown(), { exhibit: all, story: all }, 'every quote shows while nothing is private');
	w.close();
	assert.deepEqual(await w.shown(), { exhibit: [safe], story: [safe] });
});

test('quotes: a stretch the narrator kept back counts even where no line is marked, and the Desk says why', async () => {
	const { quoteNotes } = await import('../src/lib/server/quotes.ts');
	const w = await quoted([{ body: 'took the payroll money' }]);
	w.sqlite.exec(`UPDATE interview SET terms = '{"private_ranges":[[10000,30000]]}'`);
	assert.deepEqual(await w.shown(), { exhibit: [], story: [] });
	const ask = (id: string, body: string, start: number | null) => ({ id, itemId: 'i1', body, start });
	const asked = [ask('a', 'took the payroll money', null), ask('b', 'Something else', 12), ask('c', 'I was nine years old.', 72)];
	const notes = await quoteNotes(w.db, asked);
	assert.deepEqual(notes.map((one) => one.name), ['“took the payroll money”', '“Something else”']);
	assert.match(notes[0].note, /repeats words from a part of the interview that is kept private/);
	assert.match(notes[1].note, /begins in a part of the recording that is kept private/);
	w.sqlite.exec("UPDATE file SET text_source = 'machine'");
	assert.match((await quoteNotes(w.db, asked))[2].note, /nobody has checked/);
});
