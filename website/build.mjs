#!/usr/bin/env node
// Builds the Storywell website: one page that explains what Storywell is, who it
// is for, what it does, what it promises, and how to get it. The technical
// documentation stays in the repository. Output goes to website/dist.
//
//   node website/build.mjs            the public site
//   node website/build.mjs --preview  the same, marked as a preview and kept out of search engines
//
// Every picture is drawn here as SVG or HTML from shapes and type. The site
// loads no scripts.

import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCE_URL } from '../src/lib/shared/product.ts';
import { qrPath } from '../src/lib/server/qr.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'website', 'dist');
const PREVIEW = process.argv.includes('--preview');
const DEMO_URL = 'https://storywell-demo.erikkwilder.workers.dev';
const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${SOURCE_URL}`;

const esc = (value) =>
	String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/* ---------- Pictures ---------- */

const MARK = `<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="16" cy="16" r="14"/><circle cx="16" cy="16" r="8.5"/><circle class="mark-dot" cx="16" cy="16" r="3.6" stroke="none"/></svg>`;

const circlePath = (cx, cy, r) => `M ${cx - r},${cy} a ${r},${r} 0 1,1 ${2 * r},0 a ${r},${r} 0 1,1 ${-2 * r},0`;

/** A drawing of an archive website made with Storywell. */
function archiveSite() {
	const bars = Array.from({ length: 22 }, (_, i) => {
		const h = i >= 13 && i <= 16 ? 2 : Math.round(8 + 22 * Math.abs(Math.sin(i * 0.9 + 0.3)));
		return `<rect x="${i * 6}" y="${16 - h / 2}" width="3.2" height="${h}" rx="1.6"/>`;
	}).join('');
	return `<figure class="site" aria-label="A drawing of an archive website made with Storywell">
<div class="site-bar" aria-hidden="true"><span></span><span></span><span></span></div>
<div class="site-body">
<div class="site-head"><b>Harbor Street Mill Archive</b><span>Collection · Stories · Map</span></div>
<div class="site-search"><span>Search letters, photos and interviews</span><b>Hester</b></div>
<div class="site-grid">
<div class="tile letter"><small>Letter</small><b>Martha Hester to her sister</b><span class="art"></span></div>
<div class="tile photo"><small>Photograph</small><b>Spinning room workers</b><span class="art"></span></div>
<div class="tile voice"><small>Interview</small><b>Lena Sayles remembers the strike</b><svg class="art" viewBox="0 0 132 32" aria-hidden="true">${bars}</svg></div>
<div class="tile walk"><small>Walking tour</small><b>The Canal Row walk</b><svg class="art" viewBox="0 0 132 40" aria-hidden="true"><path d="M6 32 C 30 10, 50 34, 70 18 S 110 6, 126 10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="0.1 8"/><circle cx="6" cy="32" r="4.5"/><circle cx="70" cy="18" r="4.5"/><circle cx="126" cy="10" r="4.5"/></svg></div>
</div>
</div>
</figure>`;
}

/** Who can see what, as three circles. */
function rings() {
	const c = 320;
	return `<figure class="rings-fig"><svg class="rings" viewBox="-24 -24 688 688" role="img" aria-labelledby="rings-title">
<title id="rings-title">Who can see what. Anyone can see the strike handbill. Only certain families can see grandmother's letters. Only you can see where the graves are.</title>
<defs>
<path id="ring-out" d="${circlePath(c, c, 300)}"/>
<path id="ring-mid" d="${circlePath(c, c, 205)}"/>
<path id="ring-in" d="${circlePath(c, c, 84)}"/>
</defs>
<g class="spin"><circle cx="${c}" cy="${c}" r="300" fill="none" stroke="rgb(255 255 255 / 0.55)" stroke-width="2.5" stroke-dasharray="1 11" stroke-linecap="round"/></g>
<circle cx="${c}" cy="${c}" r="205" fill="rgb(255 203 61 / 0.13)" stroke="#ffcb3d" stroke-width="2.5"/>
<circle class="ripple" cx="${c}" cy="${c}" r="300" fill="none" stroke="#fff" stroke-width="1.5"/>
<circle class="ripple two" cx="${c}" cy="${c}" r="300" fill="none" stroke="#ffcb3d" stroke-width="1.5"/>
<circle cx="${c}" cy="${c}" r="110" fill="#ff5a36"/>
<text><textPath href="#ring-out" startOffset="25%" text-anchor="middle">ANYONE</textPath></text>
<text><textPath href="#ring-mid" startOffset="25%" text-anchor="middle" style="fill:#ffcb3d">ONLY CERTAIN FAMILIES</textPath></text>
<text style="fill:#15161b"><textPath href="#ring-in" startOffset="25%" text-anchor="middle">ONLY YOU</textPath></text>
<g class="item"><rect x="${c - 7}" y="${c - 4}" width="14" height="17" rx="2" fill="#15161b"/><text x="${c}" y="${c + 40}" text-anchor="middle" style="fill:#15161b">Where the</text><text x="${c}" y="${c + 62}" text-anchor="middle" style="fill:#15161b">graves are</text></g>
<g class="item"><circle cx="${c}" cy="${c + 140}" r="7" fill="#ffcb3d"/><text x="${c}" y="${c + 176}" text-anchor="middle">Grandmother’s letters</text></g>
<g class="item"><circle cx="${c}" cy="${c + 236}" r="7" fill="#fff"/><text x="${c}" y="${c + 272}" text-anchor="middle">The strike handbill</text></g>
</svg></figure>`;
}

/** A recording as a waveform, with the part the speaker kept private silenced. */
function waveform() {
	const bars = 150;
	const quiet = [96, 123];
	let out = '';
	for (let i = 0; i < bars; i++) {
		if (i >= quiet[0] && i <= quiet[1]) continue;
		const h = Math.round(14 + 100 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.113)) + 38 * Math.abs(Math.sin(i * 1.71 + 0.4)) * Math.abs(Math.sin(i * 0.09)));
		out += `<rect class="bar" x="${i * 8}" y="${95 - h / 2}" width="4.5" height="${h}" rx="2.25"/>`;
	}
	const qx = quiet[0] * 8;
	const qw = (quiet[1] - quiet[0]) * 8 + 4.5;
	return `<svg class="wave" viewBox="0 -42 1200 232" role="img" aria-labelledby="wave-title">
<title id="wave-title">An interview as a sound wave. One stretch is flat: the person interviewed asked to keep that part private, so visitors hear silence there.</title>
${out}
<rect class="quiet" x="${qx}" y="93.5" width="${qw}" height="3" rx="1.5"/>
<path class="bracket" d="M ${qx} 8 v -14 h ${qw} v 14"/>
<text x="${qx + qw / 2}" y="-17" text-anchor="middle">Kept private: visitors hear silence</text>
<rect class="head" x="0" y="12" width="3.5" height="166" rx="1.75"/>
</svg>`;
}

/** The example archive's walking tour, drawn as a little map. */
function walkMap() {
	const houses = [];
	for (let x = 178; x <= 360; x += 44) houses.push(`<rect class="block" x="${x}" y="318" width="34" height="40" rx="4"/>`, `<rect class="block" x="${x}" y="236" width="34" height="46" rx="4"/>`);
	for (let x = 178; x <= 360; x += 44) houses.push(`<rect class="block" x="${x}" y="170" width="34" height="46" rx="4"/>`);
	for (let y = 30; y <= 110; y += 42) houses.push(`<rect class="block" x="190" y="${y}" width="80" height="32" rx="4"/>`, `<rect class="block" x="290" y="${y}" width="80" height="32" rx="4"/>`);
	const stops = [
		[520, 150, 1],
		[310, 300, 2],
		[470, 393, 4],
		[700, 300, 5]
	];
	return `<svg class="map" viewBox="0 0 800 560" role="img" aria-labelledby="map-title">
<title id="map-title">A map of a walking tour with five stops, from the mill gate along Canal Row and the river path to Bethel Church. The third stop is shown only roughly, as a dashed circle.</title>
<path class="street" d="M -20 150 H 820 M -20 300 H 820 M 160 -20 V 580 M 400 -20 V 300 M 620 -20 V 580"/>
<path class="canal" d="M -20 450 C 150 420, 260 500, 420 462 S 690 400, 820 440"/>
${houses.join('')}
<rect class="mill" x="430" y="30" width="170" height="96" rx="8"/><rect class="mill" x="566" y="4" width="20" height="34" rx="3"/>
<text class="label" x="452" y="88">Harbor Street Mill</text>
<rect class="block" x="660" y="186" width="84" height="70" rx="6"/><path class="block" d="M 660 190 L 702 150 L 744 190 Z"/><rect class="block" x="694" y="120" width="16" height="36" rx="2"/>
<text class="label" x="652" y="282">Bethel Church</text>
<circle class="rough" cx="232" cy="420" r="58"/>
<path class="route" d="M 520 150 H 400 V 300 H 170 V 360 C 250 382, 380 410, 470 393 C 560 376, 620 360, 620 300 H 700"/>
${stops.map(([x, y, n]) => `<g class="stop"><circle cx="${x}" cy="${y}" r="18"/><text x="${x}" y="${y + 1}">${n}</text></g>`).join('')}
<g class="stop"><circle cx="232" cy="362" r="18"/><text x="232" y="363">3</text></g>
<text class="label" x="545" y="176">Mill gate</text>
<text class="label" x="208" y="296" style="font-size:15px">Canal Row</text>
<text class="label" x="298" y="536">A family home, shown roughly</text>
<text class="label" x="492" y="420">River path</text>
</svg>`;
}

function qr(url) {
	const { size, d } = qrPath(url);
	return `<svg viewBox="-2 -2 ${size + 4} ${size + 4}" role="img" aria-label="A QR code that opens the example walking tour" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${size + 4}" height="${size + 4}" fill="#fff"/><path d="${d}" fill="#15161b"/></svg>`;
}

/* ---------- Page frame ---------- */

const NAV = [
	['#what', 'What it does'],
	['#how', 'How it works'],
	['#features', 'Features'],
	['#promises', 'Promises'],
	['#get', 'Get it']
];

function layout({ title, description, tone, head = '', body, lead = false }) {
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
<meta name="theme-color" content="#2236d6" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="preload" href="/fonts/funnel-display-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/fonts/funnel-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/site.css" />
</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<div class="t-${tone}${lead ? ' lead' : ''}">
${PREVIEW ? '<div class="preview-note">A preview of the Storywell website. It is not public yet.</div>' : ''}
<header class="top"><div class="wrap">
<a class="brand" href="/">${MARK}<span>Storywell</span></a>
<nav class="nav" aria-label="On this page">${NAV.map(([href, label]) => `<a href="/${href}">${label}</a>`).join('')}</nav>
</div></header>
${head}
</div>
<main id="main">
${body}
</main>
<footer class="foot t-ink"><div class="wrap">
<div class="cols">
<div><p class="kicker">Storywell</p><p>Free, open-source software for community archives, under the <a href="${SOURCE_URL}/blob/main/LICENSE">AGPL-3.0</a> license. Neither this site nor Storywell tracks visitors.</p></div>
<div><p class="kicker">See it</p><ul><li><a href="${DEMO_URL}">The example archive</a></li><li><a href="${SOURCE_URL}">Source code and technical documents</a></li></ul></div>
</div>
<p class="thanks">Storywell builds on <a href="https://mukurtu.org/">Mukurtu</a> and <a href="https://omeka.org/">Omeka</a>, and its interview steps follow the <a href="https://oralhistory.org/principles-and-best-practices-revised-2018/">Oral History Association’s guidelines</a>. If your community needs Indigenous cultural protocols and Traditional Knowledge Labels, use Mukurtu, which was built with and for those communities.</p>
<span class="wordmark" aria-hidden="true">Storywell</span>
</div></footer>
</body>
</html>
`;
}

/* ---------- The page ---------- */

const label = (n, name) => `<p class="ch-label">${n ? `<b>${n}</b>` : ''}${name}</p>`;

const HOLDS = ['Letters', 'Photographs', 'Documents', 'Recorded interviews', 'Family stories', 'Maps', 'Walking tours'];
const GROUPS = ['Descendants’ groups', 'Churches', 'Neighborhood associations', 'Family reunions', 'Unions', 'Historical societies'];

// Plain titles for the ten principles. PRINCIPLES.md in the repository explains how the code keeps each one.
const PROMISES = [
	['Your community is in charge', 'The people closest to the history decide what is kept and shown. Whoever installs the software can’t see private material unless the community allows it.'],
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

// The path everything follows, from docs/how-it-works.md.
const PATH = [
	['Someone adds it', 'A volunteer uploads a file, or a donor sends it through a private link without needing an account.'],
	['It starts private', 'Only the people running the archive can see that it exists.'],
	['It’s described', 'A respectful title, the original wording kept for accuracy, a date, where it came from, and who holds the rights.'],
	['You choose who sees it', 'Who can find the description, and who can open the file itself. Files can also stay closed until a date you set.'],
	['Four questions', 'Do we have the right to show it? Does it expose a living person? Could it lead someone to a grave or a home? Does the description say only what the record shows?'],
	['A second person approves', 'Whoever added it can’t approve it themselves.'],
	['It’s shared', 'It appears in search, stories and tours for the people allowed to see it.'],
	['It comes down at once, if asked', 'One person can hide it everywhere immediately. Nothing is lost, and the group can then decide what to do.'],
	['It’s kept safe', 'Storywell re-checks stored files for damage, and anyone running the archive can download a full copy.']
];

// The guidance Storywell follows, as PRINCIPLES.md and docs/how-it-works.md cite it.
const PRACTICE = [
	['Oral History Association', 'https://oralhistory.org/principles-and-best-practices-revised-2018/', 'how interviews are done. The person interviewed knows how it will be used, agrees to it, and reviews it before it’s shared.'],
	['Archives for Black Lives in Philadelphia', 'https://www2.archivists.org/standards/archives-for-black-lives-in-philadelphia-a4blip-anti-racist-description-resources', 'how things are described, in respectful words, with the original wording kept and warnings before hard material.'],
	['CARE Principles for Indigenous Data Governance', 'https://www.gida-global.org/care', 'who decides: the people the records are about.'],
	['Community Archives Toolkit', 'https://community-archives.gitbook.io/toolkit', 'how material is given, with plain-language agreements the giver can withdraw from.'],
	['NDSA Levels of Digital Preservation', 'https://ndsa.org/publications/levels-of-digital-preservation/', 'how files are kept safe: several copies, one of them far away, checked for damage.']
];

// From the README's list of what Storywell does, in plain words.
const FEATURES = [
	[
		'For visitors',
		[
			'Browse the collection as a gallery wall, a list or a timeline.',
			'Search the words inside documents and interview transcripts, and jump to the exact page or moment.',
			'Search for a person and also find other spellings and names that sound alike.',
			'Listen to interviews with the transcript following along, and link to any moment.',
			'Read stories, explore places on a map, and follow walking tours, with the distance to the next stop shown on your phone.',
			'Read findings: statements the archive makes, each linked to its evidence and marked with how sure the archive is.',
			'See a family’s memories next to a historian’s description of the same document.',
			'Share what you know, ask for access, suggest a correction, or ask for something to be taken down.'
		]
	],
	[
		'For the people who run it',
		[
			'A checklist that walks a new archive through its first steps, and a how-to guide on every screen.',
			'Upload documents, photos, audio and video. Text in PDFs is read automatically, so it can be searched.',
			'Record interviews in the browser. The recording is saved as you go, so closing the tab by accident loses nothing.',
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
			'It runs on Cloudflare, so there is no server to install, update or repair.',
			'Sign-in uses passkeys, which your phone or computer unlocks with a fingerprint, face or PIN. There are no passwords.',
			'Every file gets a digital fingerprint when it’s uploaded, so any change or damage shows.',
			'Maps are drawn by Storywell itself, so no map company sees who looks at what.',
			'It uses library standards: Dublin Core for descriptions, BagIt for full copies, and OAI-PMH so library catalogs can list your public records.',
			'It’s open source under the AGPL-3.0 license, and depends on very few outside packages, so it’s easier to keep running for years.'
		]
	]
];

function home() {
	const hero = `<section class="hero"><div class="wrap">
<div class="copy">
<p class="kicker">Free and open source</p>
<h1>Build an online archive of your community’s <em>history.</em></h1>
<p class="lede">Storywell is free software for making a website that holds your community’s old letters, photographs, documents and recorded memories. Visitors can browse and search whatever you choose to share. Anything you want kept private stays private.</p>
<div class="btns"><a class="btn sun" href="${DEMO_URL}">See an example archive <span class="arrow" aria-hidden="true">→</span></a><a class="btn line" href="#get">How to get it</a></div>
</div>
${archiveSite()}
</div></section>`;

	const ring = `<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.2"><circle cx="16" cy="16" r="13.5"/><circle cx="16" cy="16" r="6.5"/></svg>`;
	const run = HOLDS.map((word) => `<span>${word}${ring}</span>`).join('');
	const marquee = `<div class="marquee t-sun" aria-hidden="true"><div class="track">${run}${run}</div></div>`;

	const who = `<section class="ch t-paper" aria-labelledby="ch-who"><div class="wrap two">
<div>${label('', 'Who it’s for')}<h2 id="ch-who">For any group that keeps <em>its own history.</em></h2>
<p class="say">Storywell was first built for a descendants’ group collecting family papers, research and interviews about a place where their ancestors suffered. They needed somewhere safe to keep it all, easy for families to find, with control over what the public could see. Any group in the same position can use it.</p></div>
<ul class="groups">${GROUPS.map((group) => `<li>${group}</li>`).join('')}</ul>
</div></section>`;

	const online = `<section class="ch t-pink" id="what" aria-labelledby="ch-online"><div class="wrap two">
<div>${label('1', 'What you can do')}<h2 id="ch-online">Put letters, photos and documents <em>online.</em></h2>
<p class="say">Scan or photograph what people bring you, upload it, and add a short description: what it is, who’s in it, and when it’s from. Visitors can browse the collection and search it, including the words inside the documents. Searching for a name also finds other spellings of it, like Hestor for Hester.</p></div>
<div class="record" aria-label="An example">
<div class="find"><span>Search: <b>Hester</b></span><span class="also">Also finds <i>Hestor</i> and <i>Hister</i></span></div>
<article class="rec-card">
<p class="kicker">Ledger</p>
<h3>Wage book, spinning room, 1893</h3>
<dl>
<div><dt>From</dt><dd>Harbor Street Mill</dd></div>
<div><dt>Date</dt><dd>1893</dd></div>
<div><dt>Who can see it</dt><dd><i class="dot open"></i>Anyone</dd></div>
</dl>
</article>
</div>
</div></section>`;

	const record = `<section class="ch t-vermilion" aria-labelledby="ch-record"><div class="wrap rec">
<div class="head">${label('2', 'What you can do')}<h2 id="ch-record">Record people telling <em>their own stories.</em></h2></div>
<figure class="line-card"><div class="who"><span>Lena Sayles</span><span>0:36</span></div><span class="redact" aria-hidden="true"></span><span class="redact short" aria-hidden="true"></span><figcaption>Lena asked to keep this part private. Visitors hear silence here.</figcaption></figure>
<div class="wave-row">${waveform()}</div>
<div class="foot-row"><p class="say">Interview an elder using a laptop or phone, with nothing to install. Add a written transcript, and visitors can read along as they listen and search what was said. Before anyone else hears it, the person you interviewed gets a private link to listen back. They can mark any part to keep private, decide who may listen, or take the whole interview back.</p>
<a class="go" href="${DEMO_URL}/i/HS-0011">Listen to an example interview →</a></div>
</div></section>`;

	const write = `<section class="ch t-sun" aria-labelledby="ch-write"><div class="wrap tel">
<div>${label('3', 'What you can do')}<h2 id="ch-write">Write the history, with the real <em>documents in it.</em></h2>
<p class="say">Write pages that walk visitors through a piece of history, such as a strike, a family or a street, with the actual letters, photos and interview clips placed in the text. Click a quote from an interview and it plays from the moment it was said.</p>
<a class="go" href="${DEMO_URL}/c/harbor-street-mill/stories/the-second-kitchen">Read an example story →</a></div>
<ol class="stack" aria-label="Part of an example story">
<li><span class="kind">Story</span><div><h3>The second kitchen</h3><p style="margin-top:0.4rem">How a church committee, and one front room, fed forty families through the strike of 1912.</p></div></li>
<li><span class="kind">Interview clip</span><div><blockquote>“That it was Ruth Odom’s idea.”</blockquote><cite><span class="play" aria-hidden="true">▶</span>Lena Sayles, at 0:27</cite></div></li>
<li><span class="kind">Document</span><p>Bethel Church relief committee minutes<span class="meta">From the archive</span></p></li>
<li><span class="kind">Place</span><p>Number nine, Canal Row<span class="meta">Shown on the map</span></p></li>
</ol>
</div></section>`;

	const map = `<section class="ch t-pine" aria-labelledby="ch-map"><div class="wrap wlk">
<div>${label('4', 'What you can do')}<h2 id="ch-map">Put your history <em>on the map.</em></h2>
<p class="say">Mark the places that matter, like a house, a church or a mill, and link them into a walking tour. Put a QR code on a sign, and people standing there can read and listen on their phones. Sensitive places, such as graves or family homes, can be left off the map or shown only roughly.</p>
<ul class="legend"><li><i class="exact"></i>Shown exactly</li><li><i class="rough"></i>Shown roughly</li><li><i class="hidden"></i>Left off the map</li></ul></div>
<div class="art">${walkMap()}
<aside class="marker"><p class="kicker">Scan me</p>${qr(`${DEMO_URL}/m/millgate`)}<p>This opens the example walking tour, the way a sign on the street would.</p></aside></div>
</div></section>`;

	const privacy = `<section class="ch t-cobalt" id="private" aria-labelledby="ch-private"><div class="wrap two">
<div>${label('5', 'What you can do')}<h2 id="ch-private">Decide what’s public and <em>what stays private.</em></h2>
<p class="say">For each thing in the archive, you choose who can see it: anyone, only certain families, or only you and the others who run the archive. New uploads start out private, so nothing is shared by accident. If someone who gave you material, or was interviewed, asks for it to come down, it comes down everywhere at once.</p></div>
${rings()}
</div></section>`;

	const how = `<section class="band t-sun" id="how" aria-labelledby="how-title"><div class="wrap">
<div class="band-head">${label('', 'How it works')}<h2 id="how-title">Everything you add goes through <em>the same steps.</em></h2><p class="say">Storywell guides the people running the archive through each step, with a checklist for a new archive and a how-to guide linked from every screen. Each step is written to a history that can’t be quietly changed.</p></div>
<ol class="path">${PATH.map(([title, line]) => `<li><h3>${esc(title)}</h3><p>${esc(line)}</p></li>`).join('')}</ol>
<div class="practice">
<div><h3>Built on published guidance</h3><p class="say">Storywell follows guidance written by archivists, oral historians and the communities they serve.</p></div>
<ul>${PRACTICE.map(([name, href, line]) => `<li><a href="${href}">${esc(name)}</a>: ${esc(line)}</li>`).join('')}</ul>
</div>
</div></section>`;

	const features = `<section class="band t-ink" id="features" aria-labelledby="features-title"><div class="wrap">
<div class="band-head">${label('', 'Features')}<h2 id="features-title">What’s in it, <em>and how it’s built.</em></h2></div>
<div class="features">${FEATURES.map(([heading, items]) => `<div><h3>${esc(heading)}</h3><ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></div>`).join('')}</div>
<p class="not-yet"><b>Not built yet:</b> reading the text in scanned images, transcribing recordings automatically, street maps under the drawn ones, and importing a catalog from a spreadsheet.</p>
</div></section>`;

	const promises = `<section class="band t-paper" id="promises" aria-labelledby="promises-title"><div class="wrap">
<div class="band-head">${label('', 'What we promise')}<h2 id="promises-title">Ten promises built into <em>the software.</em></h2><p class="say">These are part of how Storywell works, so they hold no matter who is running it.</p></div>
<ol class="tiles">${PROMISES.map(([title, line], index) => `<li><span class="n" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><div><h3>${esc(title)}</h3><p>${esc(line)}</p></div></li>`).join('')}</ol>
</div></section>`;

	const get = `<section class="band t-cobalt" id="get" aria-labelledby="get-title"><div class="wrap run">
<div class="big-free" aria-hidden="true">Free<small>to use, copy and change</small></div>
<div>${label('', 'How to get it')}<h2 id="get-title">Free, and your community <em>runs its own copy.</em></h2>
<p class="say">Storywell is open source, so anyone can use it, see how it works, and change it. Each community sets up its own copy on Cloudflare, a web hosting company, in an account the community controls. You can download everything at any time. Cloudflare charges about $5 a month for the hosting.</p>
<ol class="steps">
<li>Make a Cloudflare account, and sign up for its $5-a-month Workers Paid plan.</li>
<li>Press Deploy to Cloudflare, give your archive a name, and make up a setup password.</li>
<li>Open your new archive, enter that password, and follow the checklist it gives you.</li>
</ol>
<div class="btns"><a class="btn sun" href="${esc(DEPLOY_URL)}">Deploy to Cloudflare <span class="arrow" aria-hidden="true">→</span></a><a class="btn line" href="${DEMO_URL}">See an example archive</a></div></div>
</div></section>`;

	return layout({
		title: 'Storywell · Build an online archive of your community’s history',
		description:
			'Storywell is free, open-source software for making a website that holds your community’s old letters, photographs, documents and recorded memories, with you deciding what is public and what stays private.',
		tone: 'cobalt',
		lead: true,
		head: hero,
		body: marquee + who + online + record + write + map + privacy + how + features + promises + get
	});
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'fonts'), { recursive: true });

const pages = {
	'index.html': home(),
	'404.html': layout({
		title: 'Not found · Storywell',
		description: 'This page does not exist.',
		tone: 'sun',
		head: `<section class="hero"><div class="wrap"><div class="copy"><p class="kicker">Page not found</p><h1>We couldn’t find that page.</h1><div class="btns"><a class="btn" href="/">Go to the Storywell home page <span class="arrow" aria-hidden="true">→</span></a></div></div></div></section>`,
		body: ''
	})
};
for (const [name, content] of Object.entries(pages)) writeFileSync(join(OUT, name), content);

copyFileSync(join(ROOT, 'website', 'site.css'), join(OUT, 'site.css'));
copyFileSync(join(ROOT, 'static', 'favicon.svg'), join(OUT, 'favicon.svg'));
for (const name of ['funnel-display-latin-wght-normal.woff2', 'funnel-sans-latin-wght-normal.woff2', 'funnel-sans-latin-wght-italic.woff2']) {
	copyFileSync(join(ROOT, 'website', 'fonts', name), join(OUT, 'fonts', name));
}
copyFileSync(join(ROOT, 'static', 'fonts', 'newsreader-latin-opsz-italic.woff2'), join(OUT, 'fonts', 'newsreader-latin-opsz-italic.woff2'));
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
