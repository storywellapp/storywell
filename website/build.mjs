#!/usr/bin/env node
// Builds the Storywell website from the repository's own Markdown, so the site
// and the documentation never disagree. Output goes to website/dist.
//
//   node website/build.mjs            the public site
//   node website/build.mjs --preview  the same, marked as a preview and kept out of search engines

import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plain, renderMarkdown, sections } from '../src/lib/shared/markdown.ts';
import { SOURCE_URL } from '../src/lib/shared/product.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'website', 'dist');
const PREVIEW = process.argv.includes('--preview');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const pkg = JSON.parse(read('package.json'));

const PAGES = {
	'PRINCIPLES.md': '/principles',
	'docs/how-it-works.md': '/how-it-works',
	'docs/stewards-guide.md': '/guide',
	'docs/install.md': '/install',
	'SECURITY.md': '/security',
	'docs/threat-model.md': '/security#threat-model'
};

const esc = (value) =>
	String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Links between Markdown files become links between pages. Others go to the source. */
function relink(markdown, from) {
	return markdown.replace(/\]\(([^)\s]+)\)/g, (match, href) => {
		if (/^(https?:|mailto:|#|\/)/.test(href)) return match;
		const [path, hash] = href.split('#');
		const resolved = posix.normalize(posix.join(posix.dirname(from), path));
		if (PAGES[resolved]) return `](${PAGES[resolved]}${hash ? `#${hash}` : ''})`;
		return `](${SOURCE_URL}/blob/main/${resolved}${hash ? `#${hash}` : ''})`;
	});
}

function spans(nodes) {
	return nodes
		.map((node) => {
			if (node.t === 'text') return esc(node.v);
			if (node.t === 'code') return `<code>${esc(node.v)}</code>`;
			if (node.t === 'em') return `<em>${spans(node.c)}</em>`;
			if (node.t === 'strong') return `<strong>${spans(node.c)}</strong>`;
			if (!node.href) return spans(node.c);
			const outside = /^https?:/.test(node.href);
			return `<a href="${esc(node.href)}"${outside ? ' rel="noopener"' : ''}>${spans(node.c)}</a>`;
		})
		.join('');
}

function html(blocks) {
	return blocks
		.map((block) => {
			switch (block.type) {
				case 'title':
					return '';
				case 'heading':
					return `<h${block.level} id="${block.id}">${spans(block.c)}</h${block.level}>`;
				case 'paragraph':
					return `<p>${spans(block.c)}</p>`;
				case 'list':
					return `<${block.ordered ? 'ol' : 'ul'}>${block.items.map((item) => `<li>${spans(item)}</li>`).join('')}</${block.ordered ? 'ol' : 'ul'}>`;
				case 'quote':
					return `<blockquote><p>${spans(block.c)}</p></blockquote>`;
				case 'code':
					return `<pre><code>${esc(block.v)}</code></pre>`;
				case 'table':
					return `<div class="scroll-x"><table><thead><tr>${block.head.map((cell) => `<th>${spans(cell)}</th>`).join('')}</tr></thead><tbody>${block.rows
						.map((row) => `<tr>${row.map((cell) => `<td>${spans(cell)}</td>`).join('')}</tr>`)
						.join('')}</tbody></table></div>`;
				case 'rule':
					return '<hr />';
				default:
					return '';
			}
		})
		.join('\n');
}

const MARK = `<svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="16" cy="16" r="14"/><circle cx="16" cy="16" r="8.5"/><circle cx="16" cy="16" r="3"/></svg>`;
const NAV = [
	['/how-it-works', 'How it works'],
	['/principles', 'Principles'],
	['/guide', 'Guide'],
	['/security', 'Security'],
	['/install', 'Install'],
	['/status', 'Status']
];

function layout({ path, title, description, body }) {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${PREVIEW ? '<meta name="robots" content="noindex" />' : ''}
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:type" content="website" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="stylesheet" href="/site.css" />
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
${PREVIEW ? '<div class="preview-note">A preview of the Storywell website. Not public yet.</div>' : ''}
<header class="top"><div class="wrap">
<a class="brand" href="/">${MARK}<span>Storywell</span></a>
<nav class="nav" aria-label="Site">${NAV.map(([href, label]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
</div></header>
<main id="main">
${body}
</main>
<footer class="foot"><div class="wrap">
<div>
<p><a class="brand" href="/">${MARK}<span>Storywell</span></a></p>
<p>A community archive that people own together. Free software under the <a href="${SOURCE_URL}/blob/main/LICENSE">AGPL-3.0</a>. This site has no analytics, no cookies and no third-party requests, like Storywell itself.</p>
</div>
<div><span class="label">Read</span><ul>${NAV.slice(0, 4).map(([href, label]) => `<li><a href="${href}">${label}</a></li>`).join('')}</ul></div>
<div><span class="label">Use</span><ul><li><a href="/install">Install</a></li><li><a href="/status">What is here and what is not</a></li><li><a href="${SOURCE_URL}">Source code</a></li><li><a href="${SOURCE_URL}/blob/main/CONTRIBUTING.md">Contributing</a></li></ul></div>
</div></footer>
</body>
</html>
`;
}

function docPage({ path, file, title, lede, extra = [] }) {
	const blocks = [file, ...extra].flatMap((name, index) => {
		const parsed = renderMarkdown(relink(read(name), name));
		if (index === 0) return parsed;
		const heading = parsed.find((block) => block.type === 'title');
		const id = name.split('/').pop().replace('.md', '');
		return [{ type: 'heading', level: 2, id, c: heading?.c ?? [{ t: 'text', v: id }] }, ...parsed.map((block) => (block.type === 'heading' && block.level === 2 ? { ...block, level: 3 } : block))];
	});
	const first = blocks.findIndex((block) => block.type === 'heading');
	const intro = blocks.slice(0, first).filter((block) => block.type !== 'title');
	const rest = blocks.slice(first);
	const toc = rest.filter((block) => block.type === 'heading' && block.level <= 3);
	const description = lede ?? plain(intro.find((block) => block.type === 'paragraph')?.c ?? []);
	return layout({
		path,
		title: `${title} · Storywell`,
		description: description.slice(0, 200),
		body: `<div class="wrap doc">
<header><p class="label">Storywell</p><h1>${esc(title)}</h1><div class="lede">${html(intro)}</div></header>
<nav class="toc" aria-label="On this page"><span class="label">On this page</span><ol>${toc
			.map((block) => `<li${block.level === 3 ? ' class="sub"' : ''}><a href="#${block.id}">${spans(block.c)}</a></li>`)
			.join('')}</ol></nav>
<article class="prose">${html(rest)}
<p class="label" style="margin-top:3rem">This page is <a href="${SOURCE_URL}/blob/main/${file}">${file}</a> in the source.</p></article>
</div>`
	});
}

const shot = (name, alt, width, height, eager = false) =>
	`<img src="/assets/${name}.webp" alt="${esc(alt)}" width="${width}" height="${height}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" />`;
const framed = (name, alt, width = 1440, height = 900, eager = false) =>
	`<div class="frame"><div class="bar" aria-hidden="true"><span></span><span></span><span></span></div>${shot(name, alt, width, height, eager)}</div>`;
const phone = (name, alt, eager = false) => `<div class="phone">${shot(name, alt, 390, 844, eager)}</div>`;

const PRINCIPLES = [
	['The community decides', 'Running the software gives no special view. Each collection says who its stewards answer to.'],
	['Private until someone says otherwise', 'Everything starts hidden, including where a place is.'],
	['Ask first', 'What a depositor or a narrator agrees to is enforced, and they can withdraw.'],
	['Publishing takes two people', 'Hiding takes one, so protecting someone never waits.'],
	['Show your work', 'Every finding links to its evidence, and doubts stay visible.'],
	['Words can do harm', 'Respectful description, with the original wording kept for accuracy.'],
	['Keep it for the long term', 'Files are fingerprinted, checked for damage, and kept in open formats.'],
	['Free to leave', 'A full copy in the format libraries use, any time, without asking.'],
	['No tracking', 'No analytics, no outside scripts or map tiles, no record of who reads or scans.'],
	['AI only by consent', 'AI crawlers are turned away unless the community decides otherwise.']
];

const LIFE = [
	['It arrives', 'Fingerprinted in the browser, refused if a byte changes on the way.'],
	['A private draft', 'Only stewards can see it exists.'],
	['Described with care', 'Respectful titles, original wording kept, doubts marked.'],
	['Access, chosen twice', 'Who can find the record, and who can open the files.'],
	['Four questions', 'Rights, people, harm, accuracy.'],
	['A second steward', 'The person who sent it cannot approve it.'],
	['Published', 'To the people its access allows, in search, stories and tours.'],
	['Voices gather', 'Families and scholars add what they know.'],
	['Corrected', 'Every change to something public goes back to review.'],
	['Withdrawn at once', 'One steward can hide it everywhere, immediately.'],
	['Deleted for good', 'Two stewards and a fresh passkey.'],
	['Kept safe', 'Checked for damage, copied, exported.']
];

function home() {
	return layout({
		path: '/',
		title: 'Storywell · A community archive that people own together',
		description:
			'Open-source software for community archives: documents, oral histories, stories and walking tours, with the decisions about what is shown left to the community the records belong to.',
		body: `<section class="hero"><svg class="rings" viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="0.25"><circle cx="50" cy="50" r="48"/><circle cx="50" cy="50" r="36"/><circle cx="50" cy="50" r="24"/><circle cx="50" cy="50" r="12"/></svg>
<div class="wrap hero-grid">
<div>
<p class="label">Open source · Free to use · Version ${esc(pkg.version)}</p>
<h1>A community archive that people <em>own together</em>.</h1>
<p class="lede">Storywell keeps the records of a place or a people safe and findable, and leaves the decisions about what is shown with the community they belong to. Documents, photographs, oral histories, stories and walking tours, under one set of rules.</p>
<div class="btns"><a class="btn" href="/how-it-works">How it works</a><a class="btn quiet" href="/install">Install it</a></div>
<ul class="facts label"><li>About $5 a month to run</li><li>No server to patch</li><li>Leave any time with a full copy</li></ul>
</div>
<div class="shots">${framed('interview', 'An oral history in Storywell: a player above a transcript that follows the voice, with one part marked as kept private.', 1440, 1000, true)}${phone('stop-phone', 'A walking tour stop on a phone, with a drawn map of the route.', true)}</div>
</div></section>

<section class="band"><div class="wrap origin">
<p class="label">Why it exists</p>
<div>
<blockquote>It began with a descendants’ coalition, receiving theses, family papers and interviews about a place where people suffered.</blockquote>
<p>They needed those records kept safe, made findable, and shown with care for the families in them. Most community archives are kept by volunteers, not archivists. So Storywell carries the process for them: first steps that check themselves, a guide on every page, and rules written into the code that hold even when nobody remembers them.</p>
<p>It suits any community with a history worth keeping: a neighborhood, a congregation, a union, a family association, a town.</p>
</div>
</div></section>

<section class="band"><div class="wrap">
<div class="band-head"><p class="label">What it holds</p><div><h2>Everything a community keeps, in one place, under the same rules.</h2><p>Interviews, stories and places share the archive’s access rules, its two-steward review, and a withdrawal that reaches everywhere at once.</p></div></div>

<div class="feature"><div class="copy">
<h3>An archive you can walk into</h3>
<p>Items hang on a wall like objects in a gallery, or sit in a list or a timeline. Search reaches inside documents and recordings and opens them at the page or the moment.</p>
<ul><li>Names found across spellings and sound-alikes, marked as leads, not proof</li><li>Findings that cite their evidence and say how sure they are</li><li>A family’s memory beside the scholar’s description</li></ul>
</div>${framed('wall', 'The wall view of a sample collection, with stories, places and filters.')}</div>

<div class="feature"><div class="copy">
<h3>Interviews that stay the narrator’s</h3>
<p>Record in the browser in four steps that follow the Oral History Association’s principles. The narrator gets a private link to listen, read every line, and decide.</p>
<ul><li>Consent recorded, on tape, on paper or by link</li><li>Lines the narrator marks private never leave the Desk</li><li>Visitors hear a copy with those parts silenced</li><li>Closed until a year the narrator chooses, or withdrawn at once</li><li>A recording in progress survives a closed tab</li></ul>
</div><div class="pair-shots">${framed('recorder', 'The four steps for recording an interview, starting with what to tell the narrator.')}${phone('interview-phone', 'An interview playing on a phone, with the transcript following along.')}</div></div>

<div class="feature"><div class="copy">
<h3>Stories told through the records</h3>
<p>Stewards build a story from a few kinds of block: their own words, items with captions, quotes that open the interview at the right moment, and places.</p>
<ul><li>Each reader sees only what they are allowed to see</li><li>A withdrawn item quietly drops out of every story</li><li>Published by two stewards, like everything else</li></ul>
</div>${framed('story', 'A story page with an item, a quote from an interview with a link to listen, and a place.', 1440, 1000)}</div>

<div class="feature"><div class="copy">
<h3>Places, walks and signs</h3>
<p>Places are shown exactly, roughly, or not at all. Graves, sacred sites and homes start hidden. Maps are drawn from the archive’s own data, so no map company learns who looked at what.</p>
<ul><li>Walking tours with something to read or hear at each stop</li><li>“How far is the next stop” works on the phone, and the location never leaves it</li><li>QR markers for signs whose address never changes, and whose scans are never counted</li></ul>
</div>${framed('places', 'Places in a sample collection on a drawn map, with a walking tour.', 1440, 1000)}</div>

<div class="feature"><div class="copy">
<h3>A Desk that tells you what comes next</h3>
<p>Stewards work from a queue of what needs them. A new collection gets a short list of first steps that tick themselves off, and every page links to the guide.</p>
<ul><li>Four questions before anything is published</li><li>A second steward to approve it</li><li>A history that cannot be quietly edited</li></ul>
</div>${framed('desk', 'The Desk queue, with the getting-started list for a new collection.')}</div>
</div></section>

<section class="band"><div class="wrap">
<div class="band-head"><p class="label">What it promises</p><div><h2>Ten promises, each kept in code.</h2><p>A promise is only as good as what enforces it. Each one says how the software keeps it. A place where the code breaks one is a bug.</p></div></div>
<ol class="principles">${PRINCIPLES.map(([title, line], index) => `<li><span class="n">${String(index + 1).padStart(2, '0')}</span><h3>${esc(title)}</h3><p>${esc(line)}</p></li>`).join('')}</ol>
<p style="margin-top:1.75rem"><a href="/principles">Read the principles, and how the code keeps each one</a></p>
</div></section>

<section class="band"><div class="wrap">
<div class="band-head"><p class="label">The life of an item</p><div><h2>From the day it arrives to the day it is withdrawn.</h2><p>Every step is written to a history sealed with hashes, so a change anywhere shows.</p></div></div>
<ol class="life">${LIFE.map(([title, line]) => `<li><strong>${esc(title)}</strong><span>${esc(line)}</span></li>`).join('')}</ol>
<p style="margin-top:1.75rem"><a href="/how-it-works">Follow an item, an interview and a place through Storywell</a></p>
</div></section>

<section class="band"><div class="wrap">
<div class="band-head"><p class="label">Install</p><div><h2>Your own archive, on your own account.</h2><p>Storywell runs on Cloudflare. You need an account and, for most archives, the $5 a month Workers plan. The database sets itself up, and updates itself on upgrade.</p></div></div>
<div class="install">
<div class="card"><h3>The easy way</h3><p>Press the button, choose a name, make up a setup key, and deploy. Then visit your new address, enter the key, and make a passkey.</p><p><a class="btn" href="https://deploy.workers.cloudflare.com/?url=${esc(SOURCE_URL)}">Deploy to Cloudflare</a></p></div>
<div class="card"><h3>From a terminal</h3><pre><code>git clone ${esc(SOURCE_URL)}
cd storywell
npm install
npm run setup</code></pre><p><a href="/install">The install guide</a> covers domains, upgrades and costs.</p></div>
</div>
</div></section>

<section class="band"><div class="wrap origin">
<p class="label">Standing on</p>
<div><p><a href="https://mukurtu.org/">Mukurtu</a> showed that access should follow a community’s own protocols, and that one item can hold many accounts. If you need Indigenous cultural protocols and Traditional Knowledge Labels, use Mukurtu: it was built with and for those communities. <a href="https://omeka.org/">Omeka</a> showed how much one pool of items and Dublin Core can do. The interview steps follow the <a href="https://oralhistory.org/principles-and-best-practices-revised-2018/">Oral History Association</a>, and description follows <a href="https://www2.archivists.org/standards/archives-for-black-lives-in-philadelphia-a4blip-anti-racist-description-resources">Archives for Black Lives in Philadelphia</a>.</p></div>
</div></section>`
	});
}

function count(file) {
	return (read(file).match(/^test\(/gm) ?? []).length;
}

function status() {
	const readme = renderMarkdown(relink(read('README.md'), 'README.md'));
	const parts = sections(readme);
	const does = parts.find((part) => part.id === 'what-it-does');
	const notYet = parts.find((part) => part.id === 'what-is-not-here-yet');
	const migrations = readdirSync(join(ROOT, 'migrations')).filter((name) => name.endsWith('.sql')).length;
	return layout({
		path: '/status',
		title: 'Status · Storywell',
		description: 'What Storywell does today, what it does not do yet, and how it is tested.',
		body: `<div class="wrap doc">
<header><p class="label">Storywell ${esc(pkg.version)}</p><h1>Status</h1><div class="lede"><p>What works today, what is not here yet, and how it is checked. This page is built from the source, so it stays current.</p></div></header>
<nav class="toc" aria-label="On this page"><span class="label">On this page</span><ol><li><a href="#checked">How it is checked</a></li><li><a href="#works">What works</a></li><li><a href="#not-yet">Not here yet</a></li></ol></nav>
<article class="prose">
<h2 id="checked">How it is checked</h2>
<div class="status-grid">
<div class="stat"><b>${count('tests/e2e.test.mjs')}</b><span class="label">end-to-end tests on the real Workers runtime</span></div>
<div class="stat"><b>${count('tests/unit.test.ts')}</b><span class="label">unit tests, one of which compares the access rules in SQL and in code across more than twenty thousand cases</span></div>
<div class="stat"><b>${migrations}</b><span class="label">database versions, applied by the app itself</span></div>
</div>
<p>The end-to-end suite plants marked secrets in restricted items, private interview lines, unpublished stories and hidden places, then fetches every public page and data file as an anonymous visitor and fails if any secret appears.</p>
<h2 id="works">What works</h2>
${html(does?.blocks ?? [])}
<h2 id="not-yet">Not here yet</h2>
${html(notYet?.blocks ?? [])}
</article></div>`
	});
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'assets'), { recursive: true });
mkdirSync(join(OUT, 'fonts'), { recursive: true });

const pages = {
	'index.html': home(),
	'how-it-works.html': docPage({ path: '/how-it-works', file: 'docs/how-it-works.md', title: 'How it works' }),
	'principles.html': docPage({ path: '/principles', file: 'PRINCIPLES.md', title: 'Principles' }),
	'guide.html': docPage({ path: '/guide', file: 'docs/stewards-guide.md', title: 'A guide for stewards' }),
	'security.html': docPage({ path: '/security', file: 'SECURITY.md', title: 'Security', extra: ['docs/threat-model.md'] }),
	'install.html': docPage({ path: '/install', file: 'docs/install.md', title: 'Install' }),
	'status.html': status(),
	'404.html': layout({
		path: '',
		title: 'Not found · Storywell',
		description: 'This page does not exist.',
		body: '<div class="wrap doc"><header><h1>We could not find that page</h1><p><a href="/">Go to the home page</a></p></header></div>'
	})
};
for (const [name, content] of Object.entries(pages)) writeFileSync(join(OUT, name), content);

copyFileSync(join(ROOT, 'website', 'site.css'), join(OUT, 'site.css'));
copyFileSync(join(ROOT, 'static', 'favicon.svg'), join(OUT, 'favicon.svg'));
for (const name of readdirSync(join(ROOT, 'website', 'assets'))) copyFileSync(join(ROOT, 'website', 'assets', name), join(OUT, 'assets', name));
for (const name of ['newsreader-latin-opsz-normal.woff2', 'newsreader-latin-opsz-italic.woff2', 'instrument-sans-latin-wght-normal.woff2', 'ibm-plex-mono-latin-400-normal.woff2']) {
	copyFileSync(join(ROOT, 'static', 'fonts', name), join(OUT, 'fonts', name));
}
writeFileSync(
	join(OUT, '_headers'),
	`/*
  Content-Security-Policy: default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()
${PREVIEW ? '  X-Robots-Tag: noindex, nofollow\n' : ''}
/fonts/*
  Cache-Control: public, max-age=31536000, immutable
`
);
writeFileSync(join(OUT, 'robots.txt'), PREVIEW ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n');
console.log(`Built ${Object.keys(pages).length} pages into website/dist${PREVIEW ? ' as a preview' : ''}.`);
