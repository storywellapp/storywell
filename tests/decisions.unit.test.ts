// Software that picks an answer: what it is asked, and what is done with what comes back.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideOwn, HelpError } from '../src/lib/server/helper-calls.ts';
import { askAboutColumn, askAboutPart, columnPlaces, mayFillIn, openColumns, placeColumn, PRIVATE_KINDS, privateWords, readColumnAnswer, readOwnAddress, readPartAnswer, sentences } from '../src/lib/shared/decisions.ts';
import { guessColumns, type OwnField } from '../src/lib/shared/import.ts';

const OWN: OwnField[] = [
	{ id: 'f1', label: 'Lender’s name', shown: 0, standard: 'lent_by' },
	{ id: 'f2', label: 'Barge number', shown: 1, standard: '' }
];
const columnsOf = (cells: Record<string, string>, own: OwnField[] = []) => guessColumns({ headings: Object.keys(cells), rows: [{ n: 2, cells: Object.values(cells) }], notes: [] }, own);

test('columns: only the ones the app could not place are asked about', () => {
	const columns = columnsOf({ Title: 'Mill', 'Obj Maker / Studio': 'J. Pell', 'Ht x W (cm)': '24 x 18', Medium: 'oil', last_sync: '' });
	assert.deepEqual(openColumns(columns).map((index) => columns[index].heading), ['Obj Maker / Studio', 'Ht x W (cm)']);
});

test('columns: values are in the question only when they were given', () => {
	const places = columnPlaces([]);
	assert.equal(askAboutColumn({ heading: 'Sitter\u202e\n name', samples: [] }, places).state, 'Spreadsheet column "Sitter name".');
	assert.equal(askAboutColumn({ heading: 'Sitter', samples: ['a', 'b', 'c', 'd'] }, places).state, 'Spreadsheet column "Sitter". Values: a; b; c');
	const labels = places.map((place) => place.label);
	assert.equal(new Set(labels).size, labels.length, 'no two places share a name, so an answer means one of them');
	assert.ok(!places.some((place) => place.key === 'accession'), 'Storywell’s own number is never suggested');
	const mine = columnPlaces(OWN);
	assert.equal(mine.find((place) => place.label === 'Barge number')?.key, 'field:f2');
	assert.ok(mine.some((place) => place.key === 'field:f1') && !mine.some((place) => place.key === 'standard:lent_by'), 'a field that is switched on is used again');
});

test('columns: an answer that was not one of the choices is no answer', () => {
	const places = columnPlaces([]);
	assert.deepEqual(readColumnAnswer({ q: { choice: 'Size', confidence: 0.9 } }, places), { key: 'standard:dimensions', sure: 0.9 });
	for (const q of [undefined, {}, { choice: 'Delete everything', confidence: 1 }, { choice: 'Size' }, { choice: 'Size', confidence: 7 }, { choice: 'Size', confidence: '1' }, { choice: 'Size', confidence: 0.29 }]) assert.equal(readColumnAnswer({ q }, places), null);
});

test('columns: what may be filled in before a person has looked', () => {
	const columns = columnsOf({ Title: 'Mill', 'Obj Maker / Studio': 'J. Pell', 'Contact person': 'Ruth', 'Zeta code': '9' });
	const may = (index: number, key: string, sure = 0.9) => mayFillIn(columns, index, { key, sure }, OWN);
	assert.equal(may(1, 'creator'), true);
	assert.equal(may(1, 'creator', 0.8), true);
	assert.equal(may(1, 'creator', 0.79), false, 'below 80% it is only offered');
	assert.equal(may(1, 'title'), false, 'another column is there already');
	assert.equal(may(3, 'skip', 1), false, 'nothing is left out without a person');
	assert.equal(may(2, 'creator', 1), false, 'what was kept for stewards is not opened to visitors');
	assert.equal(may(2, 'field:f1', 1), true, 'a field only stewards see is fine');
	const next = placeColumn(columns[1], 'standard:medium', []);
	assert.deepEqual([next.target, next.standard, next.useStandard, next.newShown], ['new', 'medium', true, false]);
	assert.equal(placeColumn(columns[1], 'standard:lent_by', OWN).target, 'field:f1');
});

test('private details: every question has to be answered', () => {
	const answers = Object.fromEntries(PRIVATE_KINDS.map(({ key }) => [key, { noul: 0.01 }]));
	assert.deepEqual(readPartAnswer(answers), []);
	assert.deepEqual(readPartAnswer({ ...answers, health: { noul: 0.6 }, contact: { noul: 0.9 } }), ['contact', 'health']);
	const { grave, ...missing } = answers;
	assert.equal(readPartAnswer(missing), null, 'a missing answer is not a no');
	assert.equal(readPartAnswer({ ...answers, grave: { noul: 'no' } }), null);
	assert.equal(Object.keys(askAboutPart('x').questions).length, 7);
	assert.equal(privateWords(['contact', 'health']), 'an address, a phone number or an email address; and someone’s health');
});

test('private details: a text is read sentence by sentence, and none of it is lost', () => {
	assert.deepEqual(sentences('He is in Mrs. Dunn’s class this year, and he walks home by himself. Call Denise Avery at 555-0142 after six, please.'), [
		'He is in Mrs. Dunn’s class this year, and he walks home by himself.',
		'Call Denise Avery at 555-0142 after six, please.'
	]);
	assert.deepEqual(sentences('Yes. No. She has been ill since the spring, and nobody was told about it.'), ['Yes. No. She has been ill since the spring, and nobody was told about it.']);
	assert.deepEqual(sentences(' \n--\n'), []);
	const long = 'word '.repeat(1000).trim();
	assert.ok(sentences(long).every((part) => part.length <= 500));
	assert.equal(sentences(long).join(' '), long);
	const mixed = 'One line without an end\nAnother line. Then “a quote.” And a last, much longer sentence that stands by itself here';
	assert.equal(sentences(mixed).join(' '), mixed.replace('\n', ' '));
});

test('a computer of their own: an address on the internet is turned down', () => {
	const address = (value: string) => ('address' in readOwnAddress(value) ? (readOwnAddress(value) as { address: string }).address : null);
	assert.equal(address('http://localhost:8081/'), 'http://localhost:8081');
	assert.equal(address('localhost:8081/v1/systemone'), 'http://localhost:8081');
	for (const near of ['192.168.1.20:8081', '10.0.0.4', '172.20.0.2', '100.67.1.2', '[::1]:8081', 'http://mini.local:8081', 'http://host.docker.internal:8081', 'http://llama:8081']) assert.ok(address(near), near);
	for (const far of ['', 'https://api.example.com', '8.8.8.8', '172.32.0.1', '169.254.169.254', '100.128.0.1', 'http://localhost.example.com', 'http://user:pass@localhost', '[2606:4700::1]', 'http://192.168.1.20.example.com', 'ftp://localhost']) assert.equal(address(far), null, far);
});

test('a computer of their own: a bad answer is named, and a redirect is not followed', async () => {
	const answer = (body: unknown, status = 200) => (async (url: string, init: RequestInit) => {
		assert.equal(url, 'http://localhost:8081/v1/systemone');
		assert.equal(init.redirect, 'manual');
		return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
	const ask = askAboutPart('x');
	assert.deepEqual(await decideOwn('http://localhost:8081', ask, answer({ model: 'd3', answers: { a: 1 } })), { model: 'd3', answers: { a: 1 } });
	const trouble = async (fetcher: typeof fetch) => decideOwn('http://localhost:8081', ask, fetcher).then(() => 'none', (error) => (error instanceof HelpError ? error.trouble : String(error)));
	assert.equal(await trouble(answer({ error: { message: 'input (1441 tokens) is too large to process. increase the physical batch size' } }, 400)), 'room');
	assert.equal(await trouble(answer({ error: {} }, 501)), 'model');
	assert.equal(await trouble(answer('404 page not found', 404)), 'model');
	assert.equal(await trouble(answer({ error: { message: 'Loading model' } }, 503)), 'busy');
	assert.equal(await trouble(answer('', 302)), 'address');
	assert.equal(await trouble(answer('hello')), 'strange');
	assert.equal(await trouble(answer({ choices: [] })), 'strange');
	assert.equal(await trouble((async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch), 'busy');
});
