#!/usr/bin/env node
// Builds the Storywell website: one page. Output goes to website/dist.
//
//   node website/build.mjs         before the source code is public: no source,
//                                  license or Deploy links, and kept out of search engines
//   node website/build.mjs --open  with those links, and open to search engines
//
// One line runs down the whole page, as in the chart "City and Rural Population,
// 1890" that W. E. B. Du Bois and Atlanta University students drew for Paris. It
// coils into a well at the top, and turns into whatever each part is about.
// The lettering is drawn by website/lettering/draw.py.

import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp'; // used only here, to make smaller copies of the pictures
import { SOURCE_URL } from '../src/lib/shared/product.ts';

const DEMO_URL = 'https://demo.storywell.app';
const EXHIBIT_URL = `${DEMO_URL}/c/atlanta-at-paris-1900/exhibits/made-by-themselves`;
const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${SOURCE_URL}`;
const EMAIL = 'hello@storywell.app';

const HERE = dirname(fileURLToPath(import.meta.url));
const SAMPLES = join(HERE, '..', 'samples', 'atlanta-1900');
const OUT = join(HERE, 'dist');
const OPEN = process.argv.includes('--open');
const RECORDS = new Map(JSON.parse(readFileSync(join(SAMPLES, 'records.json'), 'utf8')).map((record) => [record.slug, record]));

const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/* ---------- Pictures ---------- */

const copies = new Map();
/** The address of a copy of a sample picture, `width` pixels wide, cut to `crop` (left, top, width, height) first. */
function picture(name, width, crop) {
	const file = `${name}${crop ? '-part' : ''}-${width}.webp`;
	copies.set(file, { name, width, crop });
	return `/pictures/${file}`;
}

/* ---------- The line ---------- */

const RED = '#d61f3a';
const YELLOW = '#f6b800';
const BLUE = '#23409a';
const GREEN = '#17614b';
const PINK = '#f0b5ad';
const INK = '#15120f';
const PAPER = '#fffdf8';

const WIDE = 760; // every drawing is this wide
const AT = 730; // and the line crosses from part to part here
const EDGE = 45;
const BAND = 41;

/**
 * The line through some points, with its corners cut off like the corners of the lettering.
 * `colors` starts a new color at a point: { 0: RED, 2: BLUE }.
 */
function band(points, colors, cut = 34) {
	// Past the drawing the line runs on, up and down, to the edges of its part of the page.
	points = points.map(([x, y], i) => (x !== AT ? [x, y] : i === 0 && y === 0 ? [x, -2600] : i === points.length - 1 ? [x, y + 2600] : [x, y]));
	const parts = [[]];
	const whole = [];
	const paint = [colors[0]];
	points.forEach(([x, y], i) => {
		const add = (p) => {
			parts.at(-1).push(p);
			whole.push(p);
		};
		if (i === 0 || i === points.length - 1) return add([x, y]);
		const toward = ([a, b]) => {
			const length = Math.hypot(a - x, b - y);
			return [x + ((a - x) / length) * cut, y + ((b - y) / length) * cut];
		};
		add(toward(points[i - 1]));
		const after = toward(points[i + 1]);
		add(after);
		if (colors[i]) {
			// The color changes a little way along the straight, where the join is square.
			const [nx, ny] = points[i + 1];
			const left = Math.hypot(nx - after[0], ny - after[1]);
			const on = Math.min(26, left / 3) / left;
			const join = [after[0] + (nx - after[0]) * on, after[1] + (ny - after[1]) * on];
			parts.at(-1).push(join);
			parts.push([join]);
			paint.push(colors[i]);
		}
	});
	const d = (list) => `M${list.map((p) => p.map((n) => +n.toFixed(1)).join(' ')).join('L')}`;
	// A thin ink edge all round, and a thin ink join where the color changes, as on the chart.
	const joins = parts.slice(1).map(([[x, y], [nx, ny]]) => {
		const length = Math.hypot(nx - x, ny - y);
		const [ox, oy] = [((ny - y) / length) * (EDGE / 2), (-(nx - x) / length) * (EDGE / 2)];
		return `<path d="${d([[x + ox, y + oy], [x - ox, y - oy]])}" stroke="${INK}" stroke-width="3"/>`;
	});
	return `<g fill="none" stroke-linejoin="miter"><path d="${d(whole)}" stroke="${INK}" stroke-width="${EDGE}"/>${parts.map((list, i) => `<path d="${d(list)}" stroke="${paint[i]}" stroke-width="${BAND}"/>`).join('')}${joins.join('')}</g>`;
}

const drawing = (height, inside, { label = '', cls = '' } = {}) =>
	`<svg class="${cls}" viewBox="0 0 ${WIDE} ${height}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}>${inside}</svg>`;

/** A picture with an ink edge. Its height follows from the shape it is cut to. */
const framed = (href, x, y, w, h) => `<image href="${href}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${INK}" stroke-width="3"/>`;

/* ---------- The well ---------- */

const KEPT = ['Photographs', 'Letters', 'Interviews', 'Church programs', 'Maps', 'Cassette tapes', 'Yearbooks', 'Recipes', 'Land deeds', 'Family Bibles', 'Newspapers', 'Home movies', 'Postcards', 'Sermons', 'Report cards', 'Songs', 'Funeral programs', 'Diaries', 'Scrapbooks', 'Blueprints'];

function well() {
	const [cx, cy, start, pitch, turns] = [352, 392, 130, 62, 4];
	const points = [];
	for (let angle = 0; angle <= turns * 360; angle += 6) {
		const r = start + (pitch * angle) / 360;
		const a = (angle * Math.PI) / 180;
		points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
	}
	let d = `M${points[0].map((n) => n.toFixed(1)).join(' ')}`;
	for (let i = 0; i < points.length - 1; i++) {
		const [a, b, c, e] = [points[Math.max(i - 1, 0)], points[i], points[i + 1], points[Math.min(i + 2, points.length - 1)]];
		d += `C${[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, ...c].map((n) => n.toFixed(1)).join(' ')}`;
	}
	// The end of the coil is at AT, heading straight down the page.
	d += `V1000`;
	const words = `${KEPT.join(' · ')} · `;
	const face = 0.335;
	return drawing(
		800,
		`<defs><path id="coil" d="${d}"/><clipPath id="eye"><circle cx="${cx}" cy="${cy}" r="98"/></clipPath></defs>
<g fill="none"><path d="${d}" stroke="${INK}" stroke-width="${EDGE + 2}"/><path d="${d}" stroke="${RED}" stroke-width="${BAND + 2}"/></g>
<image href="${picture('askew-daughter', 720, [280, 150, 720, 620])}" x="${cx - 365 * face - 6}" y="${cy - 275 * face}" width="${720 * face}" height="${620 * face}" clip-path="url(#eye)"/>
<circle cx="${cx}" cy="${cy}" r="98" fill="none" stroke="${INK}" stroke-width="4"/>
<text class="on-line" dy="9" fill="#fff"><textPath href="#coil" startOffset="14" id="words">${esc(words + words + words)}</textPath></text>`,
		{ cls: 'well' }
	);
}

/* ---------- Bringing things in ---------- */

function hanging() {
	const pins = (x, y, w) => [x + 14, x + w - 24].map((at) => `<rect x="${at}" y="${y - 32}" width="10" height="40" fill="${INK}"/>`).join('');
	const photo = (name, x, y, w, h, crop) => framed(picture(name, 560, crop), x, y, w, h) + pins(x, y, w);
	const rows = [['1994.12.3', 'Class of 1931'], ['1994.12.4', 'Sunday school'], ['1994.12.5', 'Church roof'], ['1994.12.6', 'Choir, Easter']];
	const [sx, sy, sw, rh] = [452, 520, 224, 40];
	const sheet = `<rect x="${sx}" y="${sy}" width="${sw}" height="${rh * 5}" fill="#fff" stroke="${INK}" stroke-width="3"/><rect x="${sx}" y="${sy}" width="${sw}" height="${rh}" fill="${YELLOW}" stroke="${INK}" stroke-width="3"/>
${[1, 2, 3, 4].map((i) => `<path d="M${sx} ${sy + rh * i}H${sx + sw}" stroke="${INK}" stroke-width="1.5"/>`).join('')}<path d="M${sx + 92} ${sy}V${sy + rh * 5}" stroke="${INK}" stroke-width="1.5"/>
<g class="cells">${[['Number', 'Title'], ...rows].map(([a, b], i) => `<text x="${sx + 9}" y="${sy + rh * i + 27}">${a}</text><text x="${sx + 101}" y="${sy + rh * i + 27}">${b}</text>`).join('')}</g>${pins(sx, sy, sw)}`;
	const disc = `<circle cx="150" cy="622" r="100" fill="${INK}"/>${[86, 76, 66, 56].map((r) => `<circle cx="150" cy="622" r="${r}" fill="none" stroke="#4a443d" stroke-width="1.5"/>`).join('')}<circle cx="150" cy="622" r="42" fill="${RED}"/><circle cx="150" cy="622" r="5" fill="${PAPER}"/><rect x="145" y="488" width="10" height="42" fill="${INK}"/>`;
	return drawing(
		780,
		`${band([[AT, 0], [AT, 62], [26, 62], [26, 488], [AT, 488], [AT, 780]], { 0: BLUE, 2: YELLOW, 3: GREEN, 4: RED })}
${photo('first-congregational-church', 72, 94, 296, 232)}${photo('du-bois-article-1900-p577', 398, 94, 140, 196)}${photo('bazoline-usher', 566, 94, 118, 166)}
${disc}${photo('reverend-proctor', 280, 520, 146, 196)}${sheet}`
	);
}

/* ---------- Sound ---------- */

// How loud the 1909 recording is, in 58 equal parts, measured with ffmpeg from the file the page plays.
const LOUD = [20, 30, 36, 94, 67, 62, 39, 54, 31, 33, 75, 76, 65, 38, 48, 71, 40, 42, 70, 93, 82, 34, 57, 45, 36, 34, 76, 75, 62, 37, 47, 74, 38, 40, 88, 91, 84, 38, 40, 34, 36, 41, 100, 54, 45, 35, 51, 30, 34, 57, 83, 60, 42, 29, 35, 27, 23, 7];

function sound() {
	const [y, from, step] = [290, 122, 10.1];
	const bars = LOUD.map((n, i) => {
		const h = Math.max(BAND, (n / 100) * 330);
		return `<rect x="${(from + i * step).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="7" height="${h.toFixed(1)}"/>`;
	}).join('');
	return `${drawing(
		540,
		`${band([[AT, 0], [AT, 66], [50, 66], [50, y]], { 0: YELLOW, 2: RED })}
${band([[AT, y - 21], [AT, 540]], { 0: YELLOW })}
<g class="wave" id="wave">${bars}</g>
<circle cx="50" cy="${y}" r="48" fill="${YELLOW}" stroke="${INK}" stroke-width="3"/>
<g fill="${INK}"><path class="is-play" d="M36 ${y - 24}L74 ${y}L36 ${y + 24}Z"/><path class="is-pause" d="M34 ${y - 21}h11v42h-11zM55 ${y - 21}h11v42h-11z"/></g>
<path d="M${AT - EDGE / 2} ${y - 21}h${EDGE}" stroke="${INK}" stroke-width="3"/>
<text class="names light" x="112" y="${y + 214}">Fisk Jubilee Singers, 1909</text>`
	)}
<button class="play" id="play" type="button" hidden aria-label="Play the recording"></button>
<img class="shot" src="/assets/interview.webp" width="1040" height="1180" alt="An interview in Storywell: a player, and the words of the interview below it with the times they were said. One part is marked as kept private." loading="lazy" decoding="async" />`;
}

/* ---------- Who can see it ---------- */

function rings() {
	const cx = AT - 352;
	const disc = (cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="3"/>`;
	const arc = (id, cy, r) => `<path id="${id}" d="M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none"/>`;
	return drawing(
		760,
		`<defs>${arc('ring-1', 372, 300)}${arc('ring-2', 468, 200)}</defs>
${band([[AT, 0], [AT, 760]], { 0: BLUE })}
${disc(372, 352, RED)}${disc(468, 244, YELLOW)}${disc(552, 146, BLUE)}
<g class="ring" text-anchor="middle"><text fill="#fff" class="big"><textPath href="#ring-1" startOffset="50%">Anyone</textPath></text>
<text fill="${INK}"><textPath href="#ring-2" startOffset="50%">People you choose</textPath></text>
<text fill="#fff" x="${cx}" y="474">Only the</text><text fill="#fff" x="${cx}" y="507">people who</text><text fill="#fff" x="${cx}" y="540">run it</text></g>
${framed(picture('morris-brown-baseball', 420), cx - 78, 98, 156, 112)}${framed(picture('howard-family-carriage', 420), cx - 72, 296, 144, 96)}${framed(picture('four-women-atlanta-university', 420), cx - 54, 560, 108, 80)}`,
		{ label: 'Three rings, one inside the other. The outer ring is anyone. The middle ring is people you choose. The center is only the people who run the archive.' }
	);
}

/* ---------- A walk ---------- */

function walk() {
	const label = (x, y, words, anchor) => `<text x="${x}" y="${y}" text-anchor="${anchor}">${words}</text>`;
	return drawing(
		800,
		`${band([[AT, 0], [AT, 96], [400, 96], [400, 262], [150, 262], [150, 594], [AT, 594], [AT, 800]], { 0: YELLOW, 2: RED, 4: BLUE, 6: GREEN })}
${[[530, 96], [270, 262], [150, 428], [430, 594]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="40" fill="${PAPER}" stroke="${INK}" stroke-width="4"/><text class="stop" x="${x}" y="${y + 13}" text-anchor="middle">${i + 1}</text>`).join('')}
<g class="names">${label(530, 172, 'The mill gate', 'middle')}${label(270, 206, 'Canal Row', 'middle')}${label(208, 440, 'The second kitchen', 'start')}${label(430, 670, 'Bethel Church', 'middle')}</g>
<circle cx="150" cy="740" r="38" fill="none" stroke="${INK}" stroke-width="4" stroke-dasharray="9 8"/><text class="stop" x="150" y="753" text-anchor="middle">5</text><g class="names"><text x="206" y="751">Kept off the map</text></g>`,
		{ label: 'A walk with five stops: the mill gate, Canal Row, the second kitchen, Bethel Church, and a fifth stop that is kept off the map.' }
	);
}

/** The line's own beginning, as on the chart: a bar, two turns, and away. */
const beginning = () => drawing(520, band([[AT, 0], [AT, 120], [430, 300], [560, 430], [0, 430]], { 0: YELLOW, 2: BLUE, 3: GREEN }, 1));

/* ---------- Words ---------- */

const FOR = [
	['Families and descendants', 'first-congregational-church', [250, 330, 900, 800], 'Storywell began with a descendants’ group gathering papers and interviews about a place where their ancestors suffered. The group decides what the public sees.'],
	['Museums', 'mcdougald-drug-store', null, 'Bring in the catalog you already have, with your own numbers. Make exhibits from it, and show them on the website you already have.'],
	['Oral history projects', 'nine-women-atlanta-university', null, 'Record the interview, get the person’s consent, and share it with the words beside it.'],
	['Artists and photographers', 'askew-self-portrait', null, 'Keep your original files unchanged, with sizes, editions and rights. Show one body of work, and keep the rest private.']
];
const PROMISES = [
	['Private until you say so', 'Everything you add stays hidden until you choose to share it.'],
	['People set their own terms', 'Someone who gives you letters or an interview can set limits, and can take it back later.'],
	['Originals are never changed', 'Storywell keeps each file as it came, and checks regularly that it hasn’t been damaged.'],
	['You can leave', 'Download everything at any time: your files as they were, and your catalog as a spreadsheet.'],
	['Nobody is watched', 'Storywell keeps no record of who looked at what. There are no ads.'],
	['No to AI training', 'Storywell tells the programs that collect text for AI companies to stay out. You can change that.']
];
const STEPS = [
	'<b>Open an account at Cloudflare</b>, the company that will host your archive. Choose its $5-a-month plan and turn on file storage, which it calls R2.',
	`<b>Press ${OPEN ? 'Deploy to Cloudflare' : 'the button that copies Storywell into your account'}.</b> Give your archive a name and make up a setup key, a password you use once.`,
	'<b>Choose a web address</b>, such as archive.yourmuseum.org. Whoever looks after your website can help.',
	'<b>Open that address</b>, enter the setup key, and follow the checklist.'
];

const part = (id, cls, title, words, figure) => `<section class="part ${cls}" id="${id}" aria-labelledby="h-${id}"><div class="in"><div class="words"><h2 id="h-${id}">${title}</h2>${words}</div>${figure ? `<div class="figure">${figure}</div>` : ''}</div></section>`;
const go = (...links) => `<p class="go">${links.map(([href, text, cls = '']) => `<a class="button ${cls}" href="${esc(href)}">${text}</a>`).join('')}</p>`;

function home() {
	return [
		`<section class="part hero"><div class="in"><div class="words"><h1>Build an online archive of your history.</h1>
<p>Storywell is free software for museums, community groups, families and artists. It keeps your photographs, papers and recordings together, and you decide what the public can see. Hosting costs about $5 a month.</p>
${go([DEMO_URL, 'See a sample archive'], ['#get', 'How to get it', 'plain'])}
<p class="small">The girl in the middle is from an album made in 1900. The lettering is from charts of the same year. <a href="#look">See where they come from</a>.</p></div><div class="figure">${well()}</div></div></section>`,

		`<section class="part tan for" id="for" aria-labelledby="h-for"><i class="rule" aria-hidden="true"></i><div class="in"><h2 id="h-for">Who it is for</h2>
<ul>${FOR.map(([name, image, crop, line]) => `<li><img src="${picture(image, 520, crop ?? undefined)}" alt="" loading="lazy" decoding="async" width="260" height="195" /><h3>${name}</h3><p>${line}</p></li>`).join('')}</ul></div></section>`,

		part('bring', 'paper', 'Bring in what you have', `<p>Photographs, scans, letters, films and recordings can all go in. If you keep a list in a spreadsheet, bring in the whole list at once, with its pictures. Tapes have to be turned into sound files first.</p>
<p>Storywell reads printed English in your scans, so people can search for the words. It can’t read handwriting.</p>
<p class="small">On the line: members of the First Congregational Church in Atlanta, and their minister, Henry Hugh Proctor. Bazoline Estelle Usher, a student at Atlanta University. An article by W. E. B. Du Bois. All from 1899 or 1900.</p>`, hanging()),

		part('record', 'blue', 'Record people telling their own stories', `<p>Interview someone on a laptop or a phone, or add recordings you already have. People can follow the words as they listen.</p>
<p>The person you interviewed hears it first. They can keep any part private, as in the picture here, or take the whole interview back.</p>
${go([`${DEMO_URL}/i/HS-0011`, 'Hear the sample interview'])}
<p class="small">The line here is a song. Press play to hear four Fisk Jubilee Singers in 1909, singing “Swing Low, Sweet Chariot.” Its shape is how loud they sang.</p>
<audio id="song" src="/pictures/fisk-swing-low-1909.mp3" preload="none" controls></audio>`, sound()),

		part('see', 'pink', 'You choose who sees each thing', `<p>Everything starts private. For each item, you choose who can find it and who can open it.</p>
<p>A second person looks things over before the public sees them. If you work alone, you can turn that off. Taking something down needs only one person, and happens at once.</p>`, `${rings()}
<img class="shot" src="/assets/choose.webp" width="1280" height="1230" alt="The screen where you choose. Who can find these records: anyone, chosen circles, or stewards only. Who can open the files: the same choices, or not online." loading="lazy" decoding="async" />`),

		`<section class="part green wide" id="exhibit" aria-labelledby="h-exhibit"><i class="rule" aria-hidden="true"></i><div class="in"><div class="words"><h2 id="h-exhibit">Make an exhibit. Show it on your own website.</h2>
<p>Put photographs, recordings, words and maps into rooms, in the order you want. Then paste two lines of code into a page of the website you already have. The exhibit takes on that page’s fonts and colors.</p>
${go([EXHIBIT_URL, 'Walk through this exhibit'])}</div>
<figure><img src="/assets/museum-page.webp" width="2400" height="1500" alt="A museum’s web page with an exhibit in the middle of it, in the museum’s own type and colors." loading="lazy" decoding="async" /><figcaption>The museum is made up. The exhibit is real, and comes from the sample archive.</figcaption></figure></div></section>`,

		part('places', 'paper', 'Take people to the places', `<p>Put the places that matter on a map, and join them into a walk. At each stop people can read, look at a picture or hear a recording. Print a QR code for a sign, and a phone opens the right stop.</p>
<p>Graves and homes can stay off the map, and the story can still be told.</p>
${go([`${DEMO_URL}/m/millgate`, 'Take the sample walk'])}`, walk()),

		`<section class="part ink promises" id="promises" aria-labelledby="h-promises"><i class="rule" aria-hidden="true"></i><div class="in"><h2 id="h-promises">What it promises</h2>
<ul>${PROMISES.map(([name, line]) => `<li><h3>${name}</h3><p>${line}</p></li>`).join('')}</ul></div></section>`,

		part('get', 'red', 'How to get it', `${OPEN ? '' : `<p class="notice">Storywell isn’t open to the public yet. To hear when it is, write to <a href="mailto:${EMAIL}">${EMAIL}</a>.</p>`}
<p>Storywell is free. You pay Cloudflare about $5 a month for hosting, which covers 10 GB of files. Each 100 GB more adds about $2. The account is in your name, so the archive is yours.</p>
<p>Set aside half a day the first time, or ask someone you trust to do it in your accounts and hand it over.</p>
<ol>${STEPS.map((step) => `<li><span>${step}</span></li>`).join('')}</ol>
${OPEN ? go([DEPLOY_URL, 'Deploy to Cloudflare'], [`${SOURCE_URL}/blob/main/docs/for-organizations.md`, 'Read the full guide', 'plain']) : ''}
${OPEN ? `<p>Stuck, or not sure it fits? Write to <a href="mailto:${EMAIL}">${EMAIL}</a>.</p>` : ''}`, beginning()),

		`<section class="part tan look" id="look" aria-labelledby="h-look"><div class="in"><div class="words"><h2 id="h-look">Where this look comes from</h2>
<p>In 1900, W. E. B. Du Bois and students at Atlanta University drew a set of charts by hand and sent them to the Paris Exposition. The colors, the lettering and the line on this page come from those charts.</p>
<p>The photographs went to Paris too. The girl at the top is the daughter of Thomas E. Askew, who had a photography studio in Atlanta. The album doesn’t give her name.</p>
${go([`${DEMO_URL}/c/atlanta-at-paris-1900`, 'See them in the sample archive'])}</div>
<figure><img src="${picture('chart-city-and-rural-population', 1000)}" width="1432" height="1800" alt="${esc(RECORDS.get('chart-city-and-rural-population').alt || 'A hand-drawn chart: a line in four colors that ends in a red spiral.')}" loading="lazy" decoding="async" /><figcaption>City and Rural Population, 1890. <a href="${RECORDS.get('chart-city-and-rural-population').source_url}">Library of Congress</a></figcaption></figure></div></section>`
	].join('\n');
}

const NAV = [['#for', 'Who it is for'], ['#bring', 'What it does'], ['#get', 'How to get it']];
/** The mark: the coil by itself. */
function coil(cx, cy, start, pitch, degrees) {
	let d = '';
	for (let a = 0; a <= degrees; a += 10) {
		const r = start + (a / 360) * pitch;
		const t = (a * Math.PI) / 180;
		d += `${a ? 'L' : 'M'}${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`;
	}
	return d;
}
const MARK = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path d="${coil(15, 16, 3.2, 4.3, 900)}" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>`;
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${YELLOW}" d="M0 0h32v32H0z"/><path d="${coil(14.6, 16, 2.6, 4.9, 720)}V32" fill="none" stroke="${RED}" stroke-width="3.1"/></svg>`;

function layout({ title, description, body, script = false }) {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${OPEN ? '' : '<meta name="robots" content="noindex" />\n'}<meta name="theme-color" content="${YELLOW}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:type" content="website" />
<meta property="og:url" content="https://storywell.app/" />
<meta property="og:image" content="https://storywell.app/assets/share.png" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="preload" href="/fonts/storywell-letter-block.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/fonts/special-gothic-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/site.css" />
${script ? '<script src="/line.js" defer></script>\n' : ''}</head>
<body>
<a class="skip" href="#main">Skip to the content</a>
<header class="top"><a class="brand" href="/">${MARK}<span>Storywell</span></a>
<nav aria-label="On this page">${NAV.map(([href, text]) => `<a href="/${href}">${text}</a>`).join('')}</nav></header>
<main id="main">
${body}
</main>
<footer class="foot"><div class="in">
<p><b>Storywell</b><a href="mailto:${EMAIL}">${EMAIL}</a>${OPEN ? `<a href="${SOURCE_URL}">Source code</a><a href="${SOURCE_URL}/blob/main/LICENSE">Free under the AGPL</a>` : ''}</p>
<p>The charts and photographs are held by the <a href="https://www.loc.gov/collections/african-american-photographs-1900-paris-exposition/">Library of Congress</a>. The magazine pages are from the <a href="${RECORDS.get('du-bois-article-1900').source_url}">Internet Archive</a>, and the song is from the <a href="${RECORDS.get('fisk-swing-low-1909')?.source_url ?? 'https://www.loc.gov/jukebox/'}">Library of Congress</a>. No person or organization shown here is connected with Storywell.</p>
<p>Storywell is made in Atlanta. It learned from two other free programs, <a href="https://omeka.org/">Omeka</a>, for online exhibits, and <a href="https://mukurtu.org/">Mukurtu</a>. If yours is an Indigenous community with its own rules about who may see and share knowledge, use Mukurtu, which was built with and for such communities. This website doesn’t track you.</p>
</div></footer>
</body>
</html>
`;
}

const pages = {
	'index.html': layout({
		title: 'Storywell: build an online archive of your history',
		description: 'Free software for museums, community groups, families and artists. Keep photographs, papers and recordings together, decide who can see them, and show exhibits on your own website.',
		body: home(),
		script: true
	}),
	'404.html': layout({
		title: 'Not found: Storywell',
		description: 'This page does not exist.',
		body: `<section class="part hero lost"><div class="in"><div class="words"><h1>There is nothing at this address.</h1>${go(['/', 'Go to the first page'])}</div></div></section>`
	})
};

rmSync(OUT, { recursive: true, force: true });
for (const dir of ['fonts', 'pictures', 'assets']) mkdirSync(join(OUT, dir), { recursive: true });
for (const [name, content] of Object.entries(pages)) writeFileSync(join(OUT, name), content);
writeFileSync(join(OUT, 'favicon.svg'), ICON);
for (const file of ['site.css', 'line.js']) copyFileSync(join(HERE, file), join(OUT, file));
copyFileSync(join(SAMPLES, 'audio', 'fisk-swing-low-1909.mp3'), join(OUT, 'pictures', 'fisk-swing-low-1909.mp3'));
for (const dir of ['fonts', 'assets']) for (const name of readdirSync(join(HERE, dir))) copyFileSync(join(HERE, dir, name), join(OUT, dir, name));
await Promise.all(
	[...copies].map(([file, { name, width, crop }]) => {
		const image = sharp(join(SAMPLES, 'web', `${name}.jpg`));
		if (crop) image.extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] });
		return image.resize({ width }).webp({ quality: 80, effort: 5 }).toFile(join(OUT, 'pictures', file));
	})
);

writeFileSync(
	join(OUT, '_headers'),
	`/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; media-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()
${OPEN ? '' : '  X-Robots-Tag: noindex, nofollow\n'}
/fonts/*
  Cache-Control: public, max-age=86400
`
);
writeFileSync(join(OUT, 'robots.txt'), OPEN ? 'User-agent: *\nAllow: /\n' : 'User-agent: *\nDisallow: /\n');
console.log(`Built ${Object.keys(pages).length} pages into website/dist${OPEN ? ', open to everyone' : ', before the source code is public'}.`);
