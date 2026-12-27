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
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp'; // used only here, to read the size of each picture
import { LOOKS, PALETTES, TITLE_FONTS } from '../src/lib/shared/looks.ts';
import { SOURCE_URL } from '../src/lib/shared/product.ts';
import { GUIDES, guidePage, guidesIndex } from './guides.mjs';

const DEMO_URL = 'https://demo.storywell.app';
const EXHIBIT_URL = `${DEMO_URL}/c/atlanta-at-paris-1900/exhibits/made-by-themselves`;
const NOW_URL = `${DEMO_URL}/c/harbor-street-mill/gatherings/door-to-door-on-mill-hill`;
const TOUR_URL = `${DEMO_URL}/c/sweet-auburn/tours/sweet-auburn-walk`;
const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${SOURCE_URL}`;
const GUIDE_URL = '/guides/for-organizations';
const MAKER_URL = 'https://wilderidea.com';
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

// name of the place it lands in, picture,
// then where it floats: across %, down %, width %, turn. The second is for phones.
const FLYERS = [
	['parade', 'print-j19', '71 20 16 0', '27 62 34 -3'],
	['walk', 'slide', '57.5 81 8.5 -8', ''],
	['flags', 'print-j46', '90.5 19.5 11.5 4', '78 58.5 21 6'],
	['homecoming', 'program', '58.5 17 10.5 -5', ''],
	['band', 'print-j1', '93.5 45 14.5 7', ''],
	['choir', 'record', '79 43 13.5 0', '93 70 26 0'],
	['letter', 'letter', '96.5 68 13.5 -10', ''],
	['fan', 'fan', '69.5 50 9.5 -6', '53 63 17 -4'],
	['key', 'key', '60 56 4.2 -10', '9 74 9 -14'],
	['lena', 'cassette', '82 63 13.5 4', '72 74 30 4']
];

// What is in the archive window. Each thing lands there as it is and stays so.
// The photographs are real, and so are their captions.
const TILES = [
	['parade', 'print-j19', 'Bud Billiken Parade', 'August 1973'],
	['lena', 'cassette', 'Interview with Lena Sayles', '1 minute'],
	['flags', 'print-j46', 'Carrying the flags', 'August 1973'],
	['band', 'print-j1', 'Band at Lake Meadows', 'August 1973'],
	['fan', 'fan', 'Church fan', 'Bethel Church'],
	['homecoming', 'program', 'Homecoming program', 'August 11, 1974'],
	['letter', 'letter', 'Letter from Detroit', 'Airmail'],
	['walk', 'slide', 'Parade, slide 14', 'August 1973'],
	['choir', 'record', 'Bethel Choir', '45, side 1'],
	['key', 'key', 'Key to No. 9', 'Canal Row'],
	['', 'print-j17', 'Balloon seller, 47th Street', 'August 1973'],
	['', 'print-j31', 'Signing the church book', '1973'],
	['', 'print-j12', 'Painting the wall at 33rd and Giles', '1973'],
	['', 'print-c18', 'Waiting for the bus, Atlanta', '1974'],
	['', 'print-j48', 'Talent show in the lot', '1973']
];

const tile = ([slot, name, title, line]) => {
	const ratio = Math.min(1.34, Math.max(0.72, Number(shape(name)))).toFixed(3);
	return `<figure class="tile" style="--r:${ratio}"><div class="shot"${slot ? ` data-slot="${slot}"` : ''}>${img(name, '', slot ? '' : 'loading="lazy"')}</div><figcaption><b>${title}</b><span>${line}</span></figcaption></figure>`;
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

const CUES = JSON.parse(readFileSync(join(HERE, '..', 'scripts', 'fixtures', 'sample-interview.json'), 'utf8')).cues;
const LASTS = CUES.at(-1).end_ms + 800;
const clockAt = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

const m = (word) => `<mark data-word="${word}">${word}</mark>`;
const HITS = [
	[{ Sayles: 0 }, 'an interview', 'clip', 'Interview with Lena Sayles', `Starts at ${clockAt(CUES.find((cue) => cue.body.startsWith('My grandfather')).start_ms)}`,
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

const lines = CUES.map((cue) => cue.restricted
	? `<li class="line kept" data-from="${cue.start_ms}" data-to="${cue.end_ms}"><span class="tape">Lena kept this part private</span></li>`
	: `<li class="line" data-from="${cue.start_ms}" data-to="${cue.end_ms}"><b>${cue.speaker}</b><span>${cue.body.split(' ').map((word) => `<i>${esc(word)}</i>`).join(' ')}</span></li>`).join('');

/* ---------- Who sees what ---------- */

// The names on the buttons are the names under the pictures.
const TEAM = 'The archive’s team';
const FAMILY = 'The Hester family';
const PUBLIC = 'The public';
const CHOICES = [
	['public', PUBLIC, 'Anyone who visits the archive can find this letter and read it.'],
	['family', 'Only the Hester family', 'The Hester family can read it when they sign in. The public can see that the archive has it, and ask to read it.'],
	['team', 'Only the archive’s team', 'Only the people who run this archive can read it. Everyone else can see that the archive has it, and ask to read it.'],
	['hidden', 'Keep it hidden', 'Only the people who run this archive can read it. No one else can tell that it exists.']
];
const LETTER = '<div class="sheet"><p>Dear Nell,</p><p>We are on Canal Row now and I am back at the frames.</p></div>';
const viewer = (who, name, line) => `<li class="viewer ${who}"><h3>${name}</h3><p class="is">${line}</p><div class="post">${LETTER}<div class="cover"><span>Miss Nell Hester<br>Atlanta, Georgia</span></div><p class="none">Nothing here</p></div><p class="can"><span class="reads">Can read it</span><span class="asks">Can ask to read it</span><span class="blank">Can’t tell it exists</span></p></li>`;

/* ---------- Six looks ---------- */

// The front page of the sample archive in each look, photographed as it is. The names and the lines are the ones an owner reads in the Desk.
const looks = Object.entries(LOOKS).map(([value, { name, line }]) => ({ value, name, line }));
const count = (n) => ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);

/* ---------- Bringing in what is already there ---------- */

// Each one shows a list or a folder as people really have it, and the record that Storywell makes from it.
// The column names in the sheets are matched by the program's own rules, which tests/catalog.unit.test.ts checks.
const sheetOf = (cls, rows) => `<div class="have ${cls}" tabindex="0" role="region" aria-label="The list"><table>${rows.map((row, i) => `<tr>${row.map((cell) => (i ? `<td>${esc(cell)}</td>` : `<th>${esc(cell)}</th>`)).join('')}</tr>`).join('')}</table></div>`;
const HAVES = [
	['program', 'A museum program', 'The list as PastPerfect saves it',
		sheetOf('grid', [['OBJECTID', 'TITLE', 'EARLYDATE', 'CREATOR', 'IMAGEFILE'], ['1994.12.3', 'Painting the wall at 33rd and Giles', '1973', 'John H. White', '004\\1994123.JPG'], ['1994.12.4', 'Balloon seller, 47th Street', '1973', 'John H. White', '004\\1994124.JPG'], ['1994.12.5', 'Signing the church book', '1973', 'John H. White', '004\\1994125.JPG'], ['1994.12.6', 'Talent show in the lot', '1973', 'John H. White', '004\\1994126.JPG']]),
		['photo-j12', 'Painting the wall at 33rd and Giles', '1994.12.3', '1973', 'John H. White'],
		[['Save the list from your program', 'Choose your program, and Storywell shows you which menus to use. There are steps for PastPerfect, CatalogIt, Artwork Archive, Omeka, ArchivesSpace and eight more.'], ['Check where each column goes', 'Most columns already have a suggestion, such as TITLE for the title. You see your own first records as they will look, and change what is wrong.'], ['Add the folder of pictures', 'Each picture goes to its own record, by the file name in your list or by your object number.']]],
	['sheet', 'A spreadsheet', 'A sheet that somebody made in Excel',
		sheetOf('grid home', [['Number', 'What is it?', 'Title', 'When', 'Who took it', 'File'], ['31', 'slide', 'Talent show in the lot', 'summer 1973', 'John H. White', 'talent 31.jpg'], ['32', 'slide', 'Balloon seller', 'Aug 1973 ?', 'John H. White', 'balloons.jpg'], ['33', 'slide', 'Kids dancing', '1973', 'John H. White', 'dancing 33.jpg'], ['34', 'slide', 'Church, signing the book', '', 'John H. White', 'church 34.jpg'], ['35', 'slide', 'Mural, 33rd St', '1973', 'John H. White', 'mural.jpg']]),
		['photo-j48', 'Talent show in the lot', '31', 'summer 1973', 'John H. White'],
		[['Choose the file', 'An Excel or CSV file works as it is. From Google Sheets, download it as Excel first. You can also copy a table from a Word document and paste it in.'], ['Check where each column goes', 'Your own headings are fine. Dates stay the way you wrote them, even “summer 1973”. Columns with donors, prices or shelf numbers are kept where only your team sees them.'], ['Add the folder of pictures', 'They are matched by file name. You see the matches first, and place the leftover pictures yourself.']]],
	['folder', 'A folder of pictures', 'Scans, and no list at all',
		`<div class="have files"><ul>${[['balloon seller 47th st_front.jpg', 'j17'], ['balloon seller 47th st_back.jpg', 'back'], ['lake meadows band.jpg', 'j1'], ['IMG_2231.jpg', 'c18']].map(([name, pic]) => `<li>${pic === 'back' ? '<i>J. White<br>Aug ’73</i>' : img(`photo-${pic}`)}<span>${name}</span></li>`).join('')}</ul></div>`,
		['photo-j17', 'Balloon seller 47th st', '', '', '', 'Front and back, 2 pictures'],
		[['Choose the folder', 'Storywell starts one record for each picture. The front and the back of a photograph go together in one.'], ['Keep the words you already typed', 'Titles, captions and keywords from Lightroom, Bridge or Photos are read from the pictures. If there are none, the title comes from the file name.'], ['Fill in the rest over time', 'The people who know the pictures can help. Give them a link, and they add what they remember.']]],
	['paper', 'A list on paper', 'A notebook, index cards or your memory',
		`<div class="have ledger"><p>Box 2</p><ol><li>Waiting for the bus, 1974</li><li>The red double decker bus</li><li>Lunch in the park</li></ol></div>`,
		['photo-c18', 'Waiting for the bus', '2.1', '1974', ''],
		[['Download a sample sheet', 'There is one for a museum, one for a family or community group, and one for an artist. Each has the usual columns and three examples to type over.'], ['Type one row for each thing', 'A number and a title are enough to begin with. You can add more to the sheet later and bring it in again.'], ['Name each picture after its number', 'Call the scan of number 2.1 “2.1.jpg”, and Storywell puts it on the right record.']]]
];
const recordOf = ([pic, title, number, date, maker, note]) => `<div class="record">${img(pic)}<div><p class="draft">Private draft</p><p class="named">${title}</p><dl>${[['Your number', number], ['Date', date], ['Made by', maker], ['Files', note]].filter(([, value]) => value).map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl></div></div>`;

/* ---------- One exhibit on three websites ---------- */

const exhibit = `<div class="show"><h3>Parade Day, 1973</h3><p>Every August the whole South Side of Chicago came out for the Bud Billiken Parade.</p><div class="room"><figure>${img('photo-j19')}<figcaption>On the float</figcaption></figure><figure>${img('photo-j46')}<figcaption>Carrying the flags</figcaption></figure><figure>${img('photo-j9')}<figcaption>Along King Drive</figcaption></figure></div></div>`;
const SITES = [
	['museum', 'A museum', 'City History Museum', ['Visit', 'Exhibits', 'Join']],
	['church', 'A church', 'Bethel Church', ['Sundays', 'Our history', 'Give']],
	['artist', 'A photographer', 'n. okafor', ['work', 'prints', 'about']]
];

/* ---------- One damaged file ---------- */

// The photograph's real fingerprint, SHA-256, as Storywell works it out. The page
// damages a copy of the file in the browser and works it out again.
const ORIGINAL = createHash('sha256').update(readFileSync(join(HERE, 'objects', 'fingerprint.jpg'))).digest('hex');

/* ---------- Boxes on a shelf ---------- */

const SHELF = [
	['mama', 'Families and descendants', 'Collect photos, letters and family records from many relatives in one place. Decide together what people outside the family can see.'],
	['museum', 'Museums', 'Bring in your catalog and its pictures. Every object keeps the inventory number it already has, such as 1994.12.3. Then build exhibits and tours from it.'],
	['talks', 'Oral history projects', 'Record interviews on a laptop or a phone. The person you interviewed hears the recording first and decides what can be shared.'],
	['now', 'Groups at work today', 'Keep the photographs, voices and notes from your meetings, classes and actions while the work is going on.'],
	['artist', 'Artists and photographers', 'Keep the full-size files of your work, with sizes, editions and rights. Show one body of work at a time.']
];

// An evening from the sample archive, and who can read which of its notes.
const READERS = [
	['anyone', 'Anyone', 'Anyone who visits the archive can read what the group learned and what they are still asking.'],
	['group', 'The group', 'People in the group sign in. They can also read the plan and the next step, with who does it and by when.'],
	['partner', 'Another group they let in', 'The group made a link for another organization. It shows them what the group sees, and they can’t change anything. The link stops working on the day the group chose.'],
	['stewards', 'The people who run the archive', 'They can also read what has just come in from somebody’s phone. They decide what to keep, and can’t show it to more people than its sender allowed.']
];
const NOTES = [
	['', 'What we learned', 'Nobody wants to give a photograph away. Almost everybody will let you copy it at their own table.', 'For anyone'],
	['', 'What we are asking', 'What do we do with a picture when the family does not agree about it?', 'For anyone'],
	['inside', 'How we are going about it', 'Knock where somebody knows one of us first. The next street opens after that.', 'For the group'],
	['inside', 'Next step', 'Find a scanner that fits in a bag.', 'For the group. The Saturday group does it, by January'],
	['arrived', 'Just in, from a phone', 'My aunt has the church fans with all the names on the back.', 'Waiting to be read. Its sender said anyone may see it']
];

// Five reasons why something that belongs to somebody else can be in an archive.
const THEIRS = [
	['yes', 'The owner said yes',
		[['Photograph', 'Church picnic, 1958'], ['Belongs to', 'The Carter family'], ['They said', 'Yes, for two years, with our name under it, and not on other websites.']],
		['Visitors see the photograph with the words “Courtesy of the Carter family”.', 'It stays off other websites, even if you show one of your exhibits there.', 'When the two years are over, the photograph closes by itself. Your list of permissions shows which ones end soon.']],
	['elsewhere', 'Another archive has it',
		[['Map', 'Map of the city, 1911'], ['Kept by', 'A state library'], ['We have', 'Only the address of the library’s page about it']],
		['Your archive gets a page with the title, the date and a link to the library. The map itself stays with the library.', 'You can use that page in your exhibits and tours like any other.', 'If the address is at the Library of Congress, the Digital Library of Georgia, the Internet Archive or Wikimedia Commons, Storywell fills in the page for you.']],
	['old', 'It’s old enough to be free',
		[['Newspaper', 'Front page, September 23, 1906'], ['Belongs to', 'Nobody any more'], ['Our reason', 'It was published in the United States more than 95 years ago.']],
		['Visitors see that they may use it too, without asking anyone.', 'You can still thank the library that kept it, in the credit under the picture.', 'The rule is different for papers that were never published. The guide has the dates.']],
	['law', 'The law makes an exception',
		[['Newspaper', 'A report on the strike, 1961'], ['Belongs to', 'The newspaper'], ['Our reason', 'We show one paragraph, to explain what people in town were told.']],
		['In the United States this is called fair use. It depends on how much you show, and why.', 'Storywell keeps your reason beside the item, so that the next person on your team can find it.', 'Visitors see that it isn’t yours, and the owner can write to you from that page.']],
	['nobody', 'Nobody knows whose it is',
		[['Photograph', 'Women in front of a shop, about 1940'], ['We looked', 'On the back, in two newspapers and in the city directory'], ['We found', 'No name yet']],
		['Visitors can read on the page that you looked, and can write to you if they know.', 'If an owner does write, you can close the picture with one press while the two of you talk.', 'What you tried stays written down, in case anyone asks.']]
];

const KEPT = [
	['The accounts are in your name', 'You own the hosting account, the files and the web address. The people who make Storywell can’t open your archive, change it or shut it off.'],
	['Save a copy to a USB drive', 'One button saves the whole archive to a drive, or to a folder on your computer. You can open that copy on any computer and look through it, even without the internet.'],
	['Keep a second copy at another company', 'Every night, Storywell can send a copy to a storage company you choose, such as Backblaze or Amazon. You open that account yourself, so you own it too.'],
	['Print a key for emergencies', 'Storywell calls this the safe key. It’s a code printed on a page that you lock away. If the person who ran the archive is gone and nobody else can sign in, someone you trust can type in the code and take over.'],
	['Write down who pays for what', 'Fill in one form with the company that hosts your archive, the card that pays for it, and the date the web address has to be renewed. Print it and keep it with the safe key, so the next person knows where to sign in and what to pay.'],
	['Restore the archive from a copy', 'If the archive is ever lost, set up a new Storywell and choose the folder you saved. Your files, descriptions, transcripts and exhibits are put back, with the same settings for who can see each one.']
];

// What the saved folder holds, in the order a person would open it.
const COPY = [
	['START-HERE.html', 'Double-click this one', 'It opens in any web browser and looks like your archive: every item with its pictures, recordings and transcripts, the exhibits, and a search box.'],
	['files', 'Every original', 'Your photographs, scans and recordings, just as you added them, with the names they had. There is one folder for each item.'],
	['catalog', 'Everything you wrote about them', 'Spreadsheets that open in Excel, and the two formats most archive programs can read, Dublin Core and EAD.'],
	['text', 'Every transcript', 'Plain text files, with the words of your interviews and scanned pages.'],
	['manifest-sha256.txt', 'A list of fingerprints', 'One for each file, so that you or anyone else can check that nothing in the folder has changed.']
];

const HOSTS = [
	['Cloudflare', 'We recommend this one', 'About $5 a month', 'Cloudflare is a hosting company. There is no server for you to look after. The $5 covers 10 GB, enough for thousands of photographs. Each 100 GB more adds about $2.', '#steps', 'See the steps'],
	['A server of your own', 'If someone looks after servers for you', 'About $5 to $10 a month', 'Rent a small one, or use one your university or library already has. You start it from one file, using a free program called Docker.', '/guides/self-hosting', 'Read the server guide'],
	['A computer in your building', 'If the files must stay with you', 'No monthly cost', 'One command starts it. It is private to that computer until you decide to let others in.', '/guides/self-hosting#on-a-computer-in-your-building', 'Read how']
];

const STEPS = [
	['Open two accounts', 'Open one at Cloudflare, which will host your archive. There, turn on file storage, which Cloudflare calls R2, and choose the $5 plan. Open another at GitHub, which is free and keeps your copy of the program.'],
	['Fill in one form', `This button opens a form at Cloudflare. Give your archive a short name, make up a setup key, which is a password for the first visit, and press Deploy. Cloudflare then builds your archive in a few minutes.</p><p class="go">${OPEN ? key(DEPLOY_URL, 'Open the Cloudflare form', 'orange') : key(`mailto:${EMAIL}`, 'Ask for early access', 'orange')}`],
	['Connect your own web address, if you want one', 'Your archive starts at a free address that ends in workers.dev. You can also use an address of your own, such as archive.yourmuseum.org. If Cloudflare already manages your domain, this takes about five minutes. If another company manages it, ask the person who looks after your website to help, or buy a new domain from Cloudflare. <a href="/guides/for-organizations#using-your-own-web-address">Read about using your own address</a>'],
	['Sign in for the first time', 'Go to your new address with /setup on the end. Type the setup key and your name, name your archive, and sign in with your face, fingerprint or phone lock. Storywell then shows you a list of what to do next, one thing at a time.']
];

const PROMPT = `Download ${SOURCE_URL} into this folder and read its AGENTS.md. Then help me set up a Storywell archive. I am not technical. Ask me what you need to know, tell me what it will cost, and explain each step before you do it.`;

const a = (href, text) => `<a href="${esc(href)}">${text}</a>`;
const ASKED = [
	['Do I need to know how to code?', `No. You will open two accounts and copy a few things from one page to another. Set aside half a day the first time, or ask someone you trust to set it up in your accounts and hand it over. ${a(GUIDE_URL, 'The setup guide')} goes through every step in plain words. The program and its technical documentation are ${a(SOURCE_URL, 'on GitHub')}.`],
	['What does it really cost?', 'Storywell is free. You pay the company that hosts it. At Cloudflare that is about $5 a month, which covers 10 GB of files. A museum with 100 GB would pay about $7, and one with 500 GB about $14.'],
	['Can it read our papers, and handwriting?', `Yes, with a person checking. Storywell reads printed and typed pages in your scans, so that people can search the words. It can also draft a reading of handwritten letters. On clear handwriting it gets most words right. On faint or cramped pages it gets about one word in four wrong, and it does not always know which. So every reading is marked as a draft until someone on your team has compared it with the page. ${a('/guides/helpers', 'How it reads, and what it costs')}`],
	['We have cassettes and home movies.', 'They need to be turned into digital files first. A local library or a transfer shop can often do that. After that, add them like anything else.'],
	['Can people read it in other languages?', 'Yes. Besides English, the menus and buttons come in Spanish, French, Haitian Creole, Portuguese, Vietnamese, Korean, Chinese and Amharic, and you choose which of them to offer. Software made these translations and nobody who speaks the languages has checked them yet, so each page says so. If you speak one of them, we would be glad of your help. Storywell can also draft translations of your own titles, descriptions, exhibits and tours, for a person to check.'],
	['What does it use AI for?', `You can run a whole archive without any AI. One program comes with Storywell: it reads the words on printed pages. It runs in your own browser and sends nothing to anyone.</p><p>Everything else is off until you turn it on. Storywell can draft a reading of handwriting, a transcript, a description of a picture or a translation, and it can search by meaning. These run in your browser, on a computer of your own, or in the Cloudflare account that already holds your archive. A person on your team checks every draft before visitors see it.</p><p>If you already pay OpenAI, Anthropic or Google, you can use your own account with them instead. Storywell has no account with them, sends them nothing by itself, and works without them. When somebody gives you material, the form asks whether an AI service may work on it. ${a('/guides/helpers', 'Which programs these are, and what they cost')}`],
	['Can we show things that belong to someone else?', `Often, yes, if you know why. The owner may have said yes, or the thing may be old enough to be free, or you can point to the archive that has it. ${a('#theirs', 'See five cases')}, or ${a('/guides/material-you-do-not-own', 'read the guide')}. Storywell can’t give legal advice.`],
	['Would a professional archivist be happy with it?', `We built it for that. You can describe things in the fields archives and museums use, such as creator, extent, materials and provenance, organize them into series, and publish a guide to a collection. Records can be handed to other systems in Dublin Core, EAD, IIIF and OAI-PMH, and copies follow BagIt. ${a('/guides/standards', 'The standards, one by one')}`],
	['What if the person who set it up has left?', `Someone else on the team can carry on as before. If nobody can sign in, you can get back in with the printed safe key, or through the hosting account. If those are gone too, you can restore the archive from a copy. ${a('/guides/never-lose-it#if-the-person-who-set-it-up-has-gone', 'What to do, case by case')}`],
	['Does it track visitors?', 'No. There are no ads and no visitor statistics, and Storywell keeps no record of who looked at what.'],
	['Can AI companies use what we post?', 'Storywell asks the programs that collect text for AI training to stay out. Nothing forces them to obey. You can change this setting.'],
	['Who makes it?', `Storywell is made in Atlanta by ${a(MAKER_URL, 'Wilder Idea')}. It began with a need close to home: a place to gather the papers and interviews about the ${a('https://www.georgiaencyclopedia.org/articles/business-economy/chattahoochee-brick-company/', 'Chattahoochee Brick Company')}, where prisoners, most of them Black, were leased out and forced to work, and about what that did to the generations after them. The code is open, so anyone can read it, fix it and help.`]
];
const INDIGENOUS = `It may be. Storywell shares some of the same ideas as ${a('https://mukurtu.org', 'Mukurtu')}, which was built with Warumungu community members in Australia: the community decides who sees what, one item can hold several people’s accounts of it, and something can be shown to one group and not to another. Look at Mukurtu as well, and compare. If your rules for sharing depend on kinship, gender, season or ceremony, or you want to use ${a('https://localcontexts.org/labels/traditional-knowledge-labels/', 'Traditional Knowledge Labels')}, Mukurtu has tools made for that. If you mostly need family or community groups, interviews, places and exhibits on your own website, Storywell may be simpler to run. We would be glad to ${a(`mailto:${EMAIL}`, 'hear what you need')}.`;

function home() {
	return `
<div class="stage"><div class="pin"><div class="first">
	<div class="hello"><h1>Turn boxes of history into an online archive.</h1>
		<p>Storywell is free software for families, museums, churches and community groups. Bring in photos, papers and recordings, and decide who gets to see them.</p>
		<p class="go">${key('#start', 'Start your archive', 'dark')}${key(DEMO_URL, 'See a sample', 'light')}</p></div>
	<div class="box" aria-hidden="true">${['lid', 'back'].map((n) => img(`box-${n}`, '', `class="box-${n}" fetchpriority="high"`)).join('')}</div>
	<div class="flyers" aria-hidden="true">${FLYERS.map(([slot, name, at, small]) => `<div class="flyer${small ? '' : ' wide'}" data-fly="${slot}" data-shape="${shape(name)}" data-at="${at}" data-small="${small || 'x'}" style="${[[at, ''], [small || at, '2']].map(([place, n]) => place.split(' ').map((v, i) => `--${'xywt'[i]}${n}:${v}${i === 3 ? 'deg' : ''}`).join(';')).join(';')}">${img(name, '', '')}</div>`).join('')}</div>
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
	<div class="notes"><p data-come><b>It opens at the right spot.</b> Search takes you to the page of the document or the second of the recording.</p><p data-come><b>The spelling can be off.</b> Look for Hestor and you’ll still find Martha Hester.</p><p data-come><b>It can read your scans.</b> Printed and typed English becomes text you can search. For handwriting it writes a first draft, and a person on your team corrects it.</p></div>
</div></section>

<section class="listen" id="listen" aria-labelledby="h-listen"><div class="in">
	<div class="deck">${img('recorder', 'A cassette recorder with a tape in it labeled Lena Sayles.', 'class="up"')}${img('recorder-play', '', 'class="down" aria-hidden="true"')}<div class="reels" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map((i) => img(`reel-${i}`, '', `class="reel" loading="lazy"`)).join('')}</div>
		<div class="keys"><i></i><button type="button" data-press="back" aria-label="Back 10 seconds"></button><button type="button" data-press="play" aria-pressed="false" aria-label="Play the interview"></button><button type="button" data-press="ahead" aria-label="Ahead 10 seconds"></button><button type="button" data-press="stop" aria-label="Stop"></button></div></div>
	<div class="talk"><h2 id="h-listen">Press play and follow every word.</h2>
		<p class="go"><button type="button" class="keycap orange" data-press="play"><span class="playword">Press play</span></button><span class="clock" aria-hidden="true">0:00</span></p>
		<audio id="lena" data-lasts="${LASTS / 1000}" src="/sound/lena-sayles.m4a" preload="metadata" controls></audio>
		<div class="tape-bar" aria-hidden="true"><b></b>${CUES.filter((cue) => cue.restricted).map((cue) => `<s style="left:${((cue.start_ms / LASTS) * 100).toFixed(2)}%;width:${(((cue.end_ms - cue.start_ms) / LASTS) * 100).toFixed(2)}%"></s>`).join('')}</div>
		<ol class="lines" tabindex="0" aria-label="The words of the interview">${lines}</ol></div>
	<div class="notes"><p data-come><b>Record right in the browser.</b> Use a laptop or a phone. There is nothing to install.</p><p data-come><b>They hear it first.</b> The person you interviewed listens before anyone else, and can keep any part private. Visitors hear silence there.</p><p data-come><b>They can change their mind.</b> They can ask for the interview back later, and it comes off your site.</p></div>
	<p class="fine">Lena Sayles, Sam Ortiz and Alder Falls are made up for the sample archive. Both voices are computer-made.</p>
</div></section>

<section class="who" id="who" aria-labelledby="h-who"><div class="in">
	<div class="head"><h2 id="h-who">You choose who gets to see it.</h2><p>Here is an example. The Hester family lent the archive a letter that Martha Hester wrote to her sister in 1903. It has family matters in it, so they want a say in who can read it. Press a button to see what each group of people would see.</p></div>
	<div class="choose" data-choose="#viewers">${CHOICES.map(([value, label, says], i) => `<button type="button" class="keycap" data-value="${value}" data-says="${esc(says)}" aria-pressed="${i === 1}">${label}</button>`).join('')}</div>
	<div id="viewers" data-state="family"><p role="status">${CHOICES[1][2]}</p><ul>${viewer('team', TEAM, 'The people who run this archive')}${viewer('kin', FAMILY, 'They lent the letter')}${viewer('all', PUBLIC, 'Anyone who visits the archive')}</ul></div>
	<div class="second"><h3>Why two people check before anything is public</h3><div><p>Old papers can hurt people who are alive today. A letter may give a neighbor’s address, name a child, say where a grave is, or accuse someone of something that hasn’t been proven. Once a page is online, people can copy it, and you can’t take that back.</p><p>So one person gets an item ready, and a second person looks at it before the public can. If someone objects later, any one member of the team can take it down at once. If you work alone, you can turn the second check off.</p></div></div>
</div></section>

<section class="dress" id="looks" aria-labelledby="h-looks"><div class="in">
	<div class="head"><h2 id="h-looks">Make it look like yours.</h2><p>Start from one of ${count(looks.length)} looks. These are pictures of our sample archive in each of them. In your archive, the pictures are your own.</p>
	<div class="choose" data-choose="#dressed">${looks.map(({ value, name, line }, i) => `<button type="button" class="keycap" data-value="${value}" data-says="${esc(line)}" aria-pressed="${i === 0}">${name}</button>`).join('')}</div></div>
	<div id="dressed" data-state="${looks[0].value}"><p role="status">${looks[0].line}</p><div class="screens">
		<div class="big"><div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>${looks.map(({ value, name }) => `<div class="for-${value}">${img(`look-${value}-d`, `The front page of an archive in the ${name} look.`)}</div>`).join('')}</div>
		<div class="hand">${looks.map(({ value }) => `<div class="for-${value}">${img(`look-${value}-m`)}</div>`).join('')}</div></div></div>
	<div class="notes"><p data-come><b>Change the colors and the type.</b> There are ${count(Object.keys(PALETTES).length)} sets of colors, or pick a color of your own. Choose from ${count(TITLE_FONTS.length)} typefaces for titles, square or round corners, and a light or dark page.</p><p data-come><b>Arrange the front page.</b> Open with a slideshow, a wall of pictures, one picture or only words. Below that, choose what people see and in which order: exhibits, voices, walking tours, new items, or a few words of your own.</p><p data-come><b>Try it before anyone sees it.</b> Every change shows at once on your own pictures. Visitors see the old look until you press Save.</p></div>
</div></section>

<section class="yours" id="yours" aria-labelledby="h-yours"><div class="in">
	<div class="head"><h2 id="h-yours">Put your exhibits on your own website.</h2><p>Build an exhibit in Storywell from your photographs, recordings and maps. Then paste two lines of code into a page of your website, and the exhibit appears there in that page’s own fonts and colors. When you change the exhibit, the page changes too. Walking tours, stories and single items can be shown the same way.</p>
	<div class="choose" data-choose="#site">${SITES.map(([value, label], i) => `<button type="button" class="keycap" data-value="${value}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div></div>
	<div id="site" data-state="museum"><div class="dots" aria-hidden="true"><i></i><i></i><i></i></div>
		${SITES.map(([value, , name, links]) => `<div class="masthead for-${value}"><b>${name}</b><span>${links.map((link) => `<span>${link}</span>`).join('')}</span></div>`).join('')}
		${exhibit}</div>
	<div class="code"><pre tabindex="0" aria-label="The two lines of code"><code>&lt;script src="https://archive.yourmuseum.org/embed/v1.js" async&gt;&lt;/script&gt;
&lt;storywell-embed src="https://archive.yourmuseum.org/c/parade/exhibits/parade-day"&gt;…&lt;/storywell-embed&gt;</code></pre><p>${a(EXHIBIT_URL, 'See a full exhibit')}<br>${a('/guides/embedding', 'How it works in WordPress, Squarespace and Wix')}</p></div>
</div></section>

<section class="walk" id="walk" aria-labelledby="h-walk"><div class="in">
	<div class="head"><h2 id="h-walk">Let people walk through it.</h2><p>Any exhibit you make can also be a set of rooms on the screen. Turn it on, and Storywell hangs the pictures in the order you chose. Visitors press Next to walk from one to the next. If you have a 3D scan of an object, they can turn it around and see every side.</p></div>
	<figure class="film"><video src="/film/room.mp4" poster="/film/room.webp" width="1280" height="792" muted loop playsinline preload="none" aria-label="A walk through a sample exhibit: from the entrance, through a doorway, into a room of framed charts, and up to two of them."></video><button type="button" class="keycap small" data-film>Play</button>
	<figcaption>Filmed in the sample archive. W. E. B. Du Bois and his students at Atlanta University drew these charts for the 1900 Paris Exposition. The Library of Congress keeps them.</figcaption></figure>
	<p class="go">${key(`${EXHIBIT_URL}/room`, 'Walk through it yourself', 'orange')}${a('/guides/stewards-guide#a-room-to-walk-through', 'How to make one')}</p>
</div></section>

<section class="place" id="place" aria-labelledby="h-place">
	<svg class="map" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path class="river" d="M-40 610C200 520 330 700 560 640S880 420 1090 470s240 160 420 90"/><g class="streets"><path d="M-20 180L1460 60M-20 400L1460 250M120 -20L300 920M430 -20L560 920M720 -20L800 920M1010 -20L1060 920M1290 -20L1330 920M-20 820L1460 720"/></g><path class="route" d="M740 118L1019 96L1302 73L1313 330"/>${[[740, 118, 5], [1019, 96, 4], [1302, 73, 3], [1307, 186, 2]].map(([x, y, n]) => `<g class="stop"><circle cx="${x}" cy="${y}" r="25"/><text x="${x}" y="${y + 9.5}">${n}</text></g>`).join('')}</svg>
	<div class="in"><div class="words"><h2 id="h-place">Make a walking tour.</h2><p>Put your photographs and recordings on a map, and join the places into a walk. A visitor follows the map on a phone. When they reach a stop, its story opens by itself, with a voice to listen to and an old photograph of the place they are standing in front of.</p><p>If you have an old map of the area, lay it over today’s streets, and visitors can slide from one to the other.</p><p>The phone uses its location to do this, and the location is never sent to you or to us. People who would rather not share it can press a button at each stop, or scan a sign that you print. Anyone can also take the whole tour from home.</p><p class="go">${key(TOUR_URL, 'Take the sample tour', 'dark')}</p></div>
	<div class="scene"><figure class="phone" data-come><video src="/film/walk.mp4" poster="/film/walk.webp" width="640" height="1386" muted loop playsinline preload="none" aria-label="The sample tour on a phone. A dot moves along Auburn Avenue to the first stop. The stop opens with a photograph, a voice and its words. Then the map moves on to the second stop, and the streets of 1911 fade in over it."></video></figure><button type="button" class="keycap small dark" data-film>Play</button><div class="post-sign">${img('sign', 'A sign on a post: The mill gate, stop 1 on the Canal Row walk. Scan it, hear what happened here.')}</div></div></div>
</section>

<section class="now" id="now" aria-labelledby="h-now"><div class="in">
	<div class="head"><h2 id="h-now">Keep a record of the work you’re doing now.</h2><p>An archive can begin today. A tenants’ union, a study group, a campaign or a volunteer crew can make a page for each meeting, class or action. It holds the photographs, the recordings, and what people learned, hope for, still want to know and will do next.</p></div>
	<div class="evening"><figure class="held">${img('take-part', 'A phone with the page that opens from a code on the wall. It asks: What did you learn, or hear for the first time?')}<figcaption>Someone who was there opens this page on a phone.</figcaption></figure>
		<div class="wallpaper"><p class="eg">Here is an example from our sample archive, where everyone is made up. Nine people knocked on sixty doors to ask who has old photographs. Afterwards they wrote these notes. Press a button to see who can read which ones.</p>
			<div class="choose" data-choose="#evening">${READERS.map(([value, label, says], i) => `<button type="button" class="keycap" data-value="${value}" data-says="${esc(says)}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>
			<div id="evening" data-state="anyone"><p role="status">${READERS[0][2]}</p><ul>${NOTES.map(([kind, title, words, whom]) => `<li${kind ? ` class="${kind}"` : ''}><h3 class="tape">${title}</h3><p>${words}</p><small>${whom}</small></li>`).join('')}</ul></div></div></div>
	<div class="notes"><p data-come><b>People add to it from their phones.</b> Hang a code by the door or send a link. Anyone who was there can send photographs, a voice message or a few words, without an account or a name. They choose who may see it, and can take it back later.</p><p data-come><b>You decide how far it goes.</b> Keep it in the group, let another organization read along until a day you choose, or publish it. A report for a funder has only public things in it.</p><p data-come><b>Think about safety first.</b> Most phones save the place inside each picture they take. Storywell removes it before the picture is sent, and it can cover faces for good. It can’t protect you from a court order, so ${a('/guides/stewards-guide#keeping-people-safe', 'read in the guide what not to keep')}.</p></div>
	<p class="go">${key(NOW_URL, 'See it in the sample archive', 'dark')}${a('/guides/stewards-guide#work-happening-now', 'How it works')}</p>
</div></section>

<section class="shelf" id="for" aria-labelledby="h-for"><div class="in"><h2 id="h-for">Who it’s for.</h2></div>
	<ul>${SHELF.map(([name, title, line]) => `<li><div class="on">${img(`shelf-${name}`)}</div><h3>${title}</h3><p>${line}</p></li>`).join('')}</ul></section>

<section class="bring" id="bring" aria-labelledby="h-bring"><div class="in">
	<div class="head"><h2 id="h-bring">Bring in what you already have.</h2><p>You don’t have to start over. Choose what you have now to see how it gets into the archive.</p>
	<div class="choose" data-choose="#brought">${HAVES.map(([value, label], i) => `<button type="button" class="keycap" data-value="${value}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div></div>
	<div id="brought" data-state="${HAVES[0][0]}">${HAVES.map(([value, label, what, have, record, steps]) => `<div class="for-${value}" role="group" aria-label="${label}"><div class="turns"><figure><figcaption>${what}</figcaption>${have}</figure><svg class="into" viewBox="0 0 80 40" aria-hidden="true"><path d="M4 20h66M54 5l17 15-17 15"/></svg><figure><figcaption>The record in your archive</figcaption>${recordOf(record)}</figure></div><ol class="how">${steps.map(([name, line]) => `<li><h3>${name}</h3><p>${line}</p></li>`).join('')}</ol></div>`).join('')}</div>
	<div class="calm"><p><b>Nothing goes public by accident.</b> Everything you bring in is a private draft until you publish it. If an import went wrong, one button removes every draft from it that nobody has worked on. One list can have up to 25,000 rows.</p><p>${a('/guides/importing', 'Read the steps for each program')}</p></div>
</div></section>

<section class="theirs" id="theirs" aria-labelledby="h-theirs"><div class="in">
	<div class="head"><h2 id="h-theirs">Some of it belongs to other people.</h2><p>Most archives hold things they don’t own, such as a photograph on loan, a newspaper page or a map from a library. Storywell asks why each one may be there, keeps your answer, and follows it. Choose a reason to see an example.</p>
	<div class="choose" data-choose="#cases">${THEIRS.map(([value, label], i) => `<button type="button" class="keycap" data-value="${value}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div></div>
	<div id="cases" data-state="yes">${THEIRS.map(([value, label, card, does]) => `<div class="for-${value}" role="group" aria-label="${label}"><figure class="slip"><figcaption>What you write down</figcaption><dl>${card.map(([name, words]) => `<div><dt>${name}</dt><dd>${words}</dd></div>`).join('')}</dl></figure><div><h3>What happens then</h3><ul>${does.map((line) => `<li>${line}</li>`).join('')}</ul></div></div>`).join('')}</div>
	<div class="back"><h3 class="big3">And when someone wants to use what’s yours</h3>
		<ol class="how"><li><h3>They see what’s allowed</h3><p>Each thing in your archive has a “Use this” part on its page. There they can read, in plain words, whether they may copy it, print it or change it.</p></li><li><h3>They can ask you</h3><p>If they need your permission, they fill in a short form: who they are, what it’s for and where it will appear. You say yes or no, with your conditions. They get a page with your answer, to print or to show a publisher.</p></li><li><h3>They can credit you</h3><p>The page has the credit to print, and a citation for a footnote or for programs such as Zotero and EndNote. You can keep a list of the books, films and classes that used your things.</p></li></ol></div>
	<div class="calm"><p><b>Storywell isn’t a lawyer.</b> It keeps your reasons and follows the conditions you wrote down. It can’t tell you whether a use is legal.</p><p>${a('/guides/material-you-do-not-own', 'Read the guide, with the law in short')}</p></div>
</div></section>

<section class="origin" id="originals" aria-labelledby="h-origin"><div class="in">
	<div class="words"><h2 id="h-origin">The original file never changes.</h2>
		<p>When you add a photograph, Storywell keeps that exact file. It makes smaller copies for the web and leaves the original alone: nothing is shrunk, cropped or converted.</p>
		<p>It also works out a <b>fingerprint</b> for each file, a long number that comes from everything in it. If the smallest part of the file changes, so does the number. Every day Storywell reads some of your files again and compares, until it has been through them all, and then it starts over.</p>
		<p>Files can go bad. A disk can wear out, a copy can go wrong, and someone might save over the only good scan. It’s possible that nobody would notice for years. Because Storywell keeps checking, you can find out while you still have a good copy to restore the file from. Archivists call this kind of care digital preservation.</p></div>
	<figure class="proof" data-state="sound"><img src="/objects/fingerprint.jpg" width="900" height="600" alt="Women on a float in the Bud Billiken Parade, Chicago, 1973." loading="lazy" decoding="async" />
		<figcaption><p class="says" role="status">This photograph’s fingerprint, from the day it arrived:</p><p class="number">${ORIGINAL.match(/.{8}/g).map((part) => `<span>${part}</span>`).join(' ')}</p><button type="button" class="keycap light" hidden>Damage the file</button></figcaption></figure>
</div></section>

<section class="mine" id="keep" aria-labelledby="h-mine"><div class="in"><div class="side"><h2 id="h-mine">You won’t lose your archive.</h2><p>The person who set up your archive may move away. The credit card that pays for hosting could expire, or a company might close. You can prepare for all of these. In Storywell, a page called Safekeeping lists each thing to do and shows which ones are done.</p><p class="go">${key('/guides/never-lose-it', 'How to protect your archive', 'dark')}</p>${img('key')}</div>
	<ul>${KEPT.map(([name, line]) => `<li data-come><h3 class="tape">${name}</h3><p>${line}</p></li>`).join('')}</ul></div>
	<div class="saved in"><div><h3>What you get when you save a copy</h3><p>You get an ordinary folder. It comes with its own viewer, so nobody needs Storywell, a password or the internet to look through it.</p>
		<p>There are two kinds. <b>Everything</b> has your private items in it too, and you can rebuild the archive from it. <b>Only what visitors can see</b> is a small website in a folder. You can hand it out on a USB stick, or put it on any web host.</p><p>${a('/guides/never-lose-it#making-a-copy', 'More about copies')}</p></div>
		<figure><figcaption><i aria-hidden="true"></i>Alder Falls Archive copy</figcaption><ul>${COPY.map(([name, is, line]) => `<li class="${/\./.test(name) ? 'file' : 'folder'}"><b>${name}</b><p><strong>${is}.</strong> ${line}</p></li>`).join('')}</ul></figure></div></section>

<section class="start" id="start" aria-labelledby="h-start"><div class="in">
	<div class="price"><h2 id="h-start">Free software. You pay only for hosting.</h2><p>Hosting means a computer that keeps your archive online. You choose where that is, and you can move later and take everything with you.</p></div>
	<ul class="hosts">${HOSTS.map(([name, when, cost, line, href, more]) => `<li><p class="when">${when}</p><h3>${name}</h3><p class="cost">${cost}</p><p>${line}</p><p class="more">${a(href, more)}</p></li>`).join('')}</ul>
	<div class="way" id="steps"><h3>Set it up on Cloudflare</h3><p>Set aside half a day the first time. ${a(GUIDE_URL, 'The setup guide')} has every step in more detail, with who should hold the accounts and what to do if something is different on your screen.</p></div>
	<ol class="steps">${STEPS.map(([name, line]) => `<li><h4>${name}</h4><p>${line}</p></li>`).join('')}</ol>
	<div class="helper"><h3>Or have an AI helper do the technical parts</h3><div class="about"><p>Claude Code, Codex and Cursor are programs that can do computer work for you while you watch. Storywell comes with instructions written for them. You open the accounts, make the decisions and sign in.</p><p>${a('/guides/with-an-ai-helper', 'Read the guide for AI helpers')}</p></div>
		<div class="message"><p>Open one of them in an empty folder. Then copy this message and paste it in:</p><blockquote id="prompt">${esc(PROMPT)}</blockquote><p class="go"><button type="button" class="keycap light" data-copy="#prompt" hidden>Copy the message</button></p></div></div>
	<p class="stuck">Not sure it fits, or stuck partway? Write to <a href="mailto:${EMAIL}">${EMAIL}</a>.</p>
	<div class="asked"><h3>Good questions</h3>${[...ASKED, ['Is it right for Indigenous communities?', INDIGENOUS]].map(([q, answer]) => `<details><summary>${q}</summary><p>${answer}</p></details>`).join('')}</div>
</div></section>

<section class="last" aria-labelledby="h-last"><div class="in"><h2 id="h-last">What’s in your box?</h2><p class="go">${key('#start', 'Start your archive', 'dark')}${key(DEMO_URL, 'See a sample', 'light')}</p></div>${img('box-closed', 'A closed box marked Don’t throw out.')}</section>`;
}

const NAV = [['/#find', 'What it does'], ['/#for', 'Who it’s for'], ['/#keep', 'Keeping it safe'], ['/#start', 'Setup'], ['/guides', 'Guides'], [DEMO_URL, 'Sample archive']];
const GITHUB = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.36-3.88-1.36-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>';

function layout({ title, description, body, script = false, cls = '' }) {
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
<body${cls ? ` class="${cls}"` : ''}>
<a class="skip" href="#main">Skip to the page</a>
<header class="top"><a class="logo" href="/">${MARK}Storywell</a><nav aria-label="Main">${NAV.map(([href, name]) => `<a href="${href}">${name}</a>`).join('')}</nav><a class="hub" href="${SOURCE_URL}" aria-label="Storywell on GitHub" title="Storywell on GitHub">${GITHUB}</a>${key('/#start', 'Start your archive', 'dark small')}</header>
<main id="main">
${body}
</main>
<footer><div class="in"><p class="big">${MARK}Storywell</p>
<ul><li><a href="${DEMO_URL}">Sample archive</a></li><li><a href="/guides">Guides</a></li><li><a href="${SOURCE_URL}">Code on GitHub</a></li><li><a href="mailto:${EMAIL}">${EMAIL}</a></li></ul>
<div class="credits"><p>Storywell is a project of <a href="${MAKER_URL}">Wilder Idea LLC</a> in Atlanta. It is open source under the AGPL license, and learned a great deal from <a href="https://omeka.org">Omeka</a> and <a href="https://mukurtu.org">Mukurtu</a>.</p>
<p>The color photographs were taken in Chicago in 1973 by John H. White for the Documerica project, and in Atlanta in 1974 by the same project. They come from the <a href="https://catalog.archives.gov/id/542493">U.S. National Archives</a> and are free of copyright. The people in them have no connection with Storywell. Alder Falls, Bethel Church and the people named in the sample documents are made up.</p></div></div></footer>
</body>
</html>`;
}

const pages = {
	index: { title: 'Storywell: turn boxes of history into an online archive', description: 'Free, open-source software for families, museums, churches and community groups. Bring in photos, papers and recordings, and decide who gets to see them.', body: home(), script: true },
	404: { title: 'Page not found · Storywell', description: 'That page is not here.', body: `<section class="last lost"><div class="in"><h1>That one isn’t in the box.</h1><p class="go">${key('/', 'Back to the start', 'dark')}</p></div>${img('box-closed')}</section>` }
};

for (const guide of GUIDES) pages[`guides/${guide.name}`] = { title: `${guide.title} · Storywell`, description: guide.line, body: guidePage(guide), cls: 'reading' };
pages['guides/index'] = { title: 'Guides · Storywell', description: 'How to set up, use and look after a Storywell archive, in plain words.', body: guidesIndex(), cls: 'reading' };

rmSync(OUT, { recursive: true, force: true });
for (const folder of ['fonts', 'assets', 'sound', 'objects', 'guides']) mkdirSync(join(OUT, folder), { recursive: true });
for (const [name, page] of Object.entries(pages)) writeFileSync(join(OUT, `${name}.html`), layout(page));
for (const file of ['site.css', 'site.js', 'early.js']) copyFileSync(join(HERE, file), join(OUT, file));
cpSync(join(HERE, 'fonts'), join(OUT, 'fonts'), { recursive: true });
for (const file of ['newsreader-latin-opsz-normal.woff2', 'instrument-sans-latin-wght-normal.woff2', 'ibm-plex-mono-latin-400-normal.woff2', 'LICENSE-Newsreader.txt', 'LICENSE-InstrumentSans.txt', 'LICENSE-IBMPlexMono.txt']) copyFileSync(join(HERE, '..', 'static', 'fonts', file), join(OUT, 'fonts', file));
cpSync(join(HERE, 'film'), join(OUT, 'film'), { recursive: true });
copyFileSync(join(HERE, 'objects', 'fingerprint.jpg'), join(OUT, 'objects', 'fingerprint.jpg'));
for (const file of sizes.keys()) copyFileSync(join(HERE, 'objects', `${file}.webp`), join(OUT, 'objects', `${file}.webp`));
if (existsSync(join(HERE, 'assets', 'share.png'))) copyFileSync(join(HERE, 'assets', 'share.png'), join(OUT, 'assets', 'share.png'));
copyFileSync(join(HERE, '..', 'scripts', 'fixtures', 'sample-interview-public.m4a'), join(OUT, 'sound', 'lena-sayles.m4a'));
writeFileSync(join(OUT, 'favicon.svg'), ICON);
writeFileSync(
	join(OUT, '_headers'),
	`/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()
${OPEN ? '' : '  X-Robots-Tag: noindex, nofollow\n'}
/fonts/*
  Cache-Control: public, max-age=86400
/objects/*
  Cache-Control: public, max-age=86400
/film/*
  Cache-Control: public, max-age=86400
`
);
writeFileSync(join(OUT, 'robots.txt'), OPEN ? 'User-agent: *\nAllow: /\n' : 'User-agent: *\nDisallow: /\n');

// A link to a page or a part of a page that is not there stops the build.
const written = new Map(Object.keys(pages).map((name) => [name === 'index' ? '/' : `/${name}`, readFileSync(join(OUT, `${name}.html`), 'utf8')]));
const lost = [];
for (const [from, html] of written)
	for (const [, href] of html.matchAll(/<a [^>]*?href="([^"]+)"/g)) {
		if (/^(https?:|mailto:)/.test(href)) continue;
		const [path, part] = href.split('#');
		const to = path ? written.get(path) : html;
		if (path && !to && existsSync(join(OUT, path))) continue;
		if (!to || (part && !to.includes(`id="${part}"`))) lost.push(`${from} links to ${href}`);
	}
if (lost.length) throw new Error(`Links that lead nowhere:\n${lost.join('\n')}`);
console.log(`Built ${Object.keys(pages).length} pages into website/dist${OPEN ? ', open to everyone' : ', kept out of search engines'}.`);
