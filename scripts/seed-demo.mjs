#!/usr/bin/env node
// Fills a local Storywell with a sample archive so you can see how it looks.
// Everything here is invented: the mill, the town, the people and the records.
//
//   npm run seed           sample data in your local database
//   npm run seed -- --test adds marked restricted items for the leak tests
//   npm run seed -- --remove takes the sample out again

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openArchive } from './lib/open-archive.mjs';
import { gatheringsSql, rightsSql } from './lib/sample-gatherings.mjs';
import { agreementFor, removalOf, writeHere, writeOnline } from './lib/sample.mjs';


const TEST = process.argv.includes('--test');
const REMOTE = process.argv.includes('--remote');
const REMOVE = process.argv.includes('--remove');
// Adds only the interview, places, tour, story and markers to an archive seeded before they existed.
const ADD_ROUND_TWO = process.argv.includes('--add-round-two');
// The same for whose things are, and for what the families do now.
const ADD_GATHERINGS = process.argv.includes('--add-gatherings');
const options = process.env.WRANGLER_ARGS?.split(' ').filter(Boolean) ?? [];
const option = (name) => options[options.indexOf(name) + 1];
const dir = mkdtempSync(join(tmpdir(), 'storywell-seed-'));

const now = Date.now();
const sha = (data) => createHash('sha256').update(data).digest('hex');
const q = (value) => (value === null || value === undefined ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`);
let counter = 0;
const id = (prefix) => `${prefix}${String(++counter).padStart(6, '0')}demo`;

// How wide each letter of Helvetica Bold is, in thousandths of the type size, so a line can be set to fill the sheet.
const WIDTHS = { ' ': 278, A: 722, B: 722, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 556, K: 722, L: 611, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611, a: 556, b: 611, c: 556, d: 611, e: 556, f: 333, g: 611, h: 611, i: 278, j: 278, k: 556, l: 278, m: 889, n: 611, o: 611, p: 611, q: 611, r: 389, s: 556, t: 333, u: 611, v: 556, w: 778, x: 556, y: 556, z: 500, '.': 278, ',': 278 };
const lineWidth = (text) => [...text].reduce((sum, letter) => sum + (WIDTHS[letter] ?? 600), 0) / 1000;

/** Breaks long lines so the type can be large enough to read at a glance. */
function fold(lines, most) {
	return lines.flatMap((line) => {
		const out = [];
		let row = '';
		for (const word of line.split(' ')) {
			if (row && row.length + word.length + 1 > most) out.push(row), (row = word);
			else row = row ? `${row} ${word}` : word;
		}
		return [...out, row];
	});
}

// A very small PDF writer, so the sample needs no other tools.
function pdf(pages, { font = 'Times-Roman', size = 17, leading = 27, ruled = false, paper = '0.965 0.94 0.875', poster = false, plan = null, tall = 792 } = {}) {
	const esc = (text) => text.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
	const objects = [];
	const add = (body) => objects.push(body) && objects.length;
	const catalog = add('');
	const tree = add('');
	const face = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${font} /Encoding /WinAnsiEncoding >>`);
	const kids = [];
	for (const lines of pages) {
		let stream = `${paper} rg 0 0 612 792 re f\n`;
		if (ruled) {
			stream += '0.62 0.7 0.78 RG 0.6 w\n';
			for (let y = 706; y > 40; y -= leading) stream += `0 ${y - 7} m 612 ${y - 7} l S\n`;
			stream += '0.78 0.32 0.28 RG 0.9 w\n58 792 m 58 0 l S\n';
		}
		stream += '0.13 0.12 0.14 rg\n';
		if (poster) {
			// A printed notice: shouted lines fill the sheet, the rest stand in the middle.
			let y = tall - 44;
			for (const line of lines) {
				if (!line) {
					y -= 26;
					continue;
				}
				const loud = line === line.toUpperCase();
				const type = loud ? Math.min(74, 500 / lineWidth(line)) : 25;
				y -= type * (loud ? 0.98 : 1.45);
				stream += `BT /F1 ${type.toFixed(1)} Tf ${(306 - (lineWidth(line) * type) / 2).toFixed(1)} ${y.toFixed(1)} Td (${esc(line)}) Tj ET\n`;
			}
		} else if (plan) {
			// Houses along a canal, drawn as a plan, with who lives in each.
			stream += '0.72 0.8 0.84 rg 0 96 612 74 re f 0.2 0.22 0.26 RG 1.6 w 0 170 m 612 170 l S 0 96 m 612 96 l S\n0.13 0.12 0.14 rg\n';
			lines.slice(0, plan).forEach((line, index) => {
				const [door, who] = line.split(/ {2,}/);
				const x = 42 + index * 108;
				stream += `${x} 330 92 190 re S ${x} 520 m ${x + 46} 574 l ${x + 92} 520 l S ${x + 34} 330 24 46 re S ${x + 14} 440 22 30 re S ${x + 56} 440 22 30 re S\n`;
				stream += `BT /F1 17 Tf ${x + 12} 490 Td (${esc(door)}) Tj ET BT /F1 18 Tf ${x + 8} 296 Td (${esc(who)}) Tj ET\n`;
			});
			stream += '30 236 m 582 236 l S 30 262 m 582 262 l S\n';
			stream += `BT /F1 24 Tf 42 664 Td (${esc('Canal Row')}) Tj ET BT /F1 17 Tf 42 122 Td (${esc('Canal')}) Tj ET\n`;
			stream += `BT /F1 17 Tf 42 626 Td (${esc(lines.at(-1))}) Tj ET\n`;
		} else {
			stream += `BT /F1 ${size} Tf ${leading} TL ${ruled ? 72 : 64} 706 Td\n`;
			for (const line of fold(lines, font === 'Courier' ? 99 : Math.floor(488 / (size * 0.455)))) stream += `(${esc(line)}) Tj T*\n`;
			stream += 'ET\n';
		}
		const content = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream`);
		kids.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 612 ${tall}] /Contents ${content} 0 R /Resources << /Font << /F1 ${face} 0 R >> >> >>`));
	}
	objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
	objects[tree - 1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`;
	let out = '%PDF-1.4\n';
	const offsets = [];
	objects.forEach((body, index) => {
		offsets.push(Buffer.byteLength(out, 'latin1'));
		out += `${index + 1} 0 obj\n${body}\nendobj\n`;
	});
	const xref = Buffer.byteLength(out, 'latin1');
	out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
	out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return Buffer.from(out, 'latin1');
}

function thumbnail(path) {
	const result = spawnSync('pdftoppm', ['-png', '-r', '110', '-singlefile', path, `${path}-thumb`]);
	if (result.status !== 0) return null;
	return readFileSync(`${path}-thumb.png`);
}

const sql = [];
const blobs = [];

function storeBlob(data, mime) {
	const hash = sha(data);
	if (!blobs.some((blob) => blob.hash === hash)) {
		const path = join(dir, hash);
		writeFileSync(path, data);
		blobs.push({ hash, path, mime });
		sql.push(`INSERT OR IGNORE INTO blob (sha256, size, mime, created_at) VALUES (${q(hash)}, ${data.length}, ${q(mime)}, ${now});`);
	}
	return hash;
}

// Locally, write straight into the archive on this computer. Remotely, use the wrangler command.
const archive = REMOTE ? null : await openArchive(options);

const firstMember = 'SELECT id FROM member ORDER BY created_at LIMIT 1';
const steward = REMOTE
	? JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--json', '--command', firstMember, ...options], { encoding: 'utf8' }))[0]?.results?.[0]?.id ?? null
	: ((await archive.DB.prepare(firstMember).first())?.id ?? null);

const collection = 'democollection000001';
const tagline = 'A sample archive. Harbor Street Mill, its town and its people are invented.';
sql.push(`INSERT OR REPLACE INTO setting (key, value) VALUES ('tagline', ${q(tagline)});`);
// An older copy of the sample goes first, so this can be run again.
sql.push(...removalOf(collection));
sql.push(`INSERT INTO collection (id, slug, prefix, title, summary, statement, language_note, created_at, next_number) VALUES (
	${q(collection)}, 'harbor-street-mill', 'HS', 'Harbor Street Mill',
	'Records of the workers and families of a cotton mill in Alder Falls, 1889 to 1931. This collection is fictional.',
	${q('This sample collection shows how a community archive can look. Harbor Street Mill and the town of Alder Falls do not exist.\n\nThe records were written for this demonstration. Stewards of a real collection would say here who they are, how the collection came together, and what they hope it does.')},
	${q('Records from this period can use language that is harmful today. We keep the original wording in the “title as found” field for accuracy, and describe items in respectful terms.')},
	${now}, 100);`);
sql.push(`UPDATE collection SET
	answers_to = 'The Harbor Street Families Association, which meets on the first Sunday of each month at Bethel Church.',
	collects = 'Records of the mill and its workers from 1889 to 1931: wage books, letters, photographs, church records, and interviews with descendants.',
	declines = 'Photographs of the dead. Records that name living people without their consent. Anything a family has asked us not to share.',
	decides = 'Two stewards agree before anything is published. Any steward can take something down at once. Disagreements go to the Association, and its decision is recorded here.'
	WHERE id = ${q(collection)};`);
sql.push(agreementFor(collection, now));
if (steward) sql.push(`INSERT OR IGNORE INTO collection_role (collection_id, member_id, role, added_at) VALUES (${q(collection)}, ${q(steward)}, 'steward', ${now});`);

const circle = 'democircle0000000001';
sql.push(`INSERT INTO circle (id, collection_id, name, description, created_at) VALUES (${q(circle)}, ${q(collection)}, 'Families', 'Descendants of mill workers', ${now});`);

function item(number, fields) {
	const itemId = `demoitem${String(number).padStart(12, '0')}`;
	const accession = `HS-${String(number).padStart(4, '0')}`;
	const { pages, ruled, font, sheet = {}, title, subjects = [], recordAccess = 'public', fileAccess = 'public', circles = false, status = 'published', ...rest } = fields;
	const columns = {
		id: itemId,
		collection_id: collection,
		accession,
		title,
		kind: 'document',
		rights: 'NoC-US',
		status,
		record_access: recordAccess,
		file_access: fileAccess,
		created_at: now,
		updated_at: now,
		published_at: status === 'published' ? now - number * 3600000 : null,
		...rest
	};
	let thumbId = null;
	const after = [];
	if (pages) {
		const data = pdf(pages, { ruled, font, ...sheet });
		const path = join(dir, `${itemId}.pdf`);
		writeFileSync(path, data);
		const hash = storeBlob(data, 'application/pdf');
		const fileId = `demofile${String(number).padStart(12, '0')}`;
		after.push(`INSERT INTO file (id, item_id, sha256, name, pages, text_state, created_at) VALUES (${q(fileId)}, ${q(itemId)}, ${q(hash)}, ${q(`${accession}.pdf`)}, ${pages.length}, 'extracted', ${now});`);
		const image = thumbnail(path);
		if (image) {
			thumbId = `demothum${String(number).padStart(12, '0')}`;
			const imageHash = storeBlob(image, 'image/png');
			after.push(`INSERT INTO file (id, item_id, sha256, name, role, sort, created_at) VALUES (${q(thumbId)}, ${q(itemId)}, ${q(imageHash)}, 'thumbnail.png', 'thumb', 999, ${now});`);
		}
		pages.forEach((lines, index) => {
			const body = lines.join('\n');
			after.push(`INSERT INTO passage (id, item_id, file_id, page, body) VALUES (${q(id('pass'))}, ${q(itemId)}, ${q(fileId)}, ${index + 1}, ${q(body)});`);
			after.push(`INSERT INTO search (item_id, page, scope, title, body) VALUES (${q(itemId)}, ${index + 1}, 'file', ${q(title)}, ${q(body)});`);
		});
	}
	columns.thumb_file_id = thumbId;
	const names = Object.keys(columns);
	sql.push(`INSERT INTO item (${names.join(', ')}) VALUES (${names.map((name) => q(columns[name])).join(', ')});`);
	sql.push(...after);
	const body = [rest.summary, rest.description, rest.creator, rest.place, rest.date_text, accession, ...subjects].filter(Boolean).join('\n');
	sql.push(`INSERT INTO search (item_id, page, scope, title, body) VALUES (${q(itemId)}, NULL, 'record', ${q(title)}, ${q(body)});`);
	for (const subject of subjects) sql.push(`INSERT INTO item_subject (item_id, subject) VALUES (${q(itemId)}, ${q(subject)});`);
	if (circles) {
		if (recordAccess === 'circle') sql.push(`INSERT INTO item_circle (item_id, circle_id, scope) VALUES (${q(itemId)}, ${q(circle)}, 'record');`);
		if (fileAccess === 'circle') sql.push(`INSERT INTO item_circle (item_id, circle_id, scope) VALUES (${q(itemId)}, ${q(circle)}, 'file');`);
	}
	return { id: itemId, accession };
}

const ledger = (year, rows) => [`Harbor Street Mill. Wage book, ${year}.`, '', 'Name                      Room        Weeks    Paid', '', ...rows];

const items = {
	wages: item(1, {
		title: 'Wage book, spinning room, 1893',
		title_as_found: 'Hands Book No. 4',
		kind: 'record',
		summary: 'Weekly wages for sixty workers in the spinning room.',
		description: 'A bound wage book kept by the mill office. Names are written by more than one clerk, so spellings change from page to page.',
		creator: 'Harbor Street Mill office',
		date_text: '1893',
		date_sort: 18930101,
		place: 'Alder Falls',
		source: 'Fictional sample',
		subjects: ['Wages', 'Spinning room'],
		ruled: true,
		font: 'Courier',
		sheet: { size: 14.2, leading: 27 },
		pages: [
			ledger(1893, ['Hester, Martha            Spinning    52       $161.20', 'Cochran, Elias            Spinning    48       $148.80', 'Odom, Ruth                Spinning    51       $158.10']),
			ledger(1893, ['Hestor, Martha            Spinning    12       $37.20', 'Cockran, E.               Carding     30       $93.00'])
		]
	}),
	flood: item(2, {
		title: 'Report on the flood of March 1903',
		kind: 'report',
		summary: 'The mill superintendent’s account of the flood and the damage to the lower looms.',
		creator: 'Josiah Pruitt, superintendent',
		date_text: 'March 18, 1903',
		date_sort: 19030318,
		place: 'Alder Falls',
		source: 'Fictional sample',
		subjects: ['Flood', 'Disasters'],
		pages: [
			['Report to the Directors', '', 'The river rose eleven feet in the night of March 16.', 'The lower weaving room stood under four feet of water by morning.', 'Forty looms were lost. Work stopped for nineteen days.', '', 'No wages were paid during the stoppage.', 'Several families on Canal Row lost their homes.'],
			['The company has advanced no relief to the families.', 'The Ladies Aid of Bethel Church has fed sixty persons daily.', '', 'I recommend the lower room not be rebuilt.']
		]
	}),
	strike: item(3, {
		title: 'Handbill calling for a walkout',
		kind: 'document',
		summary: 'Printed notice from the spinning room workers, September 1912.',
		date_text: 'September 1912',
		date_sort: 19120901,
		place: 'Alder Falls',
		source: 'Fictional sample',
		subjects: ['Strike of 1912', 'Labor organizing'],
		font: 'Helvetica-Bold',
		sheet: { poster: true, paper: '0.93 0.82 0.6', tall: 470 },
		pages: [['TO ALL HANDS AT HARBOR STREET', '', 'We ask ten hours and a fair count.', 'We ask no child under twelve in the rooms.', '', 'WALK OUT MONDAY MORNING', '', 'Meet at Bethel Church at seven.']]
	}),
	minutes: item(4, {
		title: 'Bethel Church relief committee minutes',
		kind: 'record',
		summary: 'Minutes of the committee that fed families during the 1912 strike.',
		creator: 'Bethel Church relief committee',
		date_text: 'October 1912',
		date_sort: 19121001,
		source: 'Fictional sample',
		subjects: ['Strike of 1912', 'Bethel Church'],
		pages: [['Minutes, October 3, 1912', '', 'Present: Ruth Odom, chair; Rev. T. Sayles; Mrs. Pruitt absent.', '', 'Forty-one families received flour and meal this week.', 'Sister Odom reported the company store has closed credit to strikers.', 'Moved that a second kitchen open on Canal Row. Carried.']]
	}),
	map: item(5, {
		title: 'Sketch plan of Canal Row',
		kind: 'map',
		summary: 'Hand-drawn plan of company houses on Canal Row, with tenants’ names.',
		date_text: 'about 1905',
		date_sort: 19050101,
		source: 'Fictional sample',
		subjects: ['Housing', 'Canal Row'],
		font: 'Times-Italic',
		sheet: { plan: 5, paper: '0.95 0.93 0.86' },
		pages: [['No. 1   Hester', 'No. 3   Odom', 'No. 5   Cochran', 'No. 7   vacant', 'No. 9   Sayles', '', 'Rent 90 cents a week, taken from wages.']]
	}),
	letter: item(6, {
		title: 'Letter from Martha Hester to her sister',
		kind: 'letter',
		summary: 'A family letter about the flood and the move to Canal Row.',
		content_note: 'This letter describes the death of a child.',
		creator: 'Martha Hester',
		date_text: 'April 2, 1903',
		date_sort: 19030402,
		source: 'Lent by a family for this sample',
		subjects: ['Flood', 'Family letters'],
		recordAccess: 'public',
		fileAccess: 'circle',
		circles: true,
		font: 'Times-Italic',
		ruled: true,
		sheet: { size: 19, leading: 31 },
		pages: [['Dear Nell,', '', 'We are on Canal Row now and I am back at the frames.', 'The baby did not live through the wet weather.', 'Elias Cochran carried the box himself and would take no pay.', '', 'Your loving sister, Martha']]
	}),
	oral: item(7, {
		title: 'Oral history with Dorothea Odom',
		kind: 'oral-history',
		summary: 'Dorothea Odom remembers her grandmother Ruth and the second kitchen.',
		date_text: '1978',
		date_sort: 19780101,
		creator: 'Interviewed by the Alder Falls Library',
		source: 'Transcript in this sample',
		subjects: ['Oral history', 'Strike of 1912'],
		pages: [['Q. What did your grandmother say about the strike?', '', 'A. She said they fed more people than the company ever paid.', 'She kept the ledger of who had eaten, and she burned it after,', 'so nobody could be blamed for taking charity.']]
	}),
	thesis: item(8, {
		title: 'Bread and Looms: Women’s Relief Work in a Mill Town',
		kind: 'thesis',
		summary: 'A master’s thesis on the Bethel Church committee.',
		creator: 'Sample Researcher',
		date_text: '2019',
		date_sort: 20190501,
		rights: 'InC',
		rights_holder: 'The author',
		rights_note: 'Shared by the author under the deposit agreement.',
		subjects: ['Strike of 1912', 'Bethel Church'],
		pages: [['Abstract', '', 'This thesis argues that the relief committee of Bethel Church', 'functioned as the strike’s real organization.', 'It draws on minutes, oral histories and the company wage books.']]
	}),
	notice: item(9, {
		title: 'Newspaper notice on the mill’s closing',
		kind: 'article',
		summary: 'The Alder Falls Courier reports that the mill will close. Held by the publisher, so listed here without a copy.',
		date_text: 'January 9, 1931',
		date_sort: 19310109,
		rights: 'InC',
		rights_holder: 'Alder Falls Courier',
		source: 'Alder Falls Courier, January 9, 1931',
		source_url: 'https://example.org/courier/1931-01-09',
		fileAccess: 'none',
		subjects: ['Closing of the mill']
	}),
	photo: item(10, {
		title: 'Spinning room workers, group portrait',
		kind: 'photograph',
		summary: 'Described from a photograph held by a family, who asked that it stay offline.',
		date_text: 'about 1910',
		date_sort: 19100101,
		fileAccess: 'none',
		subjects: ['Spinning room', 'Portraits']
	})
};

const roundTwo = sql.length;
// A fictional oral history, spoken by computer-made voices. One line is
// private, and the public copy has that part silenced.
const sample = JSON.parse(readFileSync(new URL('./fixtures/sample-interview.json', import.meta.url), 'utf8'));
items.interview = item(11, {
	title: 'Interview with Lena Sayles',
	kind: 'oral-history',
	summary: 'Lena Sayles on her grandfather, the second kitchen, and the end of Canal Row.',
	creator: 'Lena Sayles, interviewed by Sam Ortiz',
	date_text: 'October 12, 2026',
	date_sort: 20261012,
	place: 'Bethel Church hall, Alder Falls',
	source: 'Recorded for this sample with synthetic voices',
	subjects: ['Oral history', 'Strike of 1912', 'Canal Row']
});
{
	const original = storeBlob(readFileSync(new URL('./fixtures/sample-interview.m4a', import.meta.url)), 'audio/mp4');
	const silenced = storeBlob(readFileSync(new URL('./fixtures/sample-interview-public.m4a', import.meta.url)), 'audio/mp4');
	const fileId = 'demofileinterview001';
	const itemId = items.interview.id;
	sql.push(`INSERT INTO file (id, item_id, sha256, name, text_state, created_at) VALUES (${q(fileId)}, ${q(itemId)}, ${q(original)}, 'lena-sayles-2026-10-12.m4a', 'transcribed', ${now});`);
	sql.push(`INSERT INTO access_copy (file_id, sha256, name, created_by, created_at) VALUES (${q(fileId)}, ${q(silenced)}, 'lena-sayles-public.m4a', ${q(steward)}, ${now});`);
	const ranges = sample.cues.filter((cue) => cue.restricted).map((cue) => [cue.start_ms, cue.end_ms]);
	const terms = JSON.stringify({ listen: 'public', search: true, sealed_until: null, private_ranges: ranges });
	sql.push(`INSERT INTO interview (item_id, narrator, interviewer, recorded_on, recorded_where, consent_method, consent_at, consent_note, terms, review_status, reviewed_at, created_at)
		VALUES (${q(itemId)}, ${q(sample.narrator)}, ${q(sample.interviewer)}, '2026-10-12', 'Bethel Church hall, Alder Falls', 'recorded', ${now}, 'Asked at the start of the recording.', ${q(terms)}, 'approved', ${now}, ${now});`);
	let stretch = null;
	const stretches = [];
	for (const cue of sample.cues) {
		sql.push(`INSERT INTO cue (id, item_id, file_id, start_ms, end_ms, speaker, body, restricted) VALUES (${q(id('cue'))}, ${q(itemId)}, ${q(fileId)}, ${cue.start_ms}, ${cue.end_ms}, ${q(cue.speaker)}, ${q(cue.body)}, ${cue.restricted ? 1 : 0});`);
		if (cue.restricted) continue;
		const line = `${cue.speaker}: ${cue.body}`;
		if (stretch && cue.start_ms / 1000 - stretch.second < 60) stretch.body += `\n${line}`;
		else stretches.push((stretch = { second: Math.floor(cue.start_ms / 1000), body: line }));
	}
	for (const { second, body } of stretches) {
		sql.push(`INSERT INTO search (item_id, page, scope, title, body) VALUES (${q(itemId)}, ${second}, 'cue', 'Interview with Lena Sayles', ${q(body)});`);
	}
}

// Places, a walking tour, a story and two markers. Alder Falls is invented, so
// its places sit near 0°, 0° in the Atlantic, where no real place is shown.
const place = (key, name, summary, lat, lng, precision, links = []) => {
	const placeId = `demoplace${String(++counter).padStart(11, '0')}`;
	sql.push(`INSERT INTO place (id, collection_id, name, summary, lat, lng, precision, access, status, created_at, updated_at) VALUES (${q(placeId)}, ${q(collection)}, ${q(name)}, ${q(summary)}, ${lat}, ${lng}, ${q(precision)}, 'public', 'published', ${now}, ${now});`);
	for (const [target, note] of links) sql.push(`INSERT INTO item_place (item_id, place_id, note) VALUES (${q(target.id)}, ${q(placeId)}, ${q(note)});`);
	return placeId;
};
const places = {
	mill: place('mill', 'Harbor Street Mill', 'The mill ran from 1889 until January 1931. The flood of March 1903 took the lower weaving room. The walls of the picker house still stand.', 0.0004, -0.0026, 'exact', [[items.flood, 'The superintendent’s report on the flood'], [items.wages, 'Kept in the mill office']]),
	row: place('row', 'Canal Row', 'Company houses along the canal, rented to mill families for 90 cents a week. They came down in 1958 for the highway. The stone steps of number one survive by the river path.', 0.0019, -0.0004, 'exact', [[items.map, 'The plan of the houses, about 1905'], [items.interview, 'Lena Sayles remembers the houses']]),
	kitchen: place('kitchen', 'The second kitchen', 'The front room of number nine, where Ruth Odom and the Sayles family cooked for strikers’ families in 1912.', 0.0023, 0.0009, 'approximate', [[items.interview, 'Lena Sayles tells how it started']]),
	church: place('church', 'Bethel Church', 'The church opened every night of the 1912 strike. Its relief committee fed more than forty families a week.', 0.0036, 0.0021, 'exact', [[items.minutes, 'The relief committee’s minutes'], [items.strike, 'Strikers met here at seven']]),
	grave: place('grave', 'Ruth Odom’s grave', 'Ruth Odom died in 1951 and is buried in the Riverside Cemetery. Her family asks that the grave not be marked on any map.', 0.0049, 0.0033, 'hidden')
};
const tourId = 'demotour000000000001';
sql.push(`INSERT INTO tour (id, collection_id, slug, title, summary, length_note, care_note, credits, access, status, created_at, updated_at) VALUES (${q(tourId)}, ${q(collection)}, 'canal-row-walk', 'The Canal Row walk', ${q('From the mill gate to Bethel Church, along the streets where mill families lived and organized.')}, 'About 40 minutes, under a mile', ${q('The river path is unpaved and can be muddy. The last stop is a cemetery: please keep to the path and keep voices low.')}, ${q('Made by the Harbor Street Families Association for this sample archive. Lena Sayles speaks from an interview with Sam Ortiz, recorded in 2026.\n\nWith thanks to the Odom and Sayles families, who are invented, like everyone here.')}, 'public', 'published', ${now}, ${now});`);
// The voice at each stop is part of one interview, in seconds. No part runs into the stretch Lena Sayles kept private.
[
	[places.mill, 'The mill gate', 'This is where the walk begins. After the flood of 1903, work stopped for nineteen days and no wages were paid. Several families on Canal Row lost their homes.', items.flood, {
		landmark: 'The walls of the picker house, which still stand.',
		onward: 'Follow the river path northeast for about a thousand feet. It is unpaved, and it can be muddy.',
		sources: 'HS-0002\nHS-0001',
		voice: [60, 66]
	}],
	[places.row, 'Canal Row', 'Ninety cents a week, taken from wages. The stone steps of number one are all that is left of the row.', items.map, {
		landmark: 'The stone steps of number one, by the river path.',
		onward: 'Stay on the path. Number nine was farther along the row.',
		sources: 'HS-0005\nHS-0011, for the end of the houses',
		voice: [47, 57]
	}],
	[places.kitchen, 'The second kitchen', 'The church kitchen was too small, so the cooking moved here. Listen to Lena Sayles describe it.', items.interview, {
		landmark: 'There is nothing left to see. The house is gone, and the map shows only the area.',
		onward: 'Go on northeast to Bethel Church. It is about a thousand feet from the stone steps.',
		sources: 'HS-0011\nHS-0007, where Dorothea Odom tells about the ledger',
		voice: [26, 38],
		at: 29
	}],
	[places.church, 'Bethel Church', 'Strikers met here at seven in the morning. The minutes of the relief committee record forty-one families fed in a single week.', items.minutes, {
		onward: 'The last stop is not marked on the map. If you would rather not go on, the walk can end here.',
		sources: 'HS-0004\nHS-0003',
		voice: [16, 26]
	}],
	[places.grave, 'Riverside Cemetery', 'Ruth Odom is buried here. Her family asks that her grave not be pointed out, so this stop has no map. Take a quiet moment at the gate.', null, { landmark: 'The cemetery gate.' }]
].forEach(([placeId, title, body, target, { landmark = '', onward = '', sources = '', voice = null, at = null }], index) => {
	if (voice && sample.cues.some((cue) => cue.restricted && voice[0] * 1000 < cue.end_ms && voice[1] * 1000 > cue.start_ms)) throw new Error(`The recording at “${title}” runs into the private part.`);
	sql.push(`INSERT INTO tour_stop (id, tour_id, sort, place_id, title, body, item_id, at, landmark, onward, sources, voice_item_id, voice_start_s, voice_end_s) VALUES (${[id('stop'), tourId, index, placeId, title, body, target?.id ?? null, at, landmark, onward, sources, voice && items.interview.id, voice?.[0] ?? null, voice?.[1] ?? null].map(q).join(', ')});`);
});

const storyId = 'demostory00000000001';
sql.push(`INSERT INTO story (id, collection_id, slug, title, summary, cover_item_id, access, status, created_at, updated_at, published_at) VALUES (${q(storyId)}, ${q(collection)}, 'the-second-kitchen', 'The second kitchen', ${q('How a church committee, and one front room, fed forty families through the strike of 1912.')}, NULL, 'public', 'published', ${now}, ${now}, ${now});`);
[
	['text', 'In September 1912 the spinning room walked out. The handbill asked for ten hours and a fair count, and for no child under twelve in the rooms. The company answered by closing the store’s credit to strikers.\n\nWhat kept families fed for the next six weeks was not the mill. It was the relief committee of Bethel Church, chaired by a spinner named Ruth Odom.', null, null, null, '', ''],
	['item', '', items.strike, null, null, 'The notice that started it, printed by the spinning room workers.', ''],
	['item', '', items.minutes, null, null, 'The committee met weekly. On October 3 it counted forty-one families.', ''],
	['heading', 'A kitchen too small', null, null, null, '', ''],
	['text', 'The church kitchen could not cook for that many. So the committee opened a second kitchen on Canal Row, in the front room of number nine.', null, null, null, '', ''],
	['quote', 'That it was Ruth Odom’s idea. She and my grandmother cooked in our front room, because the church kitchen was too small for forty families.', items.interview, null, 27, '', 'Lena Sayles, granddaughter of the Reverend Thomas Sayles, 2026'],
	['place', '', null, places.kitchen, null, 'The house is gone. The area is shown, not the spot.', ''],
	['heading', 'The ledger', null, null, null, '', ''],
	['text', 'Ruth Odom is said to have kept a list of every family that ate, and to have burned it when the strike ended, so that nobody could be blamed for taking charity. The list does not survive, and the only account of it is a granddaughter’s memory. We record it as *uncertain*.', null, null, null, '', ''],
	['quote', 'She kept the ledger of who had eaten, and she burned it after, so nobody could be blamed for taking charity.', items.oral, null, null, '', 'Dorothea Odom, 1978'],
	['place', '', null, places.church, null, '', '']
].forEach(([kind, body, target, placeId, at, caption, attribution], index) => {
	sql.push(`INSERT INTO story_block (id, story_id, sort, kind, body, item_id, place_id, at, caption, attribution) VALUES (${q(id('blok'))}, ${q(storyId)}, ${index}, ${q(kind)}, ${q(body)}, ${q(target?.id ?? null)}, ${q(placeId)}, ${at ?? 'NULL'}, ${q(caption)}, ${q(attribution)});`);
});
sql.push(`INSERT INTO marker (code, collection_id, target_type, target_id, label, created_at) VALUES ('millgate', ${q(collection)}, 'tour', ${q(tourId)}, 'Sign at the mill gate', ${now});`);
sql.push(`INSERT INTO marker (code, collection_id, target_type, target_id, label, created_at) VALUES ('canalrow', ${q(collection)}, 'place', ${q(places.row)}, 'Plaque by the stone steps', ${now});`);

// A mill bobbin to turn around. It was modeled for this sample in Blender, from nothing, so nobody else's object is copied.
items.bobbin = item(12, {
	title: 'Spinning bobbin, with yarn',
	kind: 'object',
	summary: 'A turned wooden bobbin with cotton yarn still on it, from the spinning room.',
	description: 'Found under the floor of number four Canal Row before the house came down. This object is a 3D scan. You can turn it around.',
	date_text: 'About 1910',
	date_sort: 19100101,
	source: 'Given by the Sayles family',
	alt_text: 'A slim wooden bobbin standing on its foot, wound with pale cotton yarn that has come loose at the bottom',
	height_mm: 188,
	width_mm: 39
});
{
	const samples = new URL('../samples/harbor-street/', import.meta.url);
	const scan = readFileSync(new URL('mill-bobbin.glb', samples));
	const still = readFileSync(new URL('mill-bobbin.webp', samples));
	sql.push(`INSERT INTO file (id, item_id, sha256, name, location, created_at) VALUES ('demofilebobbin000001', ${q(items.bobbin.id)}, ${q(storeBlob(scan, 'model/gltf-binary'))}, 'mill-bobbin.glb', 0, ${now});`);
	sql.push(`INSERT INTO file_view (file_id, kind) VALUES ('demofilebobbin000001', 'model');`);
	sql.push(`INSERT INTO file (id, item_id, sha256, name, role, sort, created_at) VALUES ('demothumbobbin000001', ${q(items.bobbin.id)}, ${q(storeBlob(still, 'image/webp'))}, 'thumbnail.webp', 'thumb', 999, ${now});`);
	sql.push(`UPDATE item SET thumb_file_id = 'demothumbobbin000001' WHERE id = ${q(items.bobbin.id)};`);
}
// How large the papers are. A room to walk through hangs them by these.
for (const [target, height, width] of [[items.wages, 356, 275], [items.flood, 267, 206], [items.strike, 305, 236], [items.minutes, 250, 193]]) {
	sql.push(`UPDATE item SET height_mm = ${height}, width_mm = ${width} WHERE id = ${q(target.id)};`);
}

// An exhibit: the same strike as the story, told in rooms.
const exhibitBlock = (exhibitId, sort, kind, fields = {}, entries = [], blockId = id('eblk')) => {
	const { layout = '', title = '', body = '', attribution = '', start = null, end = null } = fields;
	sql.push(`INSERT INTO exhibit_block (id, exhibit_id, sort, kind, layout, title, body, attribution, start_s, end_s) VALUES (${[blockId, exhibitId, sort, kind, layout, title, body, attribution, start, end].map(q).join(', ')});`);
	entries.forEach(([target, caption = ''], index) => {
		const placeId = typeof target === 'string' ? target : null;
		sql.push(`INSERT INTO exhibit_entry (block_id, sort, item_id, place_id, caption) VALUES (${[blockId, index, target.id ?? null, placeId, caption].map(q).join(', ')});`);
	});
};
const exhibitId = 'demoexhibit000000001';
sql.push(`INSERT INTO exhibit (id, collection_id, slug, title, subtitle, summary, credits, look, cover_item_id, access, status, created_at, updated_at, published_at, room) VALUES (${[exhibitId, collection, 'fed-by-the-second-kitchen', 'Fed by the second kitchen', 'Alder Falls, 1912', 'How a church committee, and one front room on Canal Row, fed forty families through a strike.', 'Made by the Harbor Street Families Association for this sample archive.\n\nWith thanks to the Odom and Sayles families, who are invented, like everyone here.', 'paper', items.bobbin.id, 'public', 'published', now, now, now, 1].map(q).join(', ')});`);
[
	['section', { layout: 'plain', title: 'The walkout', body: 'On a Monday in September 1912, the spinning room did not go in.' }],
	['item', { layout: 'beside-left', body: 'The handbill asked for ten hours and a fair count, and for no child under twelve in the rooms.\n\nThe company answered by closing the store’s credit to strikers. Flour and meal had always been bought against the next week’s wages. Now there were none.' }, [[items.strike, 'Printed by the spinning room workers']]],
	['gallery', { layout: 'wall', title: 'What the mill wrote down', body: 'The company kept good books. Its workers’ names are spelled differently from one page to the next.' }, [[items.wages, 'Wages for sixty people, 1893'], [items.flood, 'The superintendent on the flood'], [items.map, 'Rent, 90 cents a week']]],
	['item', { layout: 'beside-right', body: 'A spinner kept a whole frame of these full, for ten hours and more. You can turn this one around.' }, [[items.bobbin, 'From the floor of a house on Canal Row']]],
	['section', { layout: 'plain', title: 'A kitchen too small' }],
	['text', { layout: 'large', body: 'The church kitchen could not cook for so many. So the committee opened a second one, in the front room of number nine.' }],
	// Runs across the line that is kept private, on purpose: the tests look for it here.
	['recording', { layout: 'player', title: 'Whose idea it was', start: 26, end: 57 }, [[items.interview, 'Lena Sayles, whose grandparents lived at number nine']]],
	['compare', { layout: 'side', title: 'Two accounts of one week', body: 'The minutes count the families. The granddaughter remembers why nobody else did.' }, [[items.minutes, 'The committee, October 1912'], [items.oral, 'Dorothea Odom, 1978']]],
	['quote', { layout: 'large', body: 'She kept the ledger of who had eaten, and she burned it after, so nobody could be blamed for taking charity.', attribution: 'Dorothea Odom, 1978' }, [[items.oral]]],
	['section', { layout: 'plain', title: 'Where it stood' }],
	['map', { layout: 'wide', body: 'Canal Row came down in 1958. The church is still there.' }, [[places.row, 'Company houses, rented by the week'], [places.kitchen, 'The front room of number nine'], [places.church, 'Open every night of the strike'], [places.grave]]],
	['timeline', { layout: 'line', title: 'Before and after' }, [[items.wages], [items.flood], [items.strike], [items.minutes], [items.notice], [items.oral]]]
].forEach(([kind, fields, entries], index) => exhibitBlock(exhibitId, index, kind, fields, entries));

if (TEST) {
	item(90, {
		title: 'SENTINEL-TITLE-STEWARDS',
		summary: 'SENTINEL-SUMMARY-STEWARDS',
		recordAccess: 'stewards',
		fileAccess: 'stewards',
		pages: [['SENTINELTEXTSTEWARDS appears only for stewards.']]
	});
	item(91, {
		title: 'SENTINEL-TITLE-CIRCLE',
		summary: 'SENTINEL-SUMMARY-CIRCLE',
		recordAccess: 'circle',
		fileAccess: 'circle',
		circles: true,
		pages: [['SENTINELTEXTCIRCLE appears only for the circle.']]
	});
	item(92, {
		title: 'Public record with a closed file',
		recordAccess: 'public',
		fileAccess: 'stewards',
		pages: [['SENTINELTEXTCLOSEDFILE must not reach search or snippets.']]
	});
	item(93, {
		title: 'SENTINEL-TITLE-DRAFT',
		status: 'draft',
		recordAccess: 'public',
		fileAccess: 'public',
		pages: [['SENTINELTEXTDRAFT is not published yet.']]
	});
	item(94, {
		title: 'SENTINEL-TITLE-WITHDRAWN',
		status: 'withdrawn',
		recordAccess: 'public',
		fileAccess: 'public',
		// It was public once, so it leaves a marker.
		public_at: now - 86400000,
		withdrawn_at: now,
		published_at: now - 1000,
		tombstone: 'Withdrawn at a family’s request.'
	});
	// Stories, places and tours that the public must never see.
	sql.push(`INSERT INTO story (id, collection_id, slug, title, summary, access, status, created_at, updated_at) VALUES ('demostorydraft000001', ${q(collection)}, 'sentinel-draft', 'SENTINEL-TITLE-STORY', 'SENTINEL-SUMMARY-STORY', 'public', 'draft', ${now}, ${now});`);
	sql.push(`INSERT INTO story (id, collection_id, slug, title, summary, access, status, created_at, updated_at) VALUES ('demostorystewards001', ${q(collection)}, 'sentinel-stewards', 'SENTINEL-TITLE-STEWARDSTORY', '', 'stewards', 'published', ${now}, ${now});`);
	sql.push(`INSERT INTO place (id, collection_id, name, summary, lat, lng, precision, access, status, created_at, updated_at) VALUES ('demoplacesecret00001', ${q(collection)}, 'SENTINEL-TITLE-PLACE', 'SENTINEL-SUMMARY-PLACE', 12.345678, 45.678912, 'exact', 'stewards', 'published', ${now}, ${now});`);
	sql.push(`INSERT INTO tour_stop (id, tour_id, sort, place_id, title, body) VALUES ('demostopsecret000001', ${q(tourId)}, 99, 'demoplacesecret00001', 'SENTINEL-TITLE-STOP', 'SENTINEL-SUMMARY-STOP');`);
	sql.push(`INSERT INTO story_block (id, story_id, sort, kind, body, item_id) VALUES ('demoblocksecret00001', ${q(storyId)}, 99, 'item', '', 'demoitem000000000090');`);
	sql.push(`INSERT INTO story_block (id, story_id, sort, kind, body, item_id, attribution) VALUES ('demoblocksecret00002', ${q(storyId)}, 98, 'quote', 'SENTINELQUOTE from a closed file', 'demoitem000000000092', 'x');`);
	// The public exhibit also holds things only stewards may see, and two whole exhibits are hidden.
	const hiddenItem = (number) => ({ id: `demoitem${String(number).padStart(12, '0')}` });
	exhibitBlock(exhibitId, 90, 'item', { title: 'SENTINEL-TITLE-ITEMBLOCK', body: 'SENTINEL-SUMMARY-ITEMBLOCK' }, [[hiddenItem(90), 'SENTINEL-TITLE-CAPTION']]);
	exhibitBlock(exhibitId, 91, 'gallery', { title: 'A gallery with one open picture' }, [...[90, 91, 93, 94].map((number) => [hiddenItem(number), 'SENTINEL-TITLE-CAPTION']), [items.map, 'The one open picture']]);
	exhibitBlock(exhibitId, 92, 'quote', { body: 'SENTINELQUOTE from a closed file', attribution: 'x' }, [[hiddenItem(92)]]);
	exhibitBlock(exhibitId, 93, 'quote', { body: 'SENTINELQUOTE at a private moment', start: 38 }, [[items.interview]]);
	exhibitBlock(exhibitId, 94, 'quote', { body: 'My aunt never forgave the Pruitts.' }, [[items.interview]]);
	exhibitBlock(exhibitId, 95, 'map', { title: 'SENTINEL-TITLE-MAP' }, [['demoplacesecret00001', 'SENTINEL-TITLE-CAPTION']]);
	exhibitBlock(exhibitId, 96, 'compare', { title: 'One of a pair' }, [[items.flood, 'The open one of the pair'], [hiddenItem(93), 'SENTINEL-TITLE-CAPTION']]);
	exhibitBlock(exhibitId, 97, 'section', { title: 'SENTINEL-TITLE-ROOM', layout: 'cover' }, [[hiddenItem(90)]]);
	exhibitBlock(exhibitId, 98, 'timeline', { title: 'SENTINEL-TITLE-TIMELINE' }, [[hiddenItem(91)]]);
	for (const [key, slug, access, status] of [['draft', 'sentinel-draft', 'public', 'draft'], ['stewards', 'sentinel-stewards', 'stewards', 'published'], ['circle', 'sentinel-circle', 'circle', 'published']]) {
		const hiddenExhibit = `demoexhibit${key.padStart(9, '0')}`;
		sql.push(`INSERT INTO exhibit (id, collection_id, slug, title, summary, access, circle_id, status, cover_item_id, created_at, updated_at) VALUES (${[hiddenExhibit, collection, slug, `SENTINEL-TITLE-EXHIBIT-${key.toUpperCase()}`, 'SENTINEL-SUMMARY-EXHIBIT', access, access === 'circle' ? circle : null, status, items.map.id, now, now].map(q).join(', ')});`);
		exhibitBlock(hiddenExhibit, 0, 'text', { body: 'SENTINEL-SUMMARY-EXHIBITTEXT' });
		sql.push(`INSERT INTO marker (code, collection_id, target_type, target_id, label, created_at) VALUES (${[`ex${key}`, collection, 'exhibit', hiddenExhibit, 'SENTINEL-TITLE-MARKER', now].map(q).join(', ')});`);
	}
	sql.push(`INSERT INTO marker (code, collection_id, target_type, target_id, label, created_at) VALUES ('exopen', ${q(collection)}, 'exhibit', ${q(exhibitId)}, '', ${now});`);
	sql.push(`INSERT INTO marker (code, collection_id, target_type, target_id, label, created_at) VALUES ('secretplace', ${q(collection)}, 'place', 'demoplacesecret00001', 'SENTINEL-TITLE-MARKER', ${now});`);
}

const person = (key, name, spellings, fields = {}) => {
	const personId = `demoperson${String(++counter).padStart(10, '0')}`;
	sql.push(`INSERT INTO person (id, collection_id, name, born, died, summary, access, status, living, created_at, updated_at) VALUES (${q(personId)}, ${q(collection)}, ${q(name)}, ${q(fields.born ?? '')}, ${q(fields.died ?? '')}, ${q(fields.summary ?? '')}, ${q(fields.access ?? 'public')}, ${q(fields.status ?? 'published')}, ${fields.living ? 1 : 0}, ${now}, ${now});`);
	for (const spelling of [name, ...spellings]) {
		const normalized = spelling.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
		sql.push(`INSERT INTO person_name (id, person_id, name, normalized, phonetic) VALUES (${q(id('name'))}, ${q(personId)}, ${q(spelling)}, ${q(normalized)}, ${q(soundexAll(normalized))});`);
	}
	return personId;
};

function soundexAll(text) {
	const codes = { b: 1, f: 1, p: 1, v: 1, c: 2, g: 2, j: 2, k: 2, q: 2, s: 2, x: 2, z: 2, d: 3, t: 3, l: 4, m: 5, n: 5, r: 6 };
	return text
		.split(' ')
		.filter(Boolean)
		.map((word) => {
			let out = word[0].toUpperCase();
			let last = codes[word[0]] ?? 0;
			for (const letter of word.slice(1)) {
				const digit = codes[letter] ?? 0;
				if (digit && digit !== last) out += digit;
				if (letter !== 'h' && letter !== 'w') last = digit;
				if (out.length === 4) break;
			}
			return out.padEnd(4, '0');
		})
		.join(' ');
}

const mention = (personId, target, page, written, reading = 'clear') =>
	sql.push(`INSERT INTO mention (id, person_id, item_id, page, as_written, reading) VALUES (${q(id('ment'))}, ${q(personId)}, ${q(target.id)}, ${page}, ${q(written)}, ${q(reading)});`);

const martha = person('martha', 'Martha Hester', ['Martha Hestor', 'M. Hester'], { born: 'about 1871', summary: 'Spinner at the mill. Lived on Canal Row after the flood of 1903.' });
const elias = person('elias', 'Elias Cochran', ['Elias Cockran', 'E. Cochrane'], { summary: 'Mill hand, carding and spinning rooms.' });
const ruth = person('ruth', 'Ruth Odom', ['Ruth Odum'], { born: '1868', died: '1951', summary: 'Spinner, and chair of the Bethel Church relief committee in 1912.' });
person('dorothea', 'Dorothea Odom', [], { living: 1, access: 'stewards', status: 'draft' });
mention(martha, items.wages, 1, 'Hester, Martha');
mention(martha, items.wages, 2, 'Hestor, Martha', 'uncertain');
mention(martha, items.letter, 1, 'Martha');
mention(elias, items.wages, 1, 'Cochran, Elias');
mention(elias, items.wages, 2, 'Cockran, E.', 'uncertain');
mention(elias, items.letter, 1, 'Elias Cochran');
mention(ruth, items.wages, 1, 'Odom, Ruth');
mention(ruth, items.minutes, 1, 'Ruth Odom');
mention(ruth, items.oral, 1, 'your grandmother');

const finding = (statement, certainty, note, evidence) => {
	const findingId = id('find');
	sql.push(`INSERT INTO finding (id, collection_id, statement, certainty, note, status, created_at, updated_at) VALUES (${q(findingId)}, ${q(collection)}, ${q(statement)}, ${q(certainty)}, ${q(note)}, 'published', ${now}, ${now});`);
	for (const [target, page, quote, support = 'supports'] of evidence) {
		sql.push(`INSERT INTO evidence (id, finding_id, item_id, page, quote, support) VALUES (${q(id('evid'))}, ${q(findingId)}, ${q(target.id)}, ${page}, ${q(quote)}, ${q(support)});`);
	}
};

finding('The company paid no wages during the nineteen-day stoppage after the flood of 1903.', 'established', 'The superintendent says so directly.', [[items.flood, 1, 'No wages were paid during the stoppage.']]);
finding('The Bethel Church relief committee fed more than forty families a week during the 1912 strike.', 'likely', 'The minutes give one week’s count. The oral history supports the scale but gives no number.', [
	[items.minutes, 1, 'Forty-one families received flour and meal this week.'],
	[items.oral, 1, 'She said they fed more people than the company ever paid.', 'context']
]);
finding('Ruth Odom kept a ledger of who received relief.', 'uncertain', 'Known only from a family memory. The ledger itself does not survive.', [[items.oral, 1, 'She kept the ledger of who had eaten, and she burned it after.']]);

const voice = (target, author, relation, body) =>
	sql.push(`INSERT INTO voice (id, item_id, author, relation, body, access, status, created_at) VALUES (${q(id('voic'))}, ${q(target.id)}, ${q(author)}, ${q(relation)}, ${q(body)}, 'public', 'published', ${now});`);

voice(items.minutes, 'Sample Family Member', 'great-granddaughter of Ruth Odom', 'My family always said the second kitchen was Ruth’s idea. It is good to see her name written down.');
voice(items.wages, 'A local historian', 'volunteer', 'The change of handwriting on page two matches the clerk who started in the autumn of 1893.');

const before = sql.length;
{
	const ids = Object.fromEntries(Object.entries(items).map(([name, one]) => [name, one.id]));
	sql.push(...rightsSql({ collection, items: ids, now }), ...gatheringsSql({ collection, circle, items: ids, now }));
}
if (TEST) {
	const note = (key, gathering, access, status, words) =>
		sql.push(`INSERT INTO gathering_note (id, gathering_id, kind, body, topic, said_by, access, status, who, due_on, created_at, updated_at) VALUES (${[`testnote${key}`, gathering, 'learned', words, words, words, access, status, words, words, now, now].map(q).join(', ')});`);
	note('group', 'demogathering0000001', 'group', 'kept', 'SENTINEL-TITLE-GROUPNOTE');
	note('stewards', 'demogathering0000001', 'stewards', 'kept', 'SENTINEL-TITLE-STEWARDNOTE');
	note('waiting', 'demogathering0000001', 'open', 'waiting', 'SENTINEL-TITLE-WAITINGNOTE');
	note('review', 'demogathering0000001', 'open', 'review', 'SENTINEL-TITLE-REVIEWNOTE');
	// Only the group may see this one, and the last one is still a draft.
	for (const [key, access, status] of [['circle', 'circle', 'published'], ['draft', 'public', 'draft']]) {
		sql.push(`INSERT INTO gathering (id, collection_id, slug, title, kind, date_text, date_sort, place, series, people_count, summary, body, access, circle_id, status, created_at, updated_at)
			VALUES (${[`testgathering${key}`, collection, `hidden-${key}`, 'SENTINEL-TITLE-GATHERING', 'meeting', '2026', 20260101, 'SENTINEL-TITLE-PLACE', 'SENTINEL-TITLE-SERIES', 4, 'SENTINEL-SUMMARY-GATHERING', 'SENTINEL-SUMMARY-BODY', access, circle, status, now, now].map(q).join(', ')});`);
		note(`in${key}`, `testgathering${key}`, 'open', 'kept', 'SENTINEL-TITLE-NOTEINSIDE');
	}
	// A hidden item on an open page, and private notes on whose a thing is.
	sql.push(`INSERT INTO gathering_item (gathering_id, item_id, sort) VALUES ('demogathering0000001', 'demoitem000000000090', 90), ('demogathering0000001', 'demoitem000000000091', 91);`);
	sql.push(`UPDATE item SET basis_note = 'SENTINEL-TITLE-BASISNOTE' WHERE collection_id = ${q(collection)};`);
	sql.push(`UPDATE permission SET owner = 'SENTINEL-TITLE-OWNER', contact = 'SENTINEL-TITLE-CONTACT', covers = 'SENTINEL-TITLE-COVERS', notes = 'SENTINEL-TITLE-NOTES' WHERE collection_id = ${q(collection)};`);
	sql.push(`INSERT INTO used_in (id, collection_id, item_id, title, status, created_at) VALUES ('testused', ${q(collection)}, ${q(items.strike.id)}, 'SENTINEL-TITLE-USED', 'review', ${now});`);
}
if (ADD_GATHERINGS) {
	sql.splice(0, before);
	blobs.length = 0;
}
if (ADD_ROUND_TWO) {
	const charter = sql.find((statement) => statement.startsWith('UPDATE collection SET'));
	sql.splice(0, roundTwo, charter);
	blobs.splice(0, blobs.length, ...blobs.filter((blob) => sql.some((statement) => statement.includes(blob.hash))));
}
if (REMOVE) {
	// A line that somebody has written in its place stays.
	sql.splice(0, sql.length, ...removalOf(collection), `DELETE FROM setting WHERE key = 'tagline' AND value = ${q(tagline)};`);
	blobs.length = 0;
}
console.log(`Writing ${sql.length} statements and ${blobs.length} files`);
if (archive) {
	await writeHere(archive, collection, sql, blobs);
	await archive.dispose();
} else {
	const file = join(dir, 'seed.sql');
	writeFileSync(file, sql.join('\n') + '\n');
	const bucket = process.env.R2_BUCKET;
	await writeOnline({ bucket, options, file, blobs });
}
rmSync(dir, { recursive: true, force: true });
console.log(REMOVE ? 'Harbor Street Mill is gone.' : 'Sample archive ready. It is fictional.');
