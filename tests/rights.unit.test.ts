// Citation files, letters, the advice before answering, and permissions that end.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useAdvice } from '../src/lib/shared/advice.ts';
import { creditOf, permissionLetter, permissionOpen, permitLines, readDetails } from '../src/lib/shared/basis.ts';
import { toBibtex, toCsl, toRis, type CiteSource } from '../src/lib/shared/cite-files.ts';

const item: CiteSource = {
	title: 'Wash day, 50% off {and} more', creator: 'Ada Pruitt & Sons', date_text: '1912-05-03', accession: 'HS-0011', local_id: 'Box 4_a', collection: 'Harbor Street', archive: 'Sample Archive',
	url: 'https://archive.example.org/i/HS-0011', kind: 'photograph', summary: 'Two lines\nof words', language: 'en', place: 'Harbor Street', publisher: '', rights: 'In copyright', credit: 'Courtesy of Sam', accessed: ''
} as unknown as CiteSource;

test('citation files: RIS has one fact to a line and ends as it should', () => {
	const ris = toRis(item);
	const lines = ris.split('\r\n');
	assert.equal(lines[0], 'TY  - FIGURE');
	assert.ok(lines.includes('AB  - Two lines of words'));
	assert.ok(lines.includes('DA  - 1912/05/03') && lines.includes('PY  - 1912'));
	assert.ok(lines.includes('N1  - Credit: Courtesy of Sam'));
	assert.ok(!ris.includes('PB  - '), 'an empty fact is left out');
	assert.deepEqual(lines.slice(-2), ['ER  - ', '']);
	// A title cannot start a line of its own.
	assert.ok(!toRis({ ...item, title: 'x\r\nER  - \r\nTY  - BOOK' }).split('\r\n').slice(1, -2).some((line) => /^(ER|TY)/.test(line)));
});

test('citation files: BibTeX escapes what LaTeX would act on', () => {
	const bib = toBibtex(item);
	assert.match(bib, /^@misc\{HS-0011,\n/);
	assert.match(bib, /title = \{\{Wash day, 50\\% off \\\{and\\\} more\}\}/);
	assert.match(bib, /author = \{\{Ada Pruitt \\& Sons\}\}/);
	assert.match(bib, /Box 4\\_a, HS-0011, Harbor Street, Sample Archive/);
	const open = (words: string) => [...words.replace(/\\[{}]/g, '')].reduce((depth, letter) => depth + (letter === '{' ? 1 : letter === '}' ? -1 : 0), 0);
	assert.equal(open(bib), 0);
	assert.equal(open(toBibtex({ ...item, title: '}}, note={x', creator: '\\input{secret}' })), 0);
});

test('citation files: CSL has dates as numbers, and a vague date in its own words', () => {
	assert.deepEqual(toCsl(item).issued, { 'date-parts': [[1912, 5, 3]] });
	assert.deepEqual(toCsl({ ...item, date_text: 'about 1912, in spring' }).issued, { literal: 'about 1912, in spring' });
	assert.deepEqual(toCsl(item).author, [{ literal: 'Ada Pruitt & Sons' }]);
});

test('permission: it holds until its last moment, and only when it was given', () => {
	assert.equal(permissionOpen({ state: 'given', ends_at: null }, 5), true);
	assert.equal(permissionOpen({ state: 'given', ends_at: 6 }, 5), true);
	assert.equal(permissionOpen({ state: 'given', ends_at: 5 }, 5), false);
	for (const state of ['asked', 'refused', 'silent', '']) assert.equal(permissionOpen({ state, ends_at: null }, 5), false);
});

test('letters: one thing or many, and nothing invented where a name is missing', () => {
	const ask = { owner: '', archive: 'A', collection: 'A', address: 'https://archive.example.org', titles: ['Wash day'], from: '' };
	assert.match(permissionLetter(ask), /^Dear \(name\),\n\nI look after A, an online archive/);
	assert.match(permissionLetter(ask), /it belongs to you/);
	assert.match(permissionLetter({ ...ask, titles: ['a', 'b'], collection: 'C' }), /C at A[\s\S]*they belong to you[\s\S]* {2}a\n {2}b/);
});

test('advice: nobody gives away what is not theirs', () => {
	const about = (rights: string, basis: Parameters<typeof useAdvice>[0]['basis']) => useAdvice({ rights, basis, rights_holder: 'Sam' });
	assert.match(about('CC-BY', '')!.title, /do not need to ask/);
	assert.match(about('InC', 'permission')!.title, /belongs to Sam/);
	assert.match(about('InC', 'exception')!.words, /does not let you give permission/);
	assert.equal(about('InC', 'ours'), null);
});

test('credit and conditions: the owner’s words come first', () => {
	assert.equal(creditOf({ credit_line: ' As Sam asked ', creator: 'x', rights_holder: 'y' }, 'C', 'A'), 'As Sam asked');
	assert.match(creditOf({ credit_line: '', creator: 'Ada', rights_holder: '' }, 'C', 'A'), /Ada/);
	assert.deepEqual(permitLines({ credit: '', ends_at: null, words: '' }), []);
	assert.equal(permitLines({ credit: 'x', ends_at: Date.UTC(2027, 0, 5), words: 'Once.' }).length, 3);
	for (const broken of ['', null, 'nonsense', '4', 'null']) assert.deepEqual(readDetails(broken), {});
});
