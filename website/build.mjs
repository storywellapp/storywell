#!/usr/bin/env node
// Builds the Storywell website: one page. Output goes to website/dist.
//
//   node website/build.mjs         a private copy: kept out of search engines
//   node website/build.mjs --open  the public one
//
// The page is built around one thing: a box of family history. It opens at the
// top, and what was in it lands in the archive. The objects are drawn in Blender
// by the scripts in website/objects/source.

import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp'; // used only here, to read the size of each picture
import { SOURCE_URL } from '../src/lib/shared/product.ts';

const DEMO_URL = 'https://demo.storywell.app';
const EXHIBIT_URL = `${DEMO_URL}/c/atlanta-at-paris-1900/exhibits/made-by-themselves`;
const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${SOURCE_URL}`;
const GUIDE_URL = `${SOURCE_URL}/blob/main/docs/for-organizations.md`;
const EMAIL = 'hello@storywell.app';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'dist');
const OPEN = process.argv.includes('--open');
const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const sizes = new Map();
for (const file of readdirSync(join(HERE, 'objects'))) {
	if (!file.endsWith('.webp')) continue;
	const { width, height } = await sharp(join(HERE, 'objects', file)).metadata();
	sizes.set(file.slice(0, -5), [width, height]);
}
/** One picture, with its size, so nothing moves while it loads. */
function img(name, alt = '', extra = 'loading="lazy"') {
	const [width, height] = sizes.get(name);
	return `<img src="/objects/${name}.webp" width="${width}" height="${height}" alt="${esc(alt)}" decoding="async" ${extra} />`;
}
const shape = (name) => (sizes.get(name)[0] / sizes.get(name)[1]).toFixed(3);

/* ---------- The box, and what is in it ---------- */

// name of the place it lands in, picture, whether it lands flat,
// then where it floats: across %, down %, width %, turn. The second is for phones.
const FLYERS = [
	['parade', 'print-j19', 1, '71 20 16 0', '27 62 34 -3'],
	['walk', 'slide', 1, '57.5 81 8.5 -8', ''],
	['flags', 'print-j46', 1, '90.5 19.5 11.5 4', '78 58.5 21 6'],
	['homecoming', 'program', 1, '58.5 17 10.5 -5', ''],
	['band', 'print-j1', 1, '93.5 45 14.5 7', ''],
	['choir', 'record', 0, '79 43 13.5 0', '93 70 26 0'],
	['letter', 'letter', 1, '96.5 68 13.5 -10', ''],
	['fan', 'fan', 0, '69.5 50 9.5 -6', '53 63 17 -4'],
	['key', 'key', 0, '60 56 4.2 -10', '9 74 9 -14'],
	['lena', 'cassette', 0, '82 63 13.5 4', '72 74 30 4']
];

// What is in the archive window. The photographs are real, and so are their captions.
const TILES = [
	['parade', 'photo-j19', 'Bud Billiken Parade', 'August 1973'],
	['lena', 'cassette', 'Interview with Lena Sayles', '1 minute', 'object'],
	['flags', 'photo-j46', 'Carrying the flags', 'August 1973'],
	['band', 'photo-j1', 'Band at Lake Meadows', 'August 1973'],
	['fan', 'fan', 'Church fan', 'Bethel Church', 'object tall'],
	['homecoming', 'prog', 'Homecoming program', 'August 11, 1974'],
	['letter', 'env', 'Letter from Detroit', 'Airmail'],
	['walk', 'photo-j9', 'Parade, slide 14', 'August 1973'],
	['choir', 'record', 'Bethel Choir', '45, side 1', 'object'],
	['key', 'key', 'Key to No. 9', 'Canal Row', 'object tall'],
	['', 'photo-j17', 'Balloon seller, 47th Street', 'August 1973'],
	['', 'photo-j31', 'Signing the church book', '1973'],
	['', 'photo-j12', 'Painting the wall at 33rd and Giles', '1973'],
	['', 'photo-c18', 'Waiting for the bus, Atlanta', '1974'],
	['', 'photo-j48', 'Talent show in the lot', '1973']
];

const tile = ([slot, name, title, line, kind = '']) => {
	const ratio = kind.includes('tall') ? 0.7 : kind ? 1.25 : Number(shape(name));
	return `<figure class="tile ${kind}" style="--r:${ratio}"><div class="shot"${slot ? ` data-slot="${slot}"` : ''}>${img(name, '', slot ? '' : 'loading="lazy"')}</div><figcaption><b>${title}</b><span>${line}</span></figcaption></figure>`;
};

const COIL = (() => {
	let d = '';
	for (let a = 0; a <= 900; a += 15) {
		const r = 3 + (a / 360) * 4.3;
		const t = (a * Math.PI) / 180;
		d += `${a ? 'L' : 'M'}${(16 + r * Math.cos(t)).toFixed(2)} ${(16 + r * Math.sin(t)).toFixed(2)}`;
	}
	return d;
})();
const MARK = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><path d="${COIL}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#ff5426"/><path transform="translate(4 4)" d="${COIL}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const key = (href, text, cls = '') => `<a class="keycap ${cls}" href="${esc(href)}">${text}</a>`;

/* ---------- Search ---------- */

const m = (word) => `<mark data-word="${word}">${word}</mark>`;
const HITS = [
	[{ Sayles: 0 }, 'an interview', 'clip', 'Interview with Lena Sayles', 'Starts at 0:15',
		`<div class="wave" aria-hidden="true">${[30, 52, 74, 44, 88, 62, 36, 70, 96, 58, 40, 78, 54, 84, 48, 66, 34, 72, 90, 50, 38, 60, 28].map((h) => `<i style="height:${h}%"></i>`).join('')}</div><p>“My grandfather was the Reverend Thomas ${m('Sayles')}. He lived at number nine, Canal Row.”</p>`],
	[{ Sayles: 1, Hester: 1 }, 'a map', 'plan', 'Sketch plan of Canal Row', 'About 1905, page 1',
		`<ol>${[['1', 'Hester'], ['3', 'Odom'], ['5', 'Cochran'], ['7', 'vacant'], ['9', 'Sayles']].map(([n, who]) => `<li><b>${n}</b>${m(who)}</li>`).join('')}</ol><p>Rent 90 cents a week, taken from wages.</p>`],
	[{ Sayles: 2, 'Bethel Church': 0 }, 'church minutes', 'minutes', 'Relief committee minutes', 'October 1912, page 1',
		`<h4>${m('Bethel Church')} relief committee</h4><p>Present: Ruth Odom, chair; Rev. T. ${m('Sayles')}; Mrs. Pruitt absent.</p><p>Forty-one families received flour and meal this week.</p><p>Moved that a second kitchen open on Canal Row. Carried.</p>`],
	[{ Hester: 0 }, 'a letter', 'note', `Letter from Martha ${m('Hester')} to her sister`, 'April 2, 1903',
		`<p>Dear Nell,</p><p>We are on Canal Row now and I am back at the frames.</p><p class="sign">Your loving sister,<br>Martha</p>`],
	[{ Hester: 2 }, 'a wage book', 'wages', 'Wage book, spinning room', '1893, page 1',
		`<table><thead><tr><th>Name</th><th>Weeks</th><th>Paid</th></tr></thead><tbody><tr><td>${m('Hester')}, Martha</td><td>52</td><td>$161.20</td></tr><tr><td>Cochran, Elias</td><td>48</td><td>$148.80</td></tr><tr><td>Odom, Ruth</td><td>51</td><td>$158.10</td></tr></tbody></table>`],
	[{ 'Bethel Church': 1 }, 'a handbill', 'bill', 'Handbill calling for a walkout', 'September 1912',
		`<p>To all hands at Harbor Street</p><h4>Walk out Monday morning</h4><p>Meet at ${m('Bethel Church')} at seven.</p>`],
	[{ 'Bethel Church': 2 }, 'the superintendent’s report', 'typed', 'Report on the flood of March 1903', 'Page 2',
		`<p>The company has advanced no relief to the families.</p><p>The Ladies Aid of ${m('Bethel Church')} has fed sixty persons daily.</p><p>I recommend the lower room not be rebuilt.</p>`]
];

/* ---------- The interview ---------- */

const CUES = JSON.parse(readFileSync(join(HERE, '..', 'scripts', 'fixtures', 'sample-interview.json'), 'utf8')).cues;
const lines = CUES.map((cue) => cue.restricted
	? `<li class="line kept" data-from="${cue.start_ms}" data-to="${cue.end_ms}"><span class="tape">Lena kept this part private</span></li>`
	: `<li class="line" data-from="${cue.start_ms}" data-to="${cue.end_ms}"><b>${cue.speaker}</b><span>${cue.body.split(' ').map((word) => `<i>${esc(word)}</i>`).join(' ')}</span></li>`).join('');

/* ---------- Who sees what ---------- */

const CHOICES = [
	['anyone', 'Anyone', 'Anyone can find the letter and read it.'],
	['family', 'Only the family', 'The family can read it. Everyone else can see that it exists, and ask.'],
	['us', 'Only us', 'Only the people who run the archive can read it. Others can see that it exists, and ask.'],
	['hidden', 'Nobody else at all', 'Nobody outside can tell that you have it.']
];
const LETTER = '<div class="sheet"><p>Dear Nell,</p><p>We are on Canal Row now and I am back at the frames.</p></div>';
const viewer = (who, name) => `<li class="viewer ${who}"><h3>${name}</h3><div class="post">${LETTER}<div class="cover"><span>Miss Nell Hester<br>Atlanta, Georgia</span></div><p class="none">Nothing here</p></div><p class="can"><span class="reads">Reads it</span><span class="asks">Can ask to read it</span><span class="blank">Doesn’t know it’s there</span></p></li>`;

/* ---------- One exhibit on three websites ---------- */

const exhibit = `<div class="show"><h3>Parade Day, 1973</h3><p>Every August the whole South Side of Chicago came out for the Bud Billiken Parade.</p><div class="room"><figure>${img('photo-j19')}<figcaption>On the float</figcaption></figure><figure>${img('photo-j46')}<figcaption>Carrying the flags</figcaption></figure><figure>${img('photo-j9')}<figcaption>Along King Drive</figcaption></figure></div></div>`;
const SITES = [
	['museum', 'A museum', 'City History Museum', ['Visit', 'Exhibits', 'Join']],
	['church', 'A church', 'Bethel Church', ['Sundays', 'Our history', 'Give']],
	['artist', 'A photographer', 'n. okafor', ['work', 'prints', 'about']]
];

/* ---------- Boxes on a shelf ---------- */

const SHELF = [
	['mama', 'Families and descendants', 'Put the photos, letters and Bible records in one place. Decide together what outsiders can see.'],
	['museum', 'Museums', 'Bring in the catalog you already keep in a spreadsheet, with your own numbers. Build exhibits from it.'],
	['talks', 'Oral history projects', 'Record on a laptop or a phone. The person you talked to hears it first and says what can be shared.'],
	['artist', 'Artists and photographers', 'Keep your original files untouched, with sizes, editions and rights. Show one body of work at a time.']
];

const PROMISES = [
	['It’s in your name', 'Your archive runs in your own account. Storywell the project can’t open it, change it or shut it off.'],
	['Take it all with you', 'Download everything whenever you like: your files as they came, and your catalog as a spreadsheet.'],
	['Private to start', 'Nothing you add is public until you say so.'],
	['Originals stay original', 'Every file is kept exactly as it came, and checked regularly for damage.'],
	['Nobody is tracked', 'There are no ads, and no record of who looked at what.'],
	['Open source', 'The code is public. Anyone can read it, fix it or improve it.']
];

const STEPS = [
	['Open two accounts', 'Cloudflare hosts your archive. Choose its $5-a-month plan and turn on file storage, which it calls R2. GitHub is free and keeps your copy of the program.'],
	['Press the button', 'It copies Storywell into your accounts. Name your archive and make up a setup key, a password you use once.'],
	['Pick a web address', 'Something like archive.yourmuseum.org. Whoever looks after your website can help.'],
	['Follow the checklist', 'Open your new address, enter the setup key, and Storywell walks you through the rest.']
];

const ASKED = [
	['Do I need to know how to code?', 'No. You will sign up for two accounts and copy a few things from one page to another. Set aside half a day the first time, or ask someone you trust to set it up in your accounts and hand it over.'],
	['What does it really cost?', 'Storywell is free. You pay Cloudflare about $5 a month, which covers 10 GB of files. Each 100 GB more adds about $2 a month.'],
	['Can it read our papers?', 'It can read typed and printed English in your scans, so people can search the words. It can’t read handwriting. You can type those pages out yourself.'],
	['We have cassettes and home movies.', 'They need to be turned into digital files first. A local library or a transfer shop can often do that. After that, add them like anything else.'],
	['What if we already have a catalog?', 'Bring it in as a spreadsheet, pictures included. Your own numbers stay as they are.'],
	['Who makes it?', 'It began with a descendants’ group gathering papers and interviews about a place where their ancestors suffered. It is made in Atlanta, and the code is open for anyone to read.'],
	['Can AI companies use what we post?', 'Storywell tells the programs that collect text for AI training to stay out. Well-behaved ones listen. You can change that setting.']
];

function home() {
	return `
<div class="stage"><div class="pin"><div class="first">
	<div class="hello"><h1>Turn boxes of history into an online archive.</h1>
		<p>Storywell is free software for families, museums, churches and community groups. Bring in photos, papers and recordings, and decide who gets to see them.</p>
		<p class="go">${key('#start', 'Start your archive', 'dark')}${key(DEMO_URL, 'See a sample', 'light')}</p></div>
	<div class="box" aria-hidden="true">${['lid', 'back'].map((n) => img(`box-${n}`, '', `class="box-${n}" fetchpriority="high"`)).join('')}</div>
	<div class="flyers" aria-hidden="true">${FLYERS.map(([slot, name, flat, at, small]) => `<div class="flyer${small ? '' : ' wide'}" data-fly="${slot}" data-shape="${shape(name)}"${flat ? ' data-flat="1"' : ''} data-at="${at}" data-small="${small || 'x'}" style="${[[at, ''], [small || at, '2']].map(([place, n]) => place.split(' ').map((v, i) => `--${'xywt'[i]}${n}:${v}${i === 3 ? 'deg' : ''}`).join(';')).join(';')}">${img(name, '', '')}</div>`).join('')}</div>
	<div class="box fronts" aria-hidden="true">${img('box-front', '', 'class="box-front"')}</div></div>
	<div class="landed"><h2>Now it’s all in one place.</h2><p>Photos, tapes, letters, films, songs. Each one gets its own page, with the date, the people and where it came from.</p></div>
	<div class="window" role="img" aria-label="An archive made with Storywell: a wall of photographs, a letter, a church program, a record and an interview, each with its title and date.">
		<div class="bar"><span class="name">${MARK}Your archive</span><span class="seek">Search names, places, words</span><span class="more">Collections</span></div>
		<div class="wall">${TILES.map(tile).join('')}</div></div>
</div></div>

<section class="find" id="find" aria-labelledby="h-find"><div class="in">
	<h2 id="h-find">Type a name and see everywhere it turns up.</h2>
	<div class="askbar"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="17" cy="17" r="11.5"/><path d="M26 26l10 10"/></svg><span id="ask">Sayles</span><i aria-hidden="true"></i></div>
	<div class="try"><span>Try a name</span>${['Sayles', 'Hester', 'Bethel Church'].map((name, i) => `<button type="button" data-name="${name}" aria-pressed="${i === 0}">${name}</button>`).join('')}</div>
	<p class="sr" id="found" role="status"></p>
	<div class="hits">${HITS.map(([names, what, kind, title, where, body]) => `<article class="hit ${kind}" data-for="${esc(JSON.stringify(names))}" data-what="${what}"${'Sayles' in names ? '' : ' hidden'}><div class="paper">${body}</div><h3>${title}</h3><p>${where}</p></article>`).join('')}</div>
	<div class="notes"><p data-come><b>It opens at the right spot.</b> Search takes you to the page of the document or the second of the recording.</p><p data-come><b>The spelling can be off.</b> Look for Hestor and you’ll still find Martha Hester.</p><p data-come><b>It can read your scans.</b> Press a button and printed English becomes searchable. Handwriting you type out yourself.</p></div>
</div></section>

<section class="listen" id="listen" aria-labelledby="h-listen"><div class="in">
	<div class="deck">${img('recorder', 'A cassette recorder with a tape in it labeled Lena Sayles.', 'class="up"')}${img('recorder-play', '', 'class="down" aria-hidden="true"')}<div class="reels" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map((i) => img(`reel-${i}`, '', `class="reel" loading="lazy"`)).join('')}</div>
		<div class="keys"><i></i><button type="button" data-press="back" aria-label="Back 10 seconds"></button><button type="button" data-press="play" aria-pressed="false" aria-label="Play the interview"></button><button type="button" data-press="ahead" aria-label="Ahead 10 seconds"></button><button type="button" data-press="stop" aria-label="Stop"></button></div></div>
	<div class="talk"><h2 id="h-listen">Press play and follow every word.</h2>
		<p class="go"><button type="button" class="keycap orange" data-press="play"><span class="playword">Press play</span></button><span class="clock" aria-hidden="true">0:00</span></p>
		<audio id="lena" src="/sound/lena-sayles.m4a" preload="metadata" controls></audio>
		<div class="tape-bar" aria-hidden="true"><b></b><s style="left:${(36139 / 61544) * 100}%;width:${((43562 - 36139) / 61544) * 100}%"></s></div>
		<ol class="lines" tabindex="0" aria-label="The words of the interview">${lines}</ol></div>
	<div class="notes"><p data-come><b>Record right in the browser.</b> Use a laptop or a phone. There is nothing to install.</p><p data-come><b>They hear it first.</b> The person you interviewed listens before anyone else, and can keep any part private. Visitors hear silence there.</p><p data-come><b>They can change their mind.</b> An interview can be taken back later, and it comes down.</p></div>
	<p class="fine">Lena Sayles and Alder Falls are made up for the sample archive, and the voices are computer-made.</p>
</div></section>

<section class="who" id="who" aria-labelledby="h-who"><div class="in">
	<div class="head"><h2 id="h-who">You choose who gets to see it.</h2><p>Martha’s letter is about more than the flood. Her family lent it, and they have a say in who reads it. Try each setting.</p></div>
	<div class="choose" data-choose="#viewers">${CHOICES.map(([value, label, says], i) => `<button type="button" class="keycap" data-value="${value}" data-says="${esc(says)}" aria-pressed="${i === 1}">${label}</button>`).join('')}</div>
	<div id="viewers" data-state="family"><p role="status">${CHOICES[1][2]}</p><ul>${viewer('you', 'You')}${viewer('kin', 'The Hester family')}${viewer('all', 'Everyone else')}</ul></div>
	<p class="after">Everything starts private. A second person looks things over before the public sees them, and one person can take anything down at once. If you work alone, you can turn the second look off.</p>
</div></section>

<section class="yours" id="yours" aria-labelledby="h-yours"><div class="in">
	<div class="head"><h2 id="h-yours">Show it on the website you already have.</h2><p>Make an exhibit from your photographs, recordings and maps. Paste two lines of code into any page. It picks up that page’s fonts and colors, so it looks like it was always there.</p>
	<div class="choose" data-choose="#site">${SITES.map(([value, label], i) => `<button type="button" class="keycap" data-value="${value}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div></div>
	<div id="site" data-state="museum"><div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>
		${SITES.map(([value, , name, links]) => `<div class="masthead for-${value}"><b>${name}</b><span>${links.map((link) => `<span>${link}</span>`).join('')}</span></div>`).join('')}
		${exhibit}</div>
	<div class="code"><pre tabindex="0" aria-label="The two lines of code"><code>&lt;script src="https://archive.yourmuseum.org/embed/v1.js" async&gt;&lt;/script&gt;
&lt;storywell-embed src="https://archive.yourmuseum.org/c/parade/exhibits/parade-day"&gt;…&lt;/storywell-embed&gt;</code></pre><p><a href="${EXHIBIT_URL}">Walk through a full exhibit</a></p></div>
</div></section>

<section class="place" id="place" aria-labelledby="h-place">
	<svg class="map" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path class="river" d="M-40 610C200 520 330 700 560 640S880 420 1090 470s240 160 420 90"/><g class="streets"><path d="M-20 180L1460 60M-20 400L1460 250M120 -20L300 920M430 -20L560 920M720 -20L800 920M1010 -20L1060 920M1290 -20L1330 920M-20 820L1460 720"/></g><path class="route" d="M740 118L1019 96L1302 73L1313 330"/>${[[740, 118, 5], [1019, 96, 4], [1302, 73, 3], [1307, 186, 2]].map(([x, y, n]) => `<g class="stop"><circle cx="${x}" cy="${y}" r="25"/><text x="${x}" y="${y + 9.5}">${n}</text></g>`).join('')}</svg>
	<div class="in"><div class="words"><h2 id="h-place">Put a story at the place where it happened.</h2><p>Mark the spots that matter and join them into a walk. Print a sign for each stop. People point a phone at the code and hear the story while they stand there.</p><p>Graves and homes can stay off the map.</p><p class="go">${key(`${DEMO_URL}/m/millgate`, 'Take the sample walk', 'dark')}</p></div>
	<div class="scene"><div class="phone" data-come><img src="/objects/phone-walk.webp" width="780" height="1688" alt="The Canal Row walk on a phone, with a start button and a map of its stops." loading="lazy" decoding="async" /></div><div class="post-sign">${img('sign', 'A sign on a post: The mill gate, stop 1 on the Canal Row walk. Scan it, hear what happened here.')}</div></div></div>
</section>

<section class="shelf" id="for" aria-labelledby="h-for"><div class="in"><h2 id="h-for">Made for whoever has the boxes.</h2></div>
	<ul>${SHELF.map(([name, title, line]) => `<li><div class="on">${img(`shelf-${name}`)}</div><h3>${title}</h3><p>${line}</p></li>`).join('')}</ul></section>

<section class="mine" id="mine" aria-labelledby="h-mine"><div class="in"><div class="side"><h2 id="h-mine">The archive belongs to you.</h2>${img('key')}</div>
	<ul>${PROMISES.map(([name, line]) => `<li data-come><h3 class="tape">${name}</h3><p>${line}</p></li>`).join('')}</ul></div></section>

<section class="start" id="start" aria-labelledby="h-start"><div class="in">
	<div class="price"><h2 id="h-start">Free software. About $5 a month to keep it online.</h2><p>The $5 goes to Cloudflare, the company that hosts it. It covers 10 GB, enough for thousands of photographs. Each 100 GB more adds about $2.</p>
	${OPEN ? `<p class="go">${key(DEPLOY_URL, 'Put Storywell in my account', 'orange')}${key(GUIDE_URL, 'Read the guide first', 'light')}</p>` : `<p class="go">${key(`mailto:${EMAIL}`, 'Ask for early access', 'orange')}</p>`}
	<p class="fine">Not sure it fits, or stuck partway? Write to <a href="mailto:${EMAIL}">${EMAIL}</a>.</p></div>
	<ol class="steps">${STEPS.map(([name, line]) => `<li><h3>${name}</h3><p>${line}</p></li>`).join('')}</ol>
	<div class="asked"><h3>Good questions</h3>${ASKED.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}
	<details><summary>Is it right for Indigenous communities?</summary><p>Look at <a href="https://mukurtu.org">Mukurtu</a> first. It was built with Warumungu community members in Australia around their own rules for sharing knowledge.</p></details></div>
</div></section>

<section class="last" aria-labelledby="h-last"><div class="in"><h2 id="h-last">What’s in your box?</h2><p class="go">${key('#start', 'Start your archive', 'dark')}${key(DEMO_URL, 'See a sample', 'light')}</p></div>${img('box-closed', 'A closed box marked Don’t throw out.')}</section>`;
}

const NAV = [['#find', 'What it does'], ['#for', 'Who it’s for'], ['#start', 'Price and setup'], [DEMO_URL, 'Sample archive']];

function layout({ title, description, body, script = false }) {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<meta name="description" content="${esc(description)}" />
${OPEN ? '' : '<meta name="robots" content="noindex, nofollow" />\n'}<meta property="og:type" content="website" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:image" content="https://storywell.app/assets/share.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="theme-color" content="#8db8ff" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="preload" href="/fonts/parkinsans-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/site.css" />
${script ? '<script src="/early.js"></script>\n<script src="/site.js" type="module"></script>\n' : ''}</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
<header class="top"><a class="logo" href="/">${MARK}Storywell</a><nav aria-label="Main">${NAV.map(([href, name]) => `<a href="${href.startsWith('#') ? `/${href}` : href}">${name}</a>`).join('')}</nav>${key('/#start', 'Start your archive', 'dark small')}</header>
<main id="main">
${body}
</main>
<footer><div class="in"><p class="big">${MARK}Storywell</p>
<ul><li><a href="${DEMO_URL}">Sample archive</a></li>${OPEN ? `<li><a href="${SOURCE_URL}">Source code</a></li><li><a href="${GUIDE_URL}">Setup guide</a></li>` : ''}<li><a href="mailto:${EMAIL}">${EMAIL}</a></li></ul>
<div class="credits"><p>Storywell is made in Atlanta. It is open source under the AGPL license, and learned a great deal from <a href="https://omeka.org">Omeka</a> and <a href="https://mukurtu.org">Mukurtu</a>.</p>
<p>The color photographs were taken in Chicago in 1973 by John H. White for the Documerica project, and in Atlanta in 1974 by the same project. They come from the <a href="https://catalog.archives.gov/id/542493">U.S. National Archives</a> and are free of copyright. The people in them have no connection with Storywell. Alder Falls, Bethel Church and the people named in the sample documents are made up.</p></div></div></footer>
</body>
</html>`;
}

const pages = {
	index: { title: 'Storywell: turn boxes of history into an online archive', description: 'Free, open-source software for families, museums, churches and community groups. Bring in photos, papers and recordings, and decide who gets to see them.', body: home(), script: true },
	404: { title: 'Page not found · Storywell', description: 'That page is not here.', body: `<section class="last lost"><div class="in"><h1>That one isn’t in the box.</h1><p class="go">${key('/', 'Back to the start', 'dark')}</p></div>${img('box-closed')}</section>` }
};

rmSync(OUT, { recursive: true, force: true });
for (const folder of ['fonts', 'assets', 'sound', 'objects']) mkdirSync(join(OUT, folder), { recursive: true });
for (const [name, page] of Object.entries(pages)) writeFileSync(join(OUT, `${name}.html`), layout(page));
for (const file of ['site.css', 'site.js', 'early.js']) copyFileSync(join(HERE, file), join(OUT, file));
cpSync(join(HERE, 'fonts'), join(OUT, 'fonts'), { recursive: true });
for (const file of ['newsreader-latin-opsz-normal.woff2', 'instrument-sans-latin-wght-normal.woff2', 'ibm-plex-mono-latin-400-normal.woff2', 'LICENSE-Newsreader.txt', 'LICENSE-InstrumentSans.txt', 'LICENSE-IBMPlexMono.txt']) copyFileSync(join(HERE, '..', 'static', 'fonts', file), join(OUT, 'fonts', file));
for (const file of sizes.keys()) copyFileSync(join(HERE, 'objects', `${file}.webp`), join(OUT, 'objects', `${file}.webp`));
if (existsSync(join(HERE, 'assets', 'share.png'))) copyFileSync(join(HERE, 'assets', 'share.png'), join(OUT, 'assets', 'share.png'));
copyFileSync(join(HERE, '..', 'scripts', 'fixtures', 'sample-interview-public.m4a'), join(OUT, 'sound', 'lena-sayles.m4a'));
writeFileSync(join(OUT, 'favicon.svg'), ICON);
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
/objects/*
  Cache-Control: public, max-age=86400
`
);
writeFileSync(join(OUT, 'robots.txt'), OPEN ? 'User-agent: *\nAllow: /\n' : 'User-agent: *\nDisallow: /\n');
console.log(`Built ${Object.keys(pages).length} pages into website/dist${OPEN ? ', open to everyone' : ', kept out of search engines'}.`);
