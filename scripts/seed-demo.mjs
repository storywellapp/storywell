#!/usr/bin/env node
// Fills a local Storywell with a sample archive so you can see how it looks.
// Everything here is invented: the mill, the town, the people and the records.
//
//   npm run seed           sample data in your local database
//   npm run seed -- --test adds marked restricted items for the leak tests

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getPlatformProxy } from 'wrangler';

const TEST = process.argv.includes('--test');
const REMOTE = process.argv.includes('--remote');
const options = process.env.WRANGLER_ARGS?.split(' ').filter(Boolean) ?? [];
const option = (name) => options[options.indexOf(name) + 1];
const dir = mkdtempSync(join(tmpdir(), 'storywell-seed-'));

const now = Date.now();
const sha = (data) => createHash('sha256').update(data).digest('hex');
const q = (value) => (value === null || value === undefined ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`);
let counter = 0;
const id = (prefix) => `${prefix}${String(++counter).padStart(6, '0')}demo`;

// A very small PDF writer, so the sample needs no other tools.
function pdf(pages, { font = 'Times-Roman', size = 11, leading = 15, ruled = false } = {}) {
	const esc = (text) => text.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
	const objects = [];
	const add = (body) => objects.push(body) && objects.length;
	const catalog = add('');
	const tree = add('');
	const face = add(`<< /Type /Font /Subtype /Type1 /BaseFont /${font} >>`);
	const kids = [];
	for (const lines of pages) {
		let stream = '';
		if (ruled) {
			stream += '0.75 0.8 0.86 RG 0.5 w\n';
			for (let y = 740; y > 60; y -= leading) stream += `50 ${y - 3} m 562 ${y - 3} l S\n`;
			stream += '0.75 0.3 0.25 RG 0.7 w\n110 770 m 110 40 l S\n';
		}
		stream += `BT /F1 ${size} Tf ${leading} TL 60 740 Td\n`;
		for (const line of lines) stream += `(${esc(line)}) Tj T*\n`;
		stream += 'ET\n';
		const content = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}endstream`);
		kids.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R /Resources << /Font << /F1 ${face} 0 R >> >> >>`));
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
	const result = spawnSync('pdftoppm', ['-png', '-r', '50', '-singlefile', path, `${path}-thumb`]);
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

// Locally, talk to the same storage `wrangler dev` uses. Remotely, use the wrangler command.
const proxy = REMOTE
	? null
	: await getPlatformProxy({
			configPath: options.includes('--config') ? option('--config') : 'wrangler.jsonc',
			persist: { path: options.includes('--persist-to') ? `${option('--persist-to')}/v3` : '.wrangler/state/v3' }
		});

const firstMember = 'SELECT id FROM member ORDER BY created_at LIMIT 1';
const steward = REMOTE
	? JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--json', '--command', firstMember, ...options], { encoding: 'utf8' }))[0]?.results?.[0]?.id ?? null
	: ((await proxy.env.DB.prepare(firstMember).first())?.id ?? null);

const collection = 'democollection000001';
sql.push(`INSERT OR REPLACE INTO setting (key, value) VALUES ('tagline', 'A sample archive. The mill, the town and everyone in these records are invented.');`);
sql.push(`INSERT INTO collection (id, slug, prefix, title, summary, statement, language_note, created_at, next_number) VALUES (
	${q(collection)}, 'harbor-street-mill', 'HS', 'Harbor Street Mill',
	'Records of the workers and families of a cotton mill in Alder Falls, 1889 to 1931. This collection is fictional.',
	${q('This sample collection shows how a community archive can look. Harbor Street Mill and the town of Alder Falls do not exist.\n\nThe records were written for this demonstration. Stewards of a real collection would say here who they are, how the collection came together, and what they hope it does.')},
	${q('Records from this period can use language that is harmful today. We keep the original wording in the “title as found” field for accuracy, and describe items in respectful terms.')},
	${now}, 100);`);
if (steward) sql.push(`INSERT OR IGNORE INTO collection_role (collection_id, member_id, role, added_at) VALUES (${q(collection)}, ${q(steward)}, 'steward', ${now});`);

const circle = 'democircle0000000001';
sql.push(`INSERT INTO circle (id, collection_id, name, description, created_at) VALUES (${q(circle)}, ${q(collection)}, 'Families', 'Descendants of mill workers', ${now});`);

function item(number, fields) {
	const itemId = `demoitem${String(number).padStart(12, '0')}`;
	const accession = `HS-${String(number).padStart(4, '0')}`;
	const { pages, ruled, font, title, subjects = [], recordAccess = 'public', fileAccess = 'public', circles = false, status = 'published', ...rest } = fields;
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
		const data = pdf(pages, { ruled, font });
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

const ledger = (year, rows) => [`Harbor Street Mill. Wage book, ${year}.`, '', 'Name                     Room        Weeks    Paid', '', ...rows];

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
		ruled: true,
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
		withdrawn_at: now,
		published_at: now - 1000,
		tombstone: 'Withdrawn at a family’s request.'
	});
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

console.log(`Writing ${sql.length} statements and ${blobs.length} files`);
if (proxy) {
	for (const statement of sql) await proxy.env.DB.prepare(statement).run();
	for (const blob of blobs) {
		await proxy.env.FILES.put(`blobs/${blob.hash.slice(0, 2)}/${blob.hash}`, readFileSync(blob.path), {
			httpMetadata: { contentType: blob.mime }
		});
	}
	await proxy.dispose();
} else {
	const file = join(dir, 'seed.sql');
	writeFileSync(file, sql.join('\n') + '\n');
	execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--file', file, ...options], { stdio: ['ignore', 'ignore', 'inherit'] });
	const bucket = process.env.R2_BUCKET;
	if (!bucket) throw new Error('Set R2_BUCKET to your bucket name to seed a remote archive.');
	for (const blob of blobs) {
		execFileSync(
			'npx',
			['wrangler', 'r2', 'object', 'put', `${bucket}/blobs/${blob.hash.slice(0, 2)}/${blob.hash}`, '--file', blob.path, '--content-type', blob.mime, '--remote', ...options],
			{ stdio: ['ignore', 'ignore', 'inherit'] }
		);
	}
}
rmSync(dir, { recursive: true, force: true });
console.log('Sample archive ready. It is fictional.');
