import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inLots, putWords, readTranslation, tidyWords, translateWords, wordsIn, worthAnotherLook } from '../src/lib/shared/translation.ts';

test('what a model answers is matched by number, and a text it left out stays empty', () => {
	const raw = JSON.stringify({ texts: [{ n: 2, words: ' Dos\u202e ' }, { n: 9, words: 'Nada' }, { n: 3, words: '' }, { n: 1, words: 7 }] });
	assert.deepEqual(readTranslation(raw, 3), [null, 'Dos', null]);
	assert.deepEqual(readTranslation('```json\n{"texts":[{"n":1,"words":"Uno"}]}\n```', 1), ['Uno']);
	for (const useless of ['', 'Here you are', '[]', '{"texts":{}}', '{"texts":[]}']) assert.equal(readTranslation(useless, 1), null);
});

test('texts are sent in lots, in their order, and a long one goes by itself', () => {
	const texts = ['a'.repeat(30), 'b'.repeat(30), 'c'.repeat(90), 'd'];
	assert.deepEqual(inLots(texts, 70).map((lot) => lot.map((text) => text[0]).join('')), ['ab', 'c', 'd']);
	assert.deepEqual(inLots([]), []);
	assert.match(translateWords('English', 'Spanish', ['Costs $5 & more']), /from English into Spanish[^]*\[\{"n":1,"words":"Costs \$5 & more"\}\]$/);
});

test('numbers and addresses that are not the same on both sides are pointed out', () => {
	assert.equal(worthAnotherLook('He paid $1,140 in 1905.', 'Pagó 1.140 dólares en 1905.'), null);
	assert.equal(worthAnotherLook('In 1905 it had 40 rooms.', 'በ፲፱፻፭ 40 ክፍሎች'), 'The number 1905 is in the original and not here.');
	assert.equal(worthAnotherLook('It had 40 rooms.', 'كان فيه ٤٠ غرفة'), null, 'digits of another script count');
	assert.match(worthAnotherLook('It opened in 1905.', 'Abrió en 1950.')!, /1905/);
	assert.match(worthAnotherLook('It opened.', 'Abrió en 1950.')!, /1950 is not in the original/);
	assert.match(worthAnotherLook('See [the record](/i/HS-0001).', 'Vea [el registro](/i/HS-0010).')!, /address/);
	assert.match(worthAnotherLook('Alonzo Herndon was born there.', '앨론조 허ndon은 그곳에서 태어났습니다.')!, /two kinds of letters/);
	assert.equal(worthAnotherLook('Alonzo Herndon was born there.', 'Alonzo Herndon은 그곳에서 태어났습니다.'), null);
	assert.match(worthAnotherLook(`${'The mill stood by the canal. '.repeat(6)}`, 'El molino.')!, /shorter/);
	assert.match(worthAnotherLook('The mill stood by the canal for many years.', 'The mill stood by the canal for many years.')!, /still the original/);
	assert.equal(worthAnotherLook('Anything at all', ''), null);
});

test('only words the archive wrote itself are looked at, and never what somebody said', () => {
	const page = () => ({
		item: { title: 'The mill', summary: 'A photograph.', source: 'The mill', content_note: '' },
		stop: { voice: { title: 'The mill', lines: [{ text: 'The mill' }] }, pictures: [{ caption: 'The mill' }] },
		blocks: [
			{ kind: 'quote', body: 'The mill', item: { accession: 'X' } },
			{ kind: 'quote', body: 'The mill', item: null }
		],
		when: new Date(0)
	});
	assert.deepEqual(wordsIn(page()), ['The mill', 'A photograph.']);
	const data = page();
	assert.deepEqual(putWords(data, new Map([['The mill', 'El molino'], ['Not here', 'Nada']])), ['El molino']);
	assert.equal(data.item.title, 'El molino');
	assert.equal(data.item.source, 'The mill');
	assert.equal(data.stop.voice.lines[0].text, 'The mill');
	assert.equal(data.stop.voice.title, 'The mill');
	assert.equal(data.stop.pictures[0].caption, 'El molino');
	assert.deepEqual(data.blocks.map((block) => block.body), ['The mill', 'El molino']);
	assert.equal(data.when instanceof Date, true);
});

test('letters that cannot be seen are taken out of what a person types', () => {
	assert.equal(tidyWords(' Uno\r\nDos\u200b\u202e '), 'Uno\nDos');
	assert.equal(tidyWords('می\u200cروم'), 'می\u200cروم', 'the ones a language needs stay');
});
