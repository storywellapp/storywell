// Pages in other languages: every sentence is there, nothing is lost on the way,
// and the right language is chosen.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { askedFor, chooseLanguage, LANGUAGE_IN_ENGLISH, LANGUAGE_NAMES, languageName, ownLang, readLanguages, WRITTEN } from '../src/lib/i18n/languages.ts';
import { cut, english, holes, makeTranslator } from '../src/lib/i18n/say.ts';
import { answered } from '../src/lib/shared/choices.ts';
import { invited } from '../src/lib/shared/invited.ts';
import { decadeWords, formatDay } from '../src/lib/shared/dates.ts';
import { check, languages, wordsInCode, wordsOf } from '../scripts/words.mjs';

const found = wordsInCode();

test('every language file has every sentence, with the same blanks and links in it', () => {
	assert.ok(found.size > 900, `only ${found.size} sentences were found in the code`);
	for (const lang of languages()) {
		const { missing, uneven } = check(lang, found);
		assert.deepEqual(missing, [], `${lang}: run node scripts/words.mjs new ${lang}, then translate what is empty`);
		assert.deepEqual(uneven, [], `${lang}: {names} and <tags> have to be the same as in the English`);
	}
});

test('no language file keeps sentences that are gone from the code', () => {
	for (const lang of languages()) assert.deepEqual(check(lang, found).unused, [], lang);
});

test('the languages a visitor can be offered are the ones with a file', () => {
	assert.deepEqual([...WRITTEN].sort(), languages().sort());
	for (const code of WRITTEN) assert.ok(LANGUAGE_NAMES[code] && LANGUAGE_IN_ENGLISH[code], code);
});

test('a translation has no exclamation marks and no straight quotes', () => {
	for (const lang of languages())
		for (const [sentence, words] of Object.entries(wordsOf(lang)))
			for (const one of typeof words === 'string' ? [words] : Object.values(words as Record<string, string>)) assert.doesNotMatch(one, /[!¡'"]/, `${lang}: ${sentence}`);
});

test('a missing translation shows the English, and an archive’s own words come first', () => {
	const t = makeTranslator('es', { Search: 'Buscar', Browse: '' }, { Search: 'Encontrar' }, false);
	assert.equal(t('Search'), 'Encontrar');
	assert.equal(t('Browse'), 'Browse');
	assert.equal(t('Page {page}', { page: 3 }), 'Page 3');
	assert.equal(t.unread, true);
	assert.equal(english.unread, false);
	// Names that every object has are not translations.
	assert.equal(t('constructor'), 'constructor');
});

test('counted sentences take the form the language asks for', () => {
	const t = makeTranslator('es', { '{n} item | {n} items': { one: '{n} pieza', other: '{n} piezas' } });
	const say = (n: number) => t.n(n, '{n} item', '{n} items');
	assert.deepEqual([say(0), say(1), say(2), say(1200)], ['0 piezas', '1 pieza', '2 piezas', '1,200 piezas']);
	assert.equal(english.n(1, '{n} item', '{n} items'), '1 item');
	assert.equal(english.n(1200, '{n} item', '{n} items'), '1,200 items');
});

test('a value with a tag or a blank in it stays what it was', () => {
	assert.deepEqual(cut('Read <a>the rules</a> first.'), [
		{ tag: null, text: 'Read ' },
		{ tag: 'a', text: 'the rules' },
		{ tag: null, text: ' first.' }
	]);
	assert.deepEqual(english.pieces('From <a>{title}</a>.', { title: '<b>{title}</b>' }), [
		{ tag: null, text: 'From ' },
		{ tag: 'a', text: '<b>{title}</b>' },
		{ tag: null, text: '.' }
	]);
	assert.equal(holes('{b} <a>{a}</a> {b}'), '</a> <a> {a} {b}');
});

test('the address comes first, then the last choice, then the browser, then the archive’s own language', () => {
	const both = readLanguages(JSON.stringify({ offered: { es: { read: null } } }));
	assert.deepEqual(both, { own: 'en', offered: [{ code: 'en', read: true }, { code: 'es', read: false }] });
	assert.equal(chooseLanguage(both, { address: 'es', cookie: 'en', browser: 'en' }), 'es');
	assert.equal(chooseLanguage(both, { address: 'xx', cookie: 'es', browser: 'en' }), 'es');
	assert.equal(chooseLanguage(both, { browser: 'es-MX,es;q=0.9,en;q=0.8' }), 'es');
	assert.equal(chooseLanguage(both, { browser: 'ko,en;q=0.5' }), 'en');
	assert.equal(chooseLanguage(both, {}), 'en');
	const own = readLanguages(JSON.stringify({ own: 'es', offered: { es: { read: { by: 'Ana', at: 1 } } } }));
	assert.equal(chooseLanguage(own, { browser: 'ko' }), 'es');
	assert.equal(own.offered[1].read, true);
	// Nobody has offered anything, or the setting is damaged, or the file has gone.
	for (const value of [null, 'not json', '[]', JSON.stringify({ own: 'fr', offered: { fr: {} } })]) assert.equal(chooseLanguage(readLanguages(value, ['es']), { address: 'es', cookie: 'es', browser: 'es' }), 'en');
	assert.equal(askedFor('en;q=0, es;q=0.1', ['en', 'es']), 'es');
});

test('the archive’s own words are marked when the page is in another language', () => {
	assert.equal(ownLang('en', 'es'), 'en');
	assert.equal(ownLang('es-MX', 'es'), undefined);
	assert.equal(ownLang('', 'es'), undefined);
	assert.equal(ownLang('" onclick="', 'es'), undefined);
	const t = makeTranslator('es', {}, {}, true, 'en');
	assert.deepEqual([t.own('x'), t.own('x', 'fr'), t.own('x', 'es')], ['en', 'fr', undefined]);
});

test('dates are written in the language of the page', () => {
	const day = Date.UTC(2026, 9, 5, 12);
	assert.match(formatDay(day, 'es'), /oct/i);
	assert.match(formatDay(day, 'ht'), /^\d+(ye)? oktòb \d{4}$/, 'browsers have no months in Haitian Creole');
	assert.equal(languageName('en', 'ht'), 'anglè');
	assert.equal(languageName('en', 'es'), 'inglés');
	assert.equal(makeTranslator('zh-Hans').list(['a', 'b']), 'a、b');
	assert.notEqual(formatDay(day, 'es'), formatDay(day));
	assert.equal(decadeWords(1950, english), '1950s');
});

test('the record of an answer keeps the English, and the language it was shown in', () => {
	assert.deepEqual(answered('es', [['<strong>Anyone</strong>, once the stewards publish it.', true], ['Let people download it', false]]), {
		shown_in: 'es',
		answers: ['Yes: Anyone, once the stewards publish it.', 'No: Let people download it']
	});
});

test('the script that also runs on other websites has its own English, and takes a translator', async () => {
	const { enhance } = await import('../src/lib/exhibit/enhance.js');
	const page = globalThis as unknown as { HTMLElement?: unknown };
	page.HTMLElement ??= class {};
	const nothing = { querySelectorAll: () => [] };
	assert.equal(typeof enhance(nothing), 'function');
	assert.equal(typeof enhance(nothing, english), 'function');
	// It is sent whole to other websites, so nothing in it may come from another file.
	const code = readFileSync(new URL('../src/lib/exhibit/enhance.js', import.meta.url), 'utf8');
	assert.doesNotMatch(code, /^import /m);
});

test('an invitation the Desk made is recognized, and one somebody wrote is left alone', () => {
	assert.deepEqual(invited('You are invited to be a steward of Mill (1912).'), { sentence: 'You are invited to be a steward of {name}.', values: { name: 'Mill (1912)' } });
	assert.deepEqual(invited('You are invited to the Elders circle of The Mill.')?.values, { circle: 'Elders', name: 'The Mill' });
	assert.equal(invited('Come and help us'), null);
	assert.equal(invited(''), null);
});
