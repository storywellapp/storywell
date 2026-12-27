// Reading the public record of something another place keeps. The answers in
// tests/fixtures/elsewhere came from the real sites in December 2026, cut short.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lookElsewhere, plain, rightsFrom } from '../src/lib/server/elsewhere.ts';

const saved = (name: string) => readFileSync(new URL(`./fixtures/elsewhere/${name}.json`, import.meta.url), 'utf8');
const asked: string[] = [];
const answering = (body: string, init: ResponseInit = { headers: { 'content-type': 'application/json' } }) =>
	(async (address: string | URL | Request, options?: RequestInit) => {
		asked.push(String(address));
		assert.equal(options?.redirect, 'manual', 'never follows them to another address');
		return new Response(body, init);
	}) as typeof fetch;
const found = async (address: string, name: string) => {
	const looked = await lookElsewhere(address, answering(saved(name)));
	assert.ok('found' in looked, JSON.stringify(looked));
	assert.doesNotMatch(JSON.stringify(looked), /<\/?\w+[ >]|&amp;|&quot;/, 'no markup is left');
	return looked.found;
};

test('elsewhere: a record at the Library of Congress', async () => {
	const one = await found('https://loc.gov/item/2017762891/?q=x', 'loc');
	assert.equal(asked.at(-1), 'https://www.loc.gov/item/2017762891/?fo=json&at=item');
	assert.match(one.title, /^Destitute pea pickers in California/);
	assert.deepEqual([one.creator, one.date_text, one.kind, one.rights], ['Lange, Dorothea, photographer', '1936', 'photograph', 'NKC']);
	assert.match(one.source, /Library of Congress/);
	assert.match(one.rights_note, /^No known restrictions/);
	assert.equal(one.source_url, 'https://www.loc.gov/item/2017762891/');
});

test('elsewhere: a record at Wikimedia Commons', async () => {
	const one = await found('https://commons.wikimedia.org/wiki/File:Migrant_Mother_(LOC_fsa.8b29516).jpg', 'commons');
	assert.match(asked.at(-1)!, /^https:\/\/commons\.wikimedia\.org\/w\/api\.php\?.*Migrant_Mother/);
	assert.match(one.title, /^Destitute pea pickers/);
	assert.match(one.creator, /Lange, Dorothea/);
	assert.match(one.source, /^Wikimedia Commons/);
	assert.ok(one.rights_note);
});

test('elsewhere: a record at the Digital Library of Georgia', async () => {
	const one = await found('https://dlg.usg.edu/record/geh_athpc_1117', 'dlg');
	assert.equal(asked.at(-1), 'https://dlg.usg.edu/record/geh_athpc_1117.json');
	assert.deepEqual([one.title, one.date_text, one.kind], ['1906 Atlanta Race Massacre', '1906', 'photograph']);
	assert.match(one.source, /Atlanta History Center/);
	assert.match(one.place, /Atlanta/);
	assert.notEqual(one.rights, '');
});

test('elsewhere: a record at the Internet Archive', async () => {
	const body = JSON.stringify({ metadata: { identifier: 'a', title: 'A film', mediatype: 'movies', creator: ['One', 'Two'], year: '1941', licenseurl: 'http://creativecommons.org/licenses/by/4.0/', description: '<b>Shown</b> at the <a href="x">hall</a>' } });
	const looked = await lookElsewhere('https://archive.org/details/a', answering(body));
	assert.ok('found' in looked);
	assert.deepEqual([looked.found.creator, looked.found.date_text, looked.found.kind, looked.found.rights, looked.found.summary], ['One; Two', '1941', 'video', 'CC-BY', 'Shown at the hall']);
});

test('elsewhere: no other address is ever asked', async () => {
	const never = (async () => assert.fail('asked')) as unknown as typeof fetch;
	for (const address of [
		'http://127.0.0.1/item/1', 'http://169.254.169.254/latest', 'https://www.loc.gov.example.org/item/1/', 'https://example.org/item/1', 'https://www.loc.gov:8443/item/1/', 'https://user@example.org/',
		'file:///etc/passwd', 'ftp://www.loc.gov/item/1', 'nonsense', '', 'https://www.loc.gov/', 'https://www.loc.gov/collections/x', 'https://archive.org/search', 'https://dlg.usg.edu/records', 'https://commons.wikimedia.org/wiki/Atlanta'
	])
		assert.ok('problem' in (await lookElsewhere(address, never)), address);
	// What is asked for is always at the one published address, whatever the path holds.
	await lookElsewhere('https://www.loc.gov/item/1/../../evil?fo=json', answering('{}'));
	await lookElsewhere('https://www.loc.gov/item/..%2f..%2fx/', answering('{}'));
	assert.ok(asked.every((address) => /^https:\/\/(www\.loc\.gov|commons\.wikimedia\.org|archive\.org|dlg\.usg\.edu)\//.test(address)));
});

test('elsewhere: a refusal, a move, a page or nonsense is not a record', async () => {
	const url = 'https://archive.org/details/a';
	for (const ask of [
		answering('{}'), answering('[]'), answering('null'), answering('not json'), answering('<p>', { headers: { 'content-type': 'text/html' } }),
		answering('{}', { status: 404, headers: { 'content-type': 'application/json' } }), answering('', { status: 302, headers: { location: 'http://127.0.0.1/' } }),
		answering('{"metadata":{"identifier":"a","title":{"x":1}}}'), (async () => { throw new Error('no answer'); }) as typeof fetch
	]) {
		const looked = await lookElsewhere(url, ask);
		assert.ok('problem' in looked && looked.problem.length > 20);
	}
});

test('elsewhere: a missing record and a busy archive are told apart, and a busy one is asked once more', async () => {
	const said = async (address: string, ask: typeof fetch) => ((await lookElsewhere(address, ask)) as { problem: string }).problem;
	const georgia = 'https://dlg.usg.edu/record/a_b_1';
	assert.match(await said(georgia, answering('', { status: 302, headers: { location: 'https://dlg.usg.edu/404' } })), /^The Digital Library of Georgia has no record/);
	assert.match(await said('https://commons.wikimedia.org/wiki/File:A.jpg', answering('{"query":{"pages":[{"title":"File:A.jpg","missing":true}]}}')), /^Wikimedia Commons has no record/);
	let times = 0;
	const busy = (async () => (times++, new Response('', { status: 503 }))) as typeof fetch;
	assert.match(await said(georgia, busy), /did not answer/);
	assert.equal(times, 2);
});

test('elsewhere: only an exact statement becomes a rights status', () => {
	assert.equal(rightsFrom('http://rightsstatements.org/vocab/InC/1.0/'), 'InC');
	assert.equal(rightsFrom('https://creativecommons.org/licenses/by-nc-sa/4.0/'), 'CC-BY-NC-SA');
	assert.equal(rightsFrom('https://creativecommons.org/licenses/by-sa/2.0/'), 'CNE');
	assert.equal(rightsFrom('Free to use, we think'), 'CNE');
	assert.equal(plain('a<script>alert(1)</script> &#60;b&#62; &amp; c', 50), 'a <b> & c');
	assert.equal(plain({ x: 1 }, 50), '');
});
