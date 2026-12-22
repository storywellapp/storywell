#!/usr/bin/env node
// Builds the Storywell website: one page that explains what Storywell is by
// hanging a small exhibition of real records, and labelling the software's own
// parts the same way. Output goes to website/dist.
//
//   node website/build.mjs         before the source code is public: no source,
//                                  license or Deploy links, and kept out of search engines
//   node website/build.mjs --open  with those links, and open to search engines
//
// The page loads one script, Storywell's own embed, which shows the sample exhibit.

import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp'; // comes with wrangler; used only here, to make smaller copies of the pictures
import { SOURCE_URL } from '../src/lib/shared/product.ts';
import { qrPath } from '../src/lib/server/qr.ts';
import { SAMPLES, work } from './records.mjs';

const DEMO_URL = 'https://storywell-demo.erikkwilder.workers.dev';
const DEMO_EXHIBIT_URL = `${DEMO_URL}/c/atlanta-at-paris-1900/exhibits/made-by-themselves`;
const EMBED_SCRIPT_URL = `${DEMO_URL}/embed/v1.js`;
const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${SOURCE_URL}`;

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'dist');
const OPEN = process.argv.includes('--open');

const keep = (value) =>
	String(value).replace(/(LOT|no\.|Vol\.|page|×) (?=\d)|(\d) (?=×|cm)|\b[A-Z]\. (?=[A-Z])/g, (m) => m.replace(' ', '\u00a0'));
const esc = (value) =>
	String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/* ---------- Objects and their labels ---------- */

const WIDTHS = [360, 720, 1100, 1600];
const copies = new Map();

/** The picture at each width that is made for it. `share` is how much of the window it fills: wide, then on a phone. */
function picture(it, share, { lazy = true } = {}) {
	const attrs = `width="${it.px[0]}" height="${it.px[1]}" alt="${esc(it.alt)}"${lazy ? ' loading="lazy" decoding="async"' : ' fetchpriority="high"'}`;
	if (it.asset) return `<img src="/assets/${it.asset}" ${attrs} />`;
	const widths = WIDTHS.filter((w) => w < it.px[0]);
	copies.set(it.name, widths);
	const src = (w) => `/records/${it.name}-${w}.webp`;
	return `<img src="${src(720)}" srcset="${widths.map((w) => `${src(w)} ${w}w`).join(', ')}" sizes="(max-width: 759px) ${share[1]}vw, ${share[0]}vw" ${attrs} />`;
}

/** What a museum prints beside an object: who, what, when, of what, how big, and where it is held. */
function label(it) {
	const made = [it.medium, it.size].filter(Boolean).join(', ');
	return [
		it.maker && `<span>${esc(keep(it.maker))}</span>`,
		`<cite>${esc(keep(it.title))}</cite>`,
		it.date && `<span>${esc(it.date)}</span>`,
		made && `<span>${esc(keep(made))}</span>`,
		it.held && `<span><a href="${it.link}">${esc(it.held)}, <span class="no">${esc(it.number)}</span></a></span>`,
		it.note && `<span class="more">${esc(keep(it.note))}</span>`
	]
		.filter(Boolean)
		.join('\n');
}

/** One object on a wall. Its width is its real width in centimeters, times the scale of that wall. */
function hung(it, scale, { cls = '', lazy = true } = {}) {
	const share = scale.map((n) => Math.min(100, Math.ceil(it.cm[0] * n)));
	return `<figure class="ob ${cls}" style="--w:${it.cm[0]}">${picture(it, share, { lazy })}<figcaption class="label">${label(it)}</figcaption></figure>`;
}

const scaleOf = ([wide, phone]) => `--wide:${wide};--phone:${phone}`;

/* ---------- The red room ---------- */

// Where each photograph hangs, in centimeters from the top left of the wall:
// first on a wide screen, then on a phone.
const WALL = { wide: [107.2, 67.6], phone: [50, 133.4] };
const HANG = [
	['first-congregational-church', 49, 1.4, 0, 0.6],
	['askew-self-portrait', 76, 0, 3, 23],
	['bazoline-usher', 93.6, 1, 2, 69],
	['band-on-steps', 0, 24.6, 0, 46.8],
	['nine-women-atlanta-university', 26.9, 24, 26.6, 0],
	['howard-family-carriage', 53.6, 23.8, 26.4, 47.2],
	['lawyers-home-atlanta', 80.6, 24.2, 19, 69.2],
	['reverend-proctor', 3.4, 47.1, 18, 112.8],
	['morris-brown-baseball', 20.9, 46.8, 20, 23.2],
	['group-on-steps-atlanta-university', 49.7, 47.3, 0, 91.6],
	['mcdougald-drug-store', 76.1, 46.9, 26.2, 91.8]
].map(([slug, ...at]) => ({ it: work(slug), at }));

function salon() {
	const pct = (n, of) => `${((n / of) * 100).toFixed(3)}%`;
	const [W, H] = WALL.wide;
	const [PW, PH] = WALL.phone;
	const pictures = HANG.map(({ it, at: [x, y, px, py] }) => {
		const w = it.cm[0];
		const place = `--x:${pct(x, W)};--y:${pct(y, H)};--w:${pct(w, W)};--px:${pct(px, PW)};--py:${pct(py, PH)};--pw:${pct(w, PW)}`;
		return `<a href="${it.link}" style="${place}">${picture(it, [Math.ceil((w / W) * 93), Math.ceil((w / PW) * 90)])}</a>`;
	}).join('\n');
	const outline = (kind, [w, h], from) =>
		`<svg class="on-${kind}" viewBox="-0.4 -0.4 ${w + 0.8} ${h + 0.8}" aria-hidden="true">${HANG.map(({ it, at }, i) => {
			const [cw, ch] = it.cm;
			return `<rect x="${at[from]}" y="${at[from + 1]}" width="${cw}" height="${ch}"/><text x="${at[from] + cw / 2}" y="${at[from + 1] + ch / 2}">${i + 1}</text>`;
		}).join('')}</svg>`;
	return {
		pictures: `<div class="salon" style="--ratio:${W}/${H};--pratio:${PW}/${PH}">${pictures}</div>`,
		key: `<div class="key">
${outline('wide', WALL.wide, 0)}${outline('phone', WALL.phone, 2)}
<ol>${HANG.map(({ it }) => `<li><a href="${it.link}">${esc(it.title)}</a>. ${esc(it.maker)}.</li>`).join('')}</ol>
<p>All made in 1899 or 1900. Library of Congress, LOT&nbsp;11930. Where the catalog gives no size, a photograph is hung at about the size of the others.</p>
</div>`
	};
}

/* ---------- The works, and the list of them ---------- */

const SPIRAL = work('chart-city-and-rural-population');
const ENSEMBLE = {
	...work('summit-avenue-ensemble'),
	note: 'From left: the photographer’s twin sons Clarence and Norman Askew, his son Arthur, their neighbor Jake Sansome, and his sons Robert and Walter.'
};
const DAUGHTER = work('askew-daughter');
const article = (page) => ({ ...work('du-bois-article-1900', page), title: `“The American Negro at Paris,” page ${576 + page}`, number: `page ${576 + page}`, medium: 'Printed in The American Monthly Review of Reviews' });
const SHOWN = ['chart-acres-of-land', 'chart-household-furniture', 'chart-taxable-property', 'chart-business-men'].map((slug) => work(slug));
const COUNTIES = work('chart-population-by-county');
const SONG = { ...work('fisk-swing-low-1909'), medium: 'Sound recording, 3 minutes', note: 'Recorded nine years after the Paris Exposition. It was not part of the exhibit there.' };

const SCREENS = {
	interview: { asset: 'interview-phone.webp', px: [390, 844], title: 'An interview, on a phone', date: '2026', medium: 'Screenshot, the sample archive', alt: 'An interview page on a phone. A player sits above the transcript, with the line being spoken marked and one part kept private.' },
	stop: { asset: 'stop-phone.webp', px: [390, 844], title: 'The second stop of a walking tour', date: '2026', medium: 'Screenshot, the sample archive', alt: 'A walking tour on a phone: a small drawn map with three stops, and the story of the place below it.' }
};

const ON_VIEW = [SPIRAL, ENSEMBLE, ...HANG.map(({ it }) => it), DAUGHTER, ...SHOWN, COUNTIES, work('du-bois-article-1900'), SONG];
const csv =
	[
		['Number', 'Title', 'Maker', 'Date', 'Medium', 'Size', 'Held by', 'Link'],
		...ON_VIEW.map((it) => [it.number, it.title, it.maker, it.date, it.medium, it.size || 'Not recorded', it.held, it.link])
	]
		.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
		.join('\r\n') + '\r\n';

const ROWS = 9;
const sheet = () =>
	`<table><thead><tr>${['Number', 'Title', 'Size'].map((name) => `<th scope="col">${name}</th>`).join('')}</tr></thead><tbody>${ON_VIEW.slice(0, ROWS)
		.map((it) => `<tr><td>${esc(it.number)}</td><td>${esc(it.title)}</td><td>${esc(keep(it.size || 'Not recorded'))}</td></tr>`)
		.join('')}</tbody></table>`;

function qr(url) {
	const { size, d } = qrPath(url);
	return `<svg viewBox="-3 -3 ${size + 6} ${size + 6}" role="img" aria-label="A QR code that opens the sample walking tour" shape-rendering="crispEdges"><rect x="-3" y="-3" width="${size + 6}" height="${size + 6}" fill="#fff"/><path d="${d}" fill="#171614"/></svg>`;
}

// What stands in the last room until the exhibit has loaded, or if it can't.
const EXHIBIT = JSON.parse(readFileSync(join(SAMPLES, 'exhibit.json'), 'utf8'));

/* ---------- Words ---------- */

const WHO = [
	['A descendants’ group or a neighborhood', 'Storywell was first built for a descendants’ group collecting family papers, research and interviews about a place where their ancestors suffered. They needed one safe place for all of it, easy for families to search, where the group decides what the public can see.'],
	['A museum with a catalog', 'You bring in the spreadsheet you already have, with your own numbers and your own columns, and add the pictures. Then you make an exhibit from it and show it on the museum’s existing website.'],
	['An oral history project', 'You record interviews in a web browser, or add recordings you already have. Each person listens back and agrees before anyone else hears them. Then you share the recording with its transcript beside it.'],
	['A photographer or an artist', 'You keep your original files unchanged, with their titles, dates and editions written beside them. You show one body of work as an exhibit and keep the rest private.']
];

// The path everything follows, from docs/how-it-works.md.
const PATH = [
	['Someone adds it.', 'A volunteer uploads a file, or a donor sends it through a private link without needing an account.'],
	['It starts private.', 'Only the people running the archive can see that it exists.'],
	['Someone describes it.', 'It gets a respectful title, a date, where it came from, and who holds the rights. The original wording is kept for accuracy.'],
	['You choose who sees it.', 'You decide who can find the description, and who can open the file itself. A file can also stay closed until a date you set.'],
	['You answer four questions.', 'Do we have the right to show it? Does it expose a living person? Could it lead someone to a grave or a home? Does the description say only what the record shows?'],
	['A second person approves it.', 'Whoever added it can’t approve it themselves.'],
	['It is shared.', 'It appears in search, stories, exhibits and tours for the people allowed to see it.'],
	['It comes down at once, if asked.', 'One person can hide it everywhere immediately. Nothing is lost, and the group can then decide what to do.'],
	['It is kept safe.', 'Storywell re-checks stored files for damage, and anyone running the archive can download a full copy.']
];

// The guidance Storywell follows, as PRINCIPLES.md and docs/how-it-works.md cite it.
const PRACTICE = [
	['Oral History Association', 'https://oralhistory.org/principles-and-best-practices-revised-2018/', 'how interviews are done. The person interviewed knows how it will be used, agrees to it, and reviews it before it’s shared.'],
	['Archives for Black Lives in Philadelphia', 'https://www2.archivists.org/standards/archives-for-black-lives-in-philadelphia-a4blip-anti-racist-description-resources', 'how things are described, in respectful words, with the original wording kept and warnings before hard material.'],
	['CARE Principles for Indigenous Data Governance', 'https://www.gida-global.org/careprinciples', 'the people the records are about decide how they are used.'],
	['Community Archives Toolkit', 'https://community-archives.gitbook.io/toolkit', 'how material is given, with plain-language agreements the giver can withdraw from.'],
	['NDSA Levels of Digital Preservation', 'https://ndsa.org/publications/levels-of-digital-preservation/', 'how files are kept safe: several copies, one of them far away, checked for damage.']
];

// Plain titles for the ten principles. PRINCIPLES.md in the repository explains how the code keeps each one.
const PROMISES = [
	['Your community is in charge', 'The people closest to the history decide what is kept and shown. Installing Storywell doesn’t give anyone a view of private material. Whoever holds the Cloudflare account could still reach the stored files, so your organization should hold that account itself.'],
	['Private until you choose to share', 'Everything you add, including where a place is, stays hidden until you decide to make it public.'],
	['People who give you material set the terms', 'If someone donates letters or gives an interview, the limits they set are built in, and they can take it back later.'],
	['Two people to share, one to take down', 'Nothing is shared until a second person has looked it over. Anyone running the archive can take something down at once.'],
	['Facts show their sources', 'When the archive says something about a person’s life, it links to the documents behind it and says how sure it is.'],
	['Careful with hurtful words', 'Old records use language that wounds. You can describe things respectfully, keep the original wording for accuracy, and warn readers first.'],
	['Files are checked for damage', 'Storywell regularly re-checks stored files and keeps everything in standard formats.'],
	['Take everything with you', 'Download a complete copy of your archive at any time, in the standard format libraries use.'],
	['No tracking', 'Storywell doesn’t track visitors or keep a record of who looked at what.'],
	['No AI training without consent', 'Programs that collect text for AI companies are turned away unless your community decides otherwise.']
];

// From the README's list of what Storywell does, in plain words.
const FEATURES = [
	[
		'For visitors',
		[
			'Browse the collection as a gallery wall, a list or a timeline.',
			'Walk through exhibits made of pictures, text, recordings, maps and timelines.',
			'Search the words inside documents and interview transcripts, and jump to the exact page or moment.',
			'Search for a person and also find other spellings and names that sound alike.',
			'Listen to interviews with the transcript following along, and link to any moment.',
			'Explore places on a map, and follow walking tours, with the distance to the next stop shown on your phone.',
			'Read findings: statements the archive makes, each linked to its evidence and marked with how sure the archive is.',
			'See a family’s memories next to a historian’s description of the same document.',
			'Share what you know, ask for access, suggest a correction, or ask for something to be taken down.'
		]
	],
	[
		'For the people who run it',
		[
			'A checklist that walks a new archive through its first steps, and a how-to guide on every screen.',
			'Upload documents, photos, audio and video. Text in PDFs and printed words in scans are read in your browser, so they can be searched.',
			'Bring in a catalog from a spreadsheet, keep your own numbers and your own fields, and undo an import that went wrong.',
			'Record interviews in the browser. The recording is saved as you go, so closing the tab by accident loses nothing.',
			'Ask for a first draft of a transcript, written by speech recognition software at Cloudflare. It is off unless you turn it on, the person interviewed has to agree, and nobody else sees it until someone has checked it.',
			'Send the person you interviewed a private link to review it and set their limits.',
			'Private donation links, so a family or researcher can send material without an account, and withdraw it later.',
			'Groups, so certain families can see what the public can’t.',
			'Printable QR codes for signs and plaques.',
			'A safekeeping page that checks files for damage and counts your copies.'
		]
	],
	[
		'How it’s built',
		[
			'It runs on Cloudflare (Workers, a D1 database and R2 file storage), so there is no server to install, update or repair.',
			'Sign-in uses passkeys, which your phone or computer unlocks with a fingerprint, face or PIN. There are no passwords.',
			'Every file gets a digital fingerprint when it’s uploaded, so any change or damage shows.',
			'Maps are drawn by Storywell itself, so no map company sees who looks at what.',
			'Exhibits are shown on other websites by a small script from your own archive. You list which websites may use it.',
			'It uses library standards: Dublin Core for descriptions, BagIt for full copies, and OAI-PMH so library catalogs can list your public records.',
			`${OPEN ? 'It’s open source under the AGPL-3.0 license, and depends' : 'It depends'} on very few outside packages, so it’s easier to keep running for years.`
		]
	]
];

const STEPS = [
	'Make a Cloudflare account, sign up for its $5-a-month Workers Paid plan, and turn on R2, its file storage.',
	`Press ${OPEN ? 'Deploy to Cloudflare' : 'the button that copies Storywell into that account'}, give your archive a name, and make up a setup key, which is a password you use once.`,
	'Connect the web address you want, such as archive.yourmuseum.org.',
	'Open your archive at that address, enter the setup key, and follow the checklist it gives you.'
];

/* ---------- Page frame ---------- */

const NAV = [
	['#what', 'What it does'],
	['#how', 'How it works'],
	['#promises', 'Promises'],
	['#get', 'How to get it']
];

function layout({ title, description, body, script = false }) {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${OPEN ? '' : '<meta name="robots" content="noindex" />\n'}<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:type" content="website" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="preload" href="/fonts/besley-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/fonts/special-gothic-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/site.css" />
${script ? `<script src="${EMBED_SCRIPT_URL}" async></script>\n` : ''}</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<header class="top">
<a class="brand" href="/">Storywell</a>
<nav aria-label="On this page">${NAV.map(([href, text]) => `<a href="/${href}">${text}</a>`).join('')}</nav>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
<p>The charts and photographs are held by the <a href="https://www.loc.gov/collections/african-american-photographs-1900-paris-exposition/">Library of Congress</a>, and went to the Paris Exposition of 1900. The article was digitized by the <a href="${work('du-bois-article-1900').link}">Internet Archive</a>. Each label links to the full record, with its original title and what is known about its rights. No person or institution shown here is connected with Storywell.</p>
<p>Storywell builds on <a href="https://mukurtu.org/">Mukurtu</a> and <a href="https://omeka.org/">Omeka</a>, and its interview steps follow the <a href="https://oralhistory.org/principles-and-best-practices-revised-2018/">Oral History Association’s guidelines</a>. If your community needs Indigenous cultural protocols and Traditional Knowledge Labels, use Mukurtu, which was built with and for those communities.</p>
<p>${OPEN ? `Storywell is free, open-source software under the <a href="${SOURCE_URL}/blob/main/LICENSE">AGPL-3.0</a> license. The <a href="${SOURCE_URL}">source code and technical documents</a> are on GitHub. ` : ''}Neither this site nor Storywell tracks visitors. The type is <a href="https://indestructibletype.com/Besley.html">Besley</a>, after the Clarendon that Robert Besley published in London in 1845, and Special Gothic.</p>
</footer>
</body>
</html>
`;
}

/* ---------- The rooms ---------- */

function home() {
	// Each wall has one scale: hundredths of the window's width for each centimeter, wide and on a phone.
	const S = { title: [0.468, 1.6], alone: [2.95, 4.5], line: [0.385, 0.76], places: [0.48, 1.6] };
	const red = salon();

	const title = `<section class="title" aria-labelledby="h-title">
<h1 id="h-title">Build an online archive of the history you look after.</h1>
<div class="wall" style="${scaleOf(S.title)}">
<div class="intro">
<p>Storywell is free software for museums, community groups, families and artists. It keeps photographs, documents, recordings and places together in one archive, and you decide what the public can see. You can turn what you hold into exhibits, and show them on the website you already have.</p>
<p class="go"><a href="${DEMO_URL}">See a sample archive</a><a href="#get">How to get it</a></p>
</div>
${hung(SPIRAL, S.title, { lazy: false, cls: 'solo' })}
${hung(ENSEMBLE, S.title, { lazy: false, cls: 'small' })}
</div>
</section>`;

	const who = `<section class="who" aria-labelledby="h-who">
<div class="lead">
<h2 id="h-who">Who it is for</h2>
<p>The charts and photographs on this page went to the 1900 Paris Exposition from W. E. B. Du Bois and Atlanta University. They stand in for what you might hold. Each wall has one scale, so a photograph is as small beside a chart as it really is. The titles on the charts use the words of their time.</p>
</div>
<dl>${WHO.map(([name, line]) => `<div><dt>${esc(name)}</dt><dd>${esc(line)}</dd></div>`).join('')}</dl>
</section>`;

	const bring = `<section class="bring" id="what" aria-labelledby="h-bring">
<h2 id="h-bring">Bring in what you have</h2>
<div class="three">
<p>Add photographs, scans, documents, sound and video. Storywell reads the printed words in a scan inside your own browser, so people can search for them.</p>
<p>If your catalog is a spreadsheet, bring in the whole list at once. You say what each column is, check the result, and can undo it.</p>
<p>To ask others for material, send them a private link. They read the terms, add their files without making an account, and can take them back later.</p>
</div>
<div class="table">
<figure class="page">${picture(article(1), [27, 82])}<figcaption class="label">${label(article(1))}</figcaption></figure>
<figure class="reading"><blockquote>We have thus, it may be seen, an honest, straightforward exhibit of a small nation of people, picturing their life and development without apology or gloss, and above all <mark>made by themselves</mark>.</blockquote><figcaption class="label"><cite>A sentence from the page</cite><span>Text read from the scan, 2026</span><span class="more">Someone who searches an archive for “made by themselves” is taken to this page.</span></figcaption></figure>
<figure class="list"><div class="scroll" tabindex="0" role="region" aria-label="List of works, first ${ROWS} rows">${sheet()}</div><figcaption class="label"><cite>List of the works on this page</cite><span>Spreadsheet, 2026. The first ${ROWS} of ${ON_VIEW.length} rows</span><span><a href="/list-of-works.csv" download>Download the whole list</a></span></figcaption></figure>
</div>
</section>`;

	const listen = `<section class="listen" aria-labelledby="h-listen">
<div class="words">
<h2 id="h-listen">Record people telling their own stories</h2>
<p>Interview an elder on a laptop or phone, with nothing to install. The recording is saved as you go. Add a written transcript, or have Storywell write a first draft that someone corrects. People can then read along as they listen, and search what was said.</p>
<p>Before anyone else hears it, the person you interviewed gets a private link to listen back. They can mark any part to keep private, decide who may listen, or take the whole interview back. If a part is private, visitors hear a copy with that part silenced, or can’t play the recording until there is one.</p>
<p class="go"><a href="${DEMO_URL}/i/HS-0011">Listen to the sample interview</a></p>
</div>
<figure class="screen">${picture(SCREENS.interview)}<figcaption class="label">${label(SCREENS.interview)}</figcaption></figure>
<figure class="sound"><audio controls preload="none" src="/records/fisk-swing-low-1909.mp3" aria-label="${esc(SONG.title)}"></audio><figcaption class="label">${label(SONG)}</figcaption></figure>
</section>`;

	const look = `<section class="red" aria-labelledby="h-look">
<h2 id="h-look">Look after it, and choose who sees it</h2>
${red.pictures}
<div class="three">
<p>For each thing, you choose who can find it and who can open it: anyone, certain families or groups, or only the people who run the archive. Everything starts private.</p>
<p>The file you add is kept exactly as it was. Storywell makes a smaller copy to show on web pages, and re-checks the original for damage.</p>
<p>You can download a full copy of everything at any time, in the standard format libraries use, and take it somewhere else.</p>
</div>
${red.key}
</section>`;

	const alone = `<section class="alone" id="how" aria-labelledby="h-how">
<div style="${scaleOf(S.alone)}">${hung({ ...DAUGHTER, note: 'The photograph has no title in the album it comes from. The title and the photographer’s name come from later research by D. Willis. The catalog does not give the girl’s name.' }, S.alone)}</div>
<h2 id="h-how">What happens to a photograph, from the day it arrives</h2>
<ol>${PATH.map(([name, line]) => `<li><b>${esc(name)}</b> ${esc(line)}</li>`).join('')}</ol>
<div class="practice">
<p>Each step is written to a history that can’t be quietly changed. The steps follow guidance published by archivists, oral historians and the communities they serve.</p>
<ul>${PRACTICE.map(([name, href, line]) => `<li><a href="${href}">${esc(name)}</a>: ${esc(line)}</li>`).join('')}</ul>
</div>
</section>`;

	const exhibits = `<section class="exhibits" aria-labelledby="h-exhibits">
<div class="wall" style="${scaleOf(S.line)}">
${SHOWN.map((it) => hung(it, S.line, { cls: 'under' })).join('\n')}
</div>
<div class="words">
<h2 id="h-exhibits">Make an exhibit from it</h2>
<p>An exhibit in Storywell is a page with rooms, like this one. In each room you can put pictures, your own writing, recordings with their transcripts, places on a map and a timeline, in the order you want people to meet them.</p>
<p>The things in an exhibit stay in the archive. When you correct a date or a name there, the exhibit is corrected too.</p>
</div>
<figure class="ob then">${picture(article(0), [24, 70])}<figcaption class="label">${label({ ...article(0), note: 'The photograph on the page shows how the charts and portraits were hung in Paris.' })}</figcaption></figure>
</section>`;

	const places = `<section class="places" aria-labelledby="h-places">
<div class="words">
<h2 id="h-places">Mark the places where it happened</h2>
<p>Put a house, a church or a mill on a map, and link it to what you hold about it. Join places into a walking tour that people follow on their phones. Graves and family homes can be left off the map, or shown only roughly.</p>
<p>Print a code for a sign. Someone standing there points their phone at it, and can read and listen on the spot.</p>
</div>
<div class="wall" style="${scaleOf(S.places)}">
${hung(COUNTIES, S.places, { cls: 'solo' })}
<figure class="ob sign">${qr(`${DEMO_URL}/m/millgate`)}<figcaption class="label"><cite>Code for a sign</cite><span>Ink on paper, 2026</span><span class="more">Point a phone at it to open the sample walking tour.</span></figcaption></figure>
<figure class="ob phone">${picture(SCREENS.stop)}<figcaption class="label">${label(SCREENS.stop)}</figcaption></figure>
</div>
</section>`;

	const last = `<section class="last" id="show" aria-labelledby="h-last">
<h2 id="h-last">Show it on the website you already have</h2>
<div class="words">
<p>Paste two lines into a page on your own website, and the exhibit appears there. It takes your site’s fonts and colors. If you take something down in the archive, it goes from your website too.</p>
<figure class="code"><pre tabindex="0"><code>${esc(`<script src="${EMBED_SCRIPT_URL}" async></script>`)}
${esc(`<storywell-embed src="${DEMO_EXHIBIT_URL}"></storywell-embed>`)}</code></pre><figcaption class="label"><cite>Two lines for a web page</cite><span>HTML, 2026</span><span class="more">They show the exhibit below, which is kept in the sample archive.</span></figcaption></figure>
</div>
<div class="opening">
<input type="checkbox" id="whole" />
<div class="cut"><storywell-embed src="${DEMO_EXHIBIT_URL}"><p class="name">${esc(EXHIBIT.title)}</p><p>${esc(EXHIBIT.summary)}</p><p class="go"><a href="${DEMO_EXHIBIT_URL}">Open the sample exhibit</a></p></storywell-embed></div>
<label for="whole"><span class="more-of">Show the whole exhibit</span><span class="less-of">Show only its opening</span></label>
</div>
</section>`;

	const promises = `<section class="promises" id="promises" aria-labelledby="h-promises">
<div class="lead"><h2 id="h-promises">Ten promises built into the software</h2><p>These are part of how Storywell works, so they hold no matter who is running it.</p></div>
<ol>${PROMISES.map(([name, line]) => `<li><h3>${esc(name)}</h3><p>${esc(line)}</p></li>`).join('')}</ol>
</section>`;

	const features = `<section class="inside" id="features" aria-labelledby="h-features">
<h2 id="h-features">What is in it, and how it is built</h2>
<div class="three">${FEATURES.map(([heading, items]) => `<div><h3>${esc(heading)}</h3><ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></div>`).join('')}</div>
<p class="not-yet"><b>Not built yet:</b> street maps under the drawn ones, reading handwriting, screens in languages other than English, and email alerts.</p>
</section>`;

	const get = `<section class="get" id="get" aria-labelledby="h-get">
<h2 id="h-get">How to get it</h2>
<dl><div><dt>Storywell</dt><dd>Free</dd></div><div><dt>Hosting, paid to Cloudflare</dt><dd>About $5 a month</dd></div></dl>
<div class="words">
<p>Your organization runs its own copy, in its own account at Cloudflare, a web hosting company. You control that account, and you can download everything at any time.</p>
<ol>${STEPS.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
${
	OPEN
		? `<p class="go"><a href="${esc(DEPLOY_URL)}">Deploy to Cloudflare</a><a href="${SOURCE_URL}">Read the source code</a><a href="${DEMO_URL}">See a sample archive</a></p>`
		: `<p>The source code is not public yet, so that button is not here yet either.</p><p class="go"><a href="${DEMO_URL}">See a sample archive</a></p>`
}
</div>
</section>`;

	return layout({
		title: 'Storywell: build an online archive of the history you look after',
		description:
			'Storywell is free software for museums, community groups, families and artists. It keeps photographs, documents, recordings and places in one archive, and you decide what the public can see.',
		body: [title, who, bring, listen, look, alone, exhibits, places, last, promises, features, get].join('\n\n'),
		script: true
	});
}

const pages = {
	'index.html': home(),
	'404.html': layout({
		title: 'Not found: Storywell',
		description: 'This page does not exist.',
		body: `<section class="title"><h1>There is nothing at this address.</h1><p class="go"><a href="/">Go to the Storywell home page</a></p></section>`
	})
};

rmSync(OUT, { recursive: true, force: true });
for (const dir of ['fonts', 'records', 'assets']) mkdirSync(join(OUT, dir), { recursive: true });
for (const [name, content] of Object.entries(pages)) writeFileSync(join(OUT, name), content);
writeFileSync(join(OUT, 'list-of-works.csv'), `\ufeff${csv}`);
copyFileSync(join(HERE, 'site.css'), join(OUT, 'site.css'));
copyFileSync(join(HERE, '..', 'static', 'favicon.svg'), join(OUT, 'favicon.svg'));
copyFileSync(join(SAMPLES, 'audio', 'fisk-swing-low-1909.mp3'), join(OUT, 'records', 'fisk-swing-low-1909.mp3'));
for (const name of readdirSync(join(HERE, 'fonts'))) copyFileSync(join(HERE, 'fonts', name), join(OUT, 'fonts', name));
for (const { asset } of Object.values(SCREENS)) copyFileSync(join(HERE, 'assets', asset), join(OUT, 'assets', asset));
for (const [name, widths] of copies) {
	for (const width of widths) await sharp(join(SAMPLES, 'web', `${name}.jpg`)).resize({ width }).webp({ quality: 78, effort: 5 }).toFile(join(OUT, 'records', `${name}-${width}.webp`));
}

const from = new URL(EMBED_SCRIPT_URL).origin;
writeFileSync(
	join(OUT, '_headers'),
	`/*
  Content-Security-Policy: default-src 'none'; script-src ${from}; connect-src ${from}; style-src 'self' 'unsafe-inline' ${from}; img-src 'self' ${from}; media-src 'self' ${from}; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()
${OPEN ? '' : '  X-Robots-Tag: noindex, nofollow\n'}
/fonts/*
  Cache-Control: public, max-age=31536000, immutable
`
);
writeFileSync(join(OUT, 'robots.txt'), OPEN ? 'User-agent: *\nAllow: /\n' : 'User-agent: *\nDisallow: /\n');
console.log(`Built ${Object.keys(pages).length} pages into website/dist${OPEN ? ', open to everyone' : ', before the source code is public'}.`);
