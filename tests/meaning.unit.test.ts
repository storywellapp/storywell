// Search by meaning: the arithmetic, and what may never happen on the way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANONYMOUS } from '../src/lib/server/access.ts';
import { DAILY_TEXTS, progress, readSome, searchMeaning, turnOn } from '../src/lib/server/meaning.ts';
import { asText, closeness, codeOf, fromHex, putInOrder, toBytes, toHex } from '../src/lib/shared/meaning.ts';
import { database } from './support/d1.mjs';
import { embed, numbersOf } from './support/speech/meaning.mjs';

const noise = (seed: number) => Array.from({ length: 256 }, (_, i) => Math.sin(seed * 997 + i * (seed + 3)));

test('meaning: one byte a number keeps the direction, and nonsense is refused', () => {
	const [a, b] = [noise(1), noise(2)];
	const exact = a.reduce((sum, n, i) => sum + n * b[i], 0) / Math.sqrt(a.reduce((sum, n) => sum + n * n, 0) * b.reduce((sum, n) => sum + n * n, 0));
	assert.ok(Math.abs(closeness(toBytes(a), toBytes(b)) - exact) < 0.01);
	assert.ok(closeness(toBytes(a), toBytes(a)) > 0.999);
	assert.deepEqual(fromHex(toHex(toBytes(a))), toBytes(a));
	for (const bad of [[], [1, 2, 3], new Array(256).fill(0), new Array(256).fill(NaN)]) assert.throws(() => toBytes(bad));
	assert.equal(asText('  ', 'Words'), 'title: none | text: Words');
	assert.equal(asText('A', 'x'.repeat(9000)).length, 'title: A | text: '.length + 3000);
});

test('meaning: the quick order is the same as counting every bit', () => {
	const rows = Array.from({ length: 1500 }, (_, i) => ({ id: i * 70_000 + 1, code: codeOf(toBytes(noise(i + 5))) }));
	const pack = (some: typeof rows) => some.map((row) => row.id.toString(16).padStart(8, '0') + row.code).join('');
	const question = toBytes(noise(77));
	const asked = codeOf(question);
	const bits = (code: string) => [...code].reduce((sum, letter, i) => sum + (parseInt(letter, 16) ^ parseInt(asked[i], 16)).toString(2).replaceAll('0', '').length, 0);
	const slow = rows.map((row) => ({ id: row.id, apart: bits(row.code) })).sort((a, b) => a.apart - b.apart || a.id - b.id);
	const order = putInOrder([pack(rows.slice(0, 1024)), '', pack(rows.slice(1024))], question);
	assert.deepEqual([...order.ids], slow.map((row) => row.id));
	assert.ok(Math.abs(order.usual - slow.reduce((sum, row) => sum + row.apart, 0) / 1500) < 1e-9);
	assert.equal(putInOrder([], question).ids.length, 0);
});

function archive(answer: (input: { input?: string[]; messages?: unknown[] }) => unknown = embed) {
	const { db, add, sqlite } = database();
	const asked: { input?: string[]; messages?: unknown[] }[] = [];
	const env = {
		DB: db,
		FILES: { get: async () => ({ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) },
		AI: {
			run: async (_: string, input: { input?: string[]; messages?: unknown[] }) => {
				asked.push(input);
				return answer(input);
			}
		}
	} as unknown as Env;
	add('collection', { id: 'c', slug: 'c', title: 'C', prefix: 'C' });
	let count = 0;
	const item = (id: string, more: object = {}) => add('item', { id, collection_id: 'c', accession: `C-${++count}`, title: id, kind: 'photograph', status: 'published', record_access: 'public', file_access: 'public', ...more });
	const on = () => turnOn(env, { ...ANONYMOUS, name: 'Owner' });
	const kept = () => (sqlite.prepare('SELECT item_id, scope FROM meaning ORDER BY item_id, scope').all() as { item_id: string; scope: string }[]).map((row) => `${row.item_id} ${row.scope}`);
	const todo = () => (sqlite.prepare('SELECT COUNT(*) AS n FROM meaning_todo').get() as { n: number }).n;
	return { env, db, add, sqlite, item, on, kept, todo, asked };
}

test('meaning: words that change while they are being read are not kept', async () => {
	const { env, sqlite, item, on, kept, todo } = archive((input) => {
		// Somebody closes the record at the very moment the model is reading it.
		if (input.input?.[0].includes('BEFOREHAND')) sqlite.exec("UPDATE item SET summary = 'afterwards' WHERE id = 'a'");
		return embed(input as Parameters<typeof embed>[0]);
	});
	item('a', { summary: 'BEFOREHAND' });
	await on();
	await readSome(env, { steps: 2 });
	assert.deepEqual(kept(), [], 'the old words left nothing');
	assert.ok(todo() > 0, 'and the item waits to be read again');
	await readSome(env, { steps: 9 });
	assert.deepEqual(kept(), ['a record']);
});

test('meaning: only what is open, and nobody said no to, goes to Cloudflare', async () => {
	const { env, item, add, on, kept, asked } = archive();
	add('blob', { sha256: 'f'.repeat(64), size: 3, mime: 'image/webp' });
	item('bare');
	add('file', { id: 'thumb', item_id: 'bare', sha256: 'f'.repeat(64), name: 't.webp', role: 'thumb' });
	const { sqlite } = { sqlite: (env.DB as unknown as { prepare: (sql: string) => { run: () => Promise<unknown> } }) };
	await sqlite.prepare("UPDATE item SET thumb_file_id = 'thumb' WHERE id = 'bare'").run();
	item('open', { summary: 'OPENWORDS' });
	item('draft', { summary: 'DRAFTWORDS', status: 'draft' });
	item('circle', { summary: 'CIRCLEWORDS', record_access: 'circle' });
	item('sealed', { summary: 'SEALEDRECORD', sealed_until: Date.now() + 1e9 });
	add('file', { id: 'page', item_id: 'sealed', sha256: 'f'.repeat(64), name: 'p.pdf', role: 'original' });
	add('passage', { id: 'p', item_id: 'sealed', file_id: 'page', page: 1, body: 'SEALEDPAGE' });
	add('deposit', { id: 'd', collection_id: 'c' });
	item('given', { summary: 'GIVENWORDS', deposit_id: 'd', ai_allowed: 0 });
	item('talk', { summary: 'TALKWORDS' });
	add('interview', { item_id: 'talk', terms: '{}' });
	await on();
	await readSome(env, { steps: 20 });
	assert.deepEqual(kept(), ['bare picture', 'bare record', 'open record', 'sealed record']);
	const sent = JSON.stringify(asked);
	assert.doesNotMatch(sent, /DRAFTWORDS|CIRCLEWORDS|SEALEDPAGE|GIVENWORDS|TALKWORDS/);
	assert.match(sent, /data:image\/webp;base64,AQID/, 'a photograph without words goes as a picture');
	const found = await searchMeaning(env, ANONYMOUS, 'inundation');
	assert.deepEqual(found.map((hit) => [hit.title, hit.scope]), [['bare', 'picture']], 'and is found by what is in it');
	assert.equal((await progress(env)).read, (await progress(env)).of);
});

test('meaning: hidden records never crowd out the ones a visitor may see', async () => {
	const { env, item, on } = archive();
	// The way it is on a computer of one's own, where closed records are read too.
	const here = { ...env, AI: undefined, MEANING: { state: () => ({ ready: true, got: 1, of: 1, problem: '' }), fetch() {}, read: async (words: string[]) => words.map(numbersOf), forget: async () => {} } } as unknown as Env;
	for (let i = 0; i < 450; i++) item(`hidden${String(i).padStart(3, '0')}`, { summary: 'laundry', record_access: 'stewards', file_access: 'stewards' });
	item('visible', { summary: 'Shirt ironers at the plant' });
	await turnOn(here, ANONYMOUS);
	await readSome(here, { steps: 100 });
	assert.deepEqual((await searchMeaning(here, ANONYMOUS, 'starch')).map((hit) => hit.title), ['visible']);
	assert.equal((await searchMeaning(here, { ...ANONYMOUS, memberId: 'm', steward: ['c'] }, 'starch', { limit: 30 })).length, 30);
	assert.equal(on.length, 0);
});

test('meaning: one text that fails does not hold up the others, and a used-up allowance waits', async () => {
	let full = false;
	const { env, db, item, on, kept } = archive((input) => {
		if (full) throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
		if (input.input?.some((text) => text.includes('POISON'))) throw new Error('5006: bad input');
		return embed(input as Parameters<typeof embed>[0]);
	});
	for (const id of ['a', 'b', 'c']) item(id, { summary: id === 'b' ? 'POISON' : 'laundry' });
	await on();
	for (let i = 0; i < 12; i++) await readSome(env, { steps: 9 });
	assert.deepEqual(kept(), ['a record', 'c record']);
	assert.deepEqual([(await progress(env)).read, (await progress(env)).of], [2, 3]);
	full = true;
	item('d', { summary: 'flood' });
	assert.equal((await readSome(env, { steps: 9 })).more, false);
	assert.equal((await progress(env)).trouble, 'used_up');
	assert.deepEqual(await searchMeaning(env, ANONYMOUS, 'starch'), [], 'and a search simply shows its words');
	full = false;
	await db.prepare("UPDATE setting SET value = ? WHERE key = 'meaning_day'").bind(`${new Date().toISOString().slice(0, 10)} ${DAILY_TEXTS}`).run();
	await readSome(env, { steps: 9 });
	assert.equal((await progress(env)).trouble, 'today');
	assert.ok(!kept().includes('d record'));
});

test('meaning: an archive that moved is read again from the start', async () => {
	const { env, sqlite, item, on, kept } = archive();
	item('a', { summary: 'laundry' });
	await on();
	await readSome(env, { steps: 9 });
	sqlite.exec("UPDATE setting SET value = 'embeddinggemma-2/256/here' WHERE key = 'meaning'; UPDATE meaning SET code = 'old'");
	await readSome(env, { steps: 9 });
	assert.deepEqual(kept(), ['a record']);
	assert.notEqual((sqlite.prepare('SELECT code FROM meaning').get() as { code: string }).code, 'old');
});
