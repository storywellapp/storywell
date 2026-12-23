import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { addressFor, forElsewhere } from '../src/lib/server/embed-html.ts';
import { cleanSite, embedSnippet, frameAddress, frameAncestors, parseSites, readEmbedSites, siteAllowed } from '../src/lib/shared/embed.ts';

test('a pasted address becomes the host it names', () => {
	assert.equal(cleanSite('https://www.YourMuseum.org/visit?x=1'), 'yourmuseum.org');
	assert.equal(cleanSite('yourmuseum.org'), 'yourmuseum.org');
	assert.equal(cleanSite('visit.yourmuseum.org.'), 'visit.yourmuseum.org');
	assert.equal(cleanSite('http://localhost:8080/'), 'localhost:8080');
	assert.equal(cleanSite('localhost'), 'localhost');
	assert.equal(cleanSite('müseum.example'), 'xn--mseum-kva.example');
	for (const bad of ['', '*', '*.org', 'museum', 'ftp://a.example', 'javascript:alert(1)', 'data:text/html,x', 'me@a.example', 'a b.example', 'a.example\\@evil.example']) {
		assert.equal(cleanSite(bad), null, bad);
	}
});

test('the list is read as people type it, and a bad line is named', () => {
	assert.deepEqual(parseSites(' yourmuseum.org\nhttps://www.yourmuseum.org/\n\nhammondshouse.org, b.example '), { sites: ['yourmuseum.org', 'hammondshouse.org', 'b.example'] });
	assert.match((parseSites('yourmuseum.org\nour website') as { problem: string }).problem, /“our” is not a website address/);
	assert.ok('problem' in parseSites(Array.from({ length: 51 }, (_, i) => `a${i}.example`).join('\n')));
	assert.deepEqual(readEmbedSites('not json'), []);
	assert.deepEqual(readEmbedSites('{"a":1}'), []);
});

test('only the listed website may ask', () => {
	const sites = ['yourmuseum.org'];
	for (const yes of ['https://yourmuseum.org', 'https://www.yourmuseum.org', 'http://yourmuseum.org']) assert.ok(siteAllowed(sites, yes), yes);
	for (const no of [
		'https://evil.example',
		'https://yourmuseum.org.evil.example',
		'https://evilyourmuseum.org',
		'https://visit.yourmuseum.org',
		'https://www.www.yourmuseum.org',
		'https://yourmuseum.org:8443',
		'https://yourmuseum.org/',
		'https://evil.example/yourmuseum.org',
		'null',
		'',
		null,
		undefined,
		'file://',
		'ftp://yourmuseum.org'
	]) {
		assert.ok(!siteAllowed(sites, no), String(no));
	}
	assert.ok(!siteAllowed([], 'https://yourmuseum.org'));
	assert.ok(siteAllowed(['a.example:8443'], 'https://a.example:8443'));
	assert.ok(!siteAllowed(['a.example:8443'], 'https://a.example'));
});

test('any website means any, except a test copy that was not listed', () => {
	assert.ok(siteAllowed(['*'], 'https://anywhere.example'));
	assert.ok(!siteAllowed(['*'], 'null'));
	assert.ok(!siteAllowed(['*'], 'http://localhost:3000'));
	assert.ok(siteAllowed(['*', 'localhost'], 'http://localhost:3000'));
	assert.ok(siteAllowed(['localhost'], 'http://localhost:9999'));
	assert.ok(siteAllowed(['localhost:3000'], 'http://localhost:3000'));
	assert.ok(!siteAllowed(['localhost:3000'], 'http://localhost:3001'));
});

test('the frame rule names the same websites', () => {
	assert.equal(frameAncestors([]), "frame-ancestors 'none'");
	assert.equal(frameAncestors(['a.example']), 'frame-ancestors http://a.example https://a.example http://www.a.example https://www.a.example');
	assert.equal(frameAncestors(['localhost']), 'frame-ancestors http://localhost:* https://localhost:*');
	assert.equal(frameAncestors(['*']), '', 'Google Sites refuses any page with this rule');
});

test('markup is readied for another website', () => {
	const options = { origin: 'https://archive.example', files: 'https://archive.example/embed/v1/file', shadow: true };
	const out = forElsewhere(
		'<!--[--><figure style="--a:1"><a href="https://archive.example/i/HS-1" title="5 > 4"><img src="https://archive.example/file/abc?size=web" alt="a &quot;b&quot; style=&quot;x&quot;"/></a></figure><video src="/file/v" controls><track src="/i/HS-1/captions/v"></video><p>if style="x" and src="/file/no"</p><a href="//evil.example">x</a><a href="#room">y</a><!--]-->',
		options
	);
	assert.ok(!out.includes('<!--'));
	assert.match(out, /<figure data-sw-style="--a:1">/);
	assert.match(out, /title="5 > 4"/);
	assert.match(out, /<img src="https:\/\/archive\.example\/embed\/v1\/file\/abc\?size=web" alt="[^"]+" crossorigin="anonymous" referrerpolicy="no-referrer" \/>/);
	assert.match(out, /<video src="https:\/\/archive\.example\/embed\/v1\/file\/v" controls crossorigin="anonymous">/);
	assert.match(out, /<track src="https:\/\/archive\.example\/embed\/v1\/file\/v\/captions\.vtt">/);
	assert.match(out, /<p>if style="x" and src="\/file\/no"<\/p>/, 'words are left alone');
	assert.match(out, /href="\/\/evil\.example"/);
	assert.match(out, /href="#room"/);
	assert.equal(forElsewhere('<img src="/file/a" crossorigin="anonymous">', options).match(/crossorigin/g)?.length, 1);
	assert.match(forElsewhere('<img srcset="/file/a?size=web 800w, /file/a 1600w">', options), /srcset="https:\S+\/file\/a\?size=web 800w, https:\S+\/file\/a 1600w"/);
	assert.match(forElsewhere('<i style="x:1"></i>', { ...options, shadow: false }), /<i style="x:1">/);
	assert.equal(addressFor('https://other.example/file/a', options), 'https://other.example/file/a');
});

test('the lines to paste are safe and complete', () => {
	const lines = embedSnippet('https://archive.example', '/c/a/stories/b', 'Open "this" <here>', { look: 'dark', accent: '#a63d2f', full: true, intro: false });
	assert.equal(
		lines,
		'<script src="https://archive.example/embed/v1.js" async></script>\n<storywell-embed src="https://archive.example/c/a/stories/b" look="dark" accent="#a63d2f" width="full" intro="off"><a href="https://archive.example/c/a/stories/b">Open &quot;this&quot; &lt;here&gt;</a></storywell-embed>'
	);
	assert.equal(embedSnippet('https://a.example', '/p/1', 'x', { look: 'page' }).includes('look='), false);
	assert.equal(frameAddress('https://a.example', '/p/1', { look: 'paper' }), 'https://a.example/embed/frame?path=%2Fp%2F1&look=paper');
});

test('the script other websites load is one plain script', () => {
	const read = (name: string) => readFileSync(new URL(`../src/lib/exhibit/${name}`, import.meta.url), 'utf8');
	const enhance = read('enhance.js').replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, '');
	const whole = `(() => { 'use strict'; const EMBED_CSS = '';\n${enhance}\n${read('embed-element.js')}\n})();`;
	assert.doesNotMatch(enhance, /^\s*(import|export)\b/m, 'enhance.js may not import anything, because it is sent as it stands');
	assert.match(enhance, /function enhance\b/);
	new Script(whole);
	new Script(`(() => {\n${enhance}\n${read('embed-frame.js')}\n})();`);
	assert.doesNotMatch(read('embed-element.js'), /cookie\s*=|localStorage|sessionStorage|indexedDB|sendBeacon/);
});
