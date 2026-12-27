#!/usr/bin/env node
/**
 * The words visitors see, and which languages have them.
 *
 *   node scripts/words.mjs            what each language is missing, and what it no longer needs
 *   node scripts/words.mjs list       every English sentence, as JSON
 *   node scripts/words.mjs new fr     starts src/lib/i18n/words/fr.json, or adds to it what is missing
 *
 * A sentence is found where the code passes it to t(), t.n(), phrase() or <T of>.
 * Lists of labels that other parts of the program use as well are read from their files.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { holes, pluralKey } from '../src/lib/i18n/say.ts';
import { BASES, PURPOSES, WISHES } from '../src/lib/shared/basis.ts';
import { GATHERING_KINDS, NOTE_KINDS, WIDEST_WORDS } from '../src/lib/shared/gatherings.ts';
import { LINK_CHOICES } from '../src/lib/shared/links.ts';
import { wordsNote } from '../src/lib/shared/pages.ts';
import { rightsUse } from '../src/lib/shared/rights.ts';
import { STANDARD_FIELDS, STANDARD_GROUPS } from '../src/lib/shared/standard-fields.ts';
import { STARTING_POINTS } from '../src/lib/shared/starting-points.ts';
import { ACCESS_LABEL, CERTAINTY, KINDS, LICENSES, RIGHTS, SUPPORT_LABEL } from '../src/lib/shared/vocab.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const FOLDER = join(ROOT, 'src/lib/i18n/words');

const LISTS = {
	'src/lib/shared/vocab.ts': [
		'Item',
		...KINDS.map(([, label]) => label),
		...RIGHTS.map(([, label]) => label),
		...LICENSES.map(([, label]) => label),
		...Object.values(ACCESS_LABEL),
		...CERTAINTY.flatMap(([, label, meaning]) => [label, meaning]),
		...Object.values(SUPPORT_LABEL)
	],
	'src/lib/shared/rights.ts': [...RIGHTS, ...LICENSES].map(([code]) => rightsUse(code)),
	'src/lib/shared/pages.ts': [wordsNote('machine', false), wordsNote('machine', true), wordsNote('typed', true), wordsNote('', true)],
	'src/lib/shared/basis.ts': [...BASES.map((basis) => basis.visitors).filter(Boolean), ...PURPOSES.map(([, label]) => label), ...WISHES.map(([, label]) => label)],
	'src/lib/shared/gatherings.ts': [...GATHERING_KINDS.map(([, label]) => label), ...NOTE_KINDS.flatMap((kind) => [kind.title, kind.ask]), ...Object.values(WIDEST_WORDS)],
	'src/lib/shared/links.ts': LINK_CHOICES.map((choice) => choice.label),
	'src/lib/shared/starting-points.ts': Object.values(STARTING_POINTS).flatMap(({ label, hint, twoPeople }) => [label, hint, twoPeople]),
	'src/lib/shared/standard-fields.ts': [...STANDARD_GROUPS, ...STANDARD_FIELDS.map((field) => field.label)]
};

const files = (folder) => readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? files(join(folder, one.name)) : [join(folder, one.name)]));
const STRING = String.raw`'((?:[^'\\\n]|\\.)*)'`;
const clean = (text) => text.replace(/\\(.)/g, '$1');

/** Every English sentence in the code, and the files it is in. */
export function wordsInCode() {
	const found = new Map();
	const add = (sentence, file) => found.set(sentence, [...new Set([...(found.get(sentence) ?? []), file])]);
	for (const file of files('src').filter((one) => /\.(svelte|ts|js)$/.test(one) && !one.startsWith('src/lib/i18n/'))) {
		const code = readFileSync(join(ROOT, file), 'utf8');
		for (const [, sentence] of code.matchAll(new RegExp(String.raw`(?<![\w.$])(?:t|phrase)\(\s*${STRING}`, 'g'))) add(clean(sentence), file);
		// The one script that also runs on other websites has its own name for t().
		if (file.endsWith('exhibit/enhance.js')) for (const [, sentence] of code.matchAll(new RegExp(String.raw`\bsay\(\s*${STRING}`, 'g'))) add(clean(sentence), file);
		for (const [, one, many] of code.matchAll(new RegExp(String.raw`(?<![\w.$])t\.n\([^'\n]*?,\s*${STRING},\s*${STRING}`, 'g'))) add(pluralKey(clean(one), clean(many)), file);
		for (const [, plain, quoted] of code.matchAll(new RegExp(String.raw`<T\s+of=(?:"([^"]*)"|\{${STRING}\})`, 'g'))) add(plain ?? clean(quoted), file);
	}
	for (const [file, list] of Object.entries(LISTS)) for (const sentence of list) add(sentence, file);
	return found;
}

export const languages = () => readdirSync(FOLDER).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5));
export const wordsOf = (lang) => JSON.parse(readFileSync(join(FOLDER, `${lang}.json`), 'utf8'));

/** What is wrong with one language's file, measured against the code. */
export function check(lang, found = wordsInCode()) {
	const words = wordsOf(lang);
	const problems = { missing: [], unused: [], uneven: [] };
	for (const english of found.keys()) if (!words[english] || (typeof words[english] === 'object' && !words[english].other)) problems.missing.push(english);
	for (const [english, translated] of Object.entries(words)) {
		if (!found.has(english)) problems.unused.push(english);
		const counted = english.includes(' | ');
		if (counted !== (typeof translated === 'object')) problems.uneven.push(`${english}: ${counted ? 'needs its forms' : 'is one sentence'}`);
		const need = holes(english.split(' | ').at(-1));
		for (const [form, sentence] of Object.entries(typeof translated === 'object' ? translated : { other: translated })) {
			// "One picture" may leave the number out.
			const has = holes(sentence);
			if (sentence && has !== need && !(form === 'one' && has === holes(english.split(' | ')[0]))) problems.uneven.push(`${english}: ${form} has ${has || 'nothing'}, and needs ${need || 'nothing'}`);
		}
	}
	return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [, , what, lang] = process.argv;
	const found = wordsInCode();
	if (what === 'list') console.log(JSON.stringify(Object.fromEntries([...found].map(([sentence, where]) => [sentence, where])), null, '\t'));
	else if (what === 'new' && /^[a-z]{2,3}(-[A-Za-z]{2,8})?$/.test(lang ?? '')) {
		const path = join(FOLDER, `${lang}.json`);
		const before = existsSync(path) ? wordsOf(lang) : {};
		const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
		const empty = (sentence) => (sentence.includes(' | ') ? Object.fromEntries(forms.map((form) => [form, ''])) : '');
		writeFileSync(path, `${JSON.stringify(Object.fromEntries([...found.keys()].map((sentence) => [sentence, before[sentence] ?? empty(sentence)])), null, '\t')}\n`);
		console.log(`${path}: ${found.size} sentences. Add '${lang}' to WRITTEN in src/lib/i18n/languages.ts when it is done.`);
	} else {
		console.log(`${found.size} sentences in the code.`);
		let bad = false;
		for (const one of languages()) {
			const problems = check(one, found);
			console.log(`\n${one}: ${problems.missing.length} missing, ${problems.unused.length} no longer used, ${problems.uneven.length} with other placeholders`);
			for (const [name, list] of Object.entries(problems)) for (const line of list) console.log(`  ${name}: ${line}`);
			bad ||= problems.missing.length > 0 || problems.uneven.length > 0;
		}
		if (bad) process.exitCode = 1;
	}
}
