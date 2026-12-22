import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chooseCut, covers, isSilent, linesFrom, mergeRanges, openStretches, overlaps, PRIVATE_MARGIN_MS, RATE, toWav, wavLength } from '../src/lib/shared/draft.ts';
import { heardTo, joinLines, lineAt, speakers, splitLine } from '../src/lib/shared/lines.ts';
import { openSound, type Bytes } from '../src/lib/shared/sound.ts';
import { hours, standing, totals, type InterviewFacts } from '../src/lib/shared/standing.ts';
import { interviewsCsv, type InterviewListRow } from '../src/lib/server/interview-list.ts';

const tone = (seconds: number, level = 0.2) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => Math.sin(i / 7) * level);
const from = (data: Uint8Array): Bytes => ({ size: data.length, read: async (a, b) => data.subarray(a, Math.min(b, data.length)) });

test('ranges merge, cover and overlap', () => {
	assert.deepEqual(mergeRanges([[5, 9], [1, 3], [2, 6], [20, 20]]), [[1, 9]]);
	assert.ok(covers([[0, 5], [5, 10]], [[2, 8]]));
	assert.ok(!covers([[0, 5], [6, 10]], [[2, 8]]));
	assert.ok(covers([], []));
	assert.ok(overlaps([[10, 20]], 19, 30));
	assert.ok(!overlaps([[10, 20]], 20, 30), 'touching is not overlapping');
});

test('private stretches are cut out, with a margin, and never sent', () => {
	const skip: [number, number][] = [[60000, 70000], [68000, 90000]];
	const open = openStretches(0, 200000, skip);
	assert.deepEqual(open, [[0, 60000 - PRIVATE_MARGIN_MS], [90000 + PRIVATE_MARGIN_MS, 200000]]);
	for (const [a, b] of open) assert.ok(!overlaps(skip, a, b));
	assert.deepEqual(openStretches(65000, 100000, skip), [[90250, 100000]], 'carrying on from inside a private stretch begins after it');
	assert.deepEqual(openStretches(0, 100, [[0, 100]]), []);
	assert.deepEqual(openStretches(200000, 200000, []), []);
});

test('a long recording is cut at its quietest moment', () => {
	const sound = tone(60);
	sound.fill(0, Math.round(41.2 * RATE), Math.round(41.8 * RATE));
	const cut = chooseCut(sound) / RATE;
	assert.ok(cut > 41.2 && cut < 41.8, `cut at ${cut}`);
	const short = tone(12.3456);
	assert.equal(chooseCut(short), Math.floor(short.length / 16) * 16, 'a short piece is kept whole');
	assert.equal(chooseCut(tone(60)) % 16, 0, 'every cut is a whole number of milliseconds');
	const loud = chooseCut(tone(60)) / RATE;
	assert.ok(loud >= 30 && loud <= 58, 'with no quiet moment it still ends in range');
});

test('cutting a two hour recording piece by piece neither drifts nor loses time', () => {
	const length = 7200123;
	const skip: [number, number][] = [[1800000, 1860000]];
	let sent = 0;
	let last = 0;
	for (const [a, b] of openStretches(0, length, skip)) {
		let at = a;
		while (b - at >= 400) {
			const available = Math.min(b, at + 60000) - at;
			const cut = chooseCut(tone(available / 1000));
			const until = at + cut / 16;
			assert.ok(Number.isInteger(until) && until > at && until - at <= 60000);
			assert.ok(at >= last && !overlaps(skip, at, until));
			sent += until - at;
			last = until;
			at = until;
		}
	}
	const skipped = 60000 + 2 * PRIVATE_MARGIN_MS;
	assert.ok(Math.abs(sent - (length - skipped)) < 2, `${sent} of ${length - skipped}`);
	assert.ok(length - last < 2);
});

test('silence is recognised and a WAV says how long it is', () => {
	assert.ok(isSilent(new Float32Array(RATE)));
	const quiet = new Float32Array(RATE * 10);
	quiet.set(tone(0.3, 0.02), RATE * 5);
	assert.ok(!isSilent(quiet), 'one quiet word is not silence');
	assert.equal(wavLength(toWav(tone(2.5))), 2500);
	assert.equal(wavLength(new ArrayBuffer(100)), null);
	const cutOff = toWav(tone(1)).slice(0, 5000);
	assert.equal(wavLength(cutOff), null, 'a piece that lost its end is refused');
});

test('words come back with times counted from the start of the recording', () => {
	const word = (text: string, start: number, end: number) => ({ word: ` ${text}`, start, end });
	const lines = linesFrom(
		{
			segments: [
				{ start: 0, end: 6, text: ' We lived with Mr. Hall. It was', words: [word('We', 0.5, 0.8), word('lived', 0.8, 1.2), word('with', 1.2, 1.4), word('Mr.', 1.4, 1.9), word('Hall.', 1.9, 2.6), word('It', 3, 3.2), word('was', 3.2, 3.5)] },
				{ start: 6, end: 9, text: ' cold.', words: [word('cold.', 3.6, 4.4)] },
				{ start: 10, end: 50, text: ' Thank you.', no_speech_prob: 0.95, avg_logprob: -1.6, words: [word('Thank', 10, 11)] }
			]
		},
		600000,
		640000
	);
	assert.deepEqual(lines, [
		{ start_ms: 600500, end_ms: 602600, speaker: '', body: 'We lived with Mr. Hall.' },
		{ start_ms: 603000, end_ms: 604400, speaker: '', body: 'It was cold.' }
	]);
	const outside = linesFrom({ segments: [{ start: -2, end: 99, text: 'Far off' }] }, 1000, 5000);
	assert.deepEqual([outside[0].start_ms, outside[0].end_ms], [1000, 5000], 'no time falls outside the piece');
	assert.equal(linesFrom({ text: ' Only text. ' }, 0, 3000)[0].body, 'Only text.');
	assert.deepEqual(linesFrom({}, 0, 3000), []);
	const pause = linesFrom({ segments: [{ text: 'a b', words: [word('Well', 0, 1), word('yes', 4, 5)] }] }, 0, 9000);
	assert.deepEqual(pause.map((line) => line.body), ['Well', 'yes'], 'a long pause starts a new line');
});

test('lines split, join and keep what was private', () => {
	const line = { id: 'a', start_ms: 1000, end_ms: 5000, speaker: 'Lena', body: 'one two three four', restricted: true };
	const parts = splitLine(line, 8, 'b')!;
	assert.deepEqual(parts.map((part) => [part.id, part.body, part.speaker, part.restricted]), [['a', 'one two', 'Lena', true], ['b', 'three four', 'Lena', true]]);
	assert.equal(parts[0].end_ms, parts[1].start_ms);
	assert.equal(splitLine(line, 0), null);
	const joined = joinLines({ ...parts[0], restricted: false }, parts[1]);
	assert.deepEqual([joined.id, joined.body, joined.start_ms, joined.end_ms, joined.restricted], ['a', 'one two three four', 1000, 5000, true]);
	assert.equal(lineAt([{ start_ms: 0 }, { start_ms: 10 }, { start_ms: 20 }], 15), 1);
	assert.equal(lineAt([{ start_ms: 5 }], 1), -1);
	assert.deepEqual(speakers([{ speaker: 'B' }, { speaker: '' }, { speaker: 'B' }]), [{ name: 'B', lines: 2 }, { name: '', lines: 1 }]);
});

test('"checked up to" moves only when listening carries on from there', () => {
	const lines = [{ start_ms: 0 }, { start_ms: 5000 }, { start_ms: 30000 }];
	assert.equal(heardTo(0, 0, 250, lines), 250);
	assert.equal(heardTo(4000, 4100, 4400, lines), 4400);
	assert.equal(heardTo(4000, 60000, 60300, lines), 4000, 'jumping ahead does not count');
	assert.equal(heardTo(8000, 1000, 1300, lines), 8000, 'and going back loses nothing');
	assert.equal(heardTo(8000, 29500, 29800, lines), 29800, 'skipping a silence is not skipping words');
});

test('finds its way around an M4A recording', async () => {
	const data = new Uint8Array(readFileSync(new URL('../scripts/fixtures/sample-interview.m4a', import.meta.url)));
	const sound = (await openSound(from(data)))!;
	assert.equal(sound.kind, 'aac');
	const sample = JSON.parse(readFileSync(new URL('../scripts/fixtures/sample-interview.json', import.meta.url), 'utf8'));
	assert.ok(sound.duration_ms >= sample.cues.at(-1).end_ms - 500, `${sound.duration_ms}`);
	const stretch = await sound.slice(20000, 30000);
	assert.ok(stretch.start_ms <= 20000 && stretch.start_ms > 19700, 'it begins just before what was asked for');
	assert.ok(stretch.start_ms + stretch.length_ms! >= 30000);
	// Every frame is a whole ADTS frame: a marker, then exactly the length it gives.
	let at = 0;
	let frames = 0;
	while (at < stretch.data.length) {
		assert.equal(stretch.data[at], 0xff);
		assert.equal(stretch.data[at + 1], 0xf1);
		at += ((stretch.data[at + 3] & 3) << 11) | (stretch.data[at + 4] << 3) | (stretch.data[at + 5] >> 5);
		frames++;
	}
	assert.equal(at, stretch.data.length);
	assert.ok(frames > 100);
});

test('reads a stretch of a WAV without reading the rest', async () => {
	const whole = new Uint8Array(toWav(tone(100)));
	let read = 0;
	const sound = (await openSound({ size: whole.length, read: async (a, b) => ((read += b - a), whole.subarray(a, b)) }))!;
	assert.equal(sound.duration_ms, 100000);
	const stretch = await sound.slice(50000, 52000);
	assert.equal(wavLength(stretch.data.slice().buffer), 2000);
	assert.equal(stretch.start_ms, 50000);
	assert.deepEqual(stretch.data.slice(44, 60), whole.slice(44 + 50000 * 32, 60 + 50000 * 32));
	assert.ok(read < 70000, `${read} bytes read`);
	assert.equal(await openSound(from(new Uint8Array(64))), null, 'anything else is left to the browser');
});

test('finds the clusters in what a browser records', async () => {
	const id = (hex: string) => [...Buffer.from(hex, 'hex')];
	const sized = (hex: string, body: number[]) => [...id(hex), 0x40 | (body.length >> 8), body.length & 255, ...body];
	const block = (rel: number) => sized('a3', [0x81, rel >> 8, rel & 255, 0x80, 1, 2, 3]);
	const cluster = (ms: number) => [...id('1f43b675'), 0x01, 255, 255, 255, 255, 255, 255, 255, ...sized('e7', [(ms >> 16) & 255, (ms >> 8) & 255, ms & 255]), ...block(0), ...block(60), ...block(4000)];
	const head = [...sized('1a45dfa3', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), ...id('18538067'), 0x01, 255, 255, 255, 255, 255, 255, 255, ...sized('1549a966', sized('2ad7b1', [0x0f, 0x42, 0x40])), ...sized('1654ae6b', [9, 9])];
	const data = new Uint8Array([...head, ...cluster(0), ...cluster(5000), ...cluster(10000), ...cluster(70000)]);
	const sound = (await openSound(from(data)))!;
	assert.equal(sound.kind, 'webm');
	assert.equal(sound.duration_ms, 74020);
	const stretch = await sound.slice(6000, 9000);
	assert.equal(stretch.start_ms, 5000);
	assert.deepEqual([...stretch.data], [...head, ...cluster(5000)]);
});

const facts = (over: Partial<InterviewFacts> = {}): InterviewFacts => ({
	narrator: 'Lena',
	status: 'draft',
	review: 'not_sent',
	has_recording: true,
	duration_ms: 3600000,
	lines: 0,
	text_source: '',
	text_checked_at: null,
	text_checked_ms: null,
	text_drafted_ms: null,
	...over
});

test('each interview says what it is waiting for, and on whom', () => {
	const next = (over: Partial<InterviewFacts>) => {
		const now = standing(facts(over));
		return [now.waiting, now.next];
	};
	const words = { lines: 9, text_source: 'typed' };
	assert.deepEqual(next({}), ['stewards', 'Write a transcript']);
	assert.deepEqual(next({ lines: 4, text_source: 'machine', text_drafted_ms: 60000 }), ['stewards', 'Carry on with the draft transcript']);
	assert.deepEqual(next({ lines: 90, text_source: 'machine', text_drafted_ms: 3600000 }), ['stewards', 'Check the draft transcript']);
	assert.deepEqual(next({ ...words, text_checked_at: 1 }), ['stewards', 'Send it to the narrator']);
	assert.deepEqual(next({ ...words, review: 'sent' })[0], 'narrator');
	assert.deepEqual(next({ ...words, review: 'changes' })[1], 'Make the changes the narrator asked for');
	assert.deepEqual(next({ ...words, review: 'approved' })[1], 'Send it for review');
	assert.deepEqual(next({ ...words, review: 'approved', status: 'review' })[0], 'second');
	assert.deepEqual(next({ ...words, review: 'approved', status: 'published' }), ['nobody', 'Done']);
	assert.deepEqual(next({ ...words, review: 'withdrawn', status: 'withdrawn' }), ['nobody', 'Withdrawn']);
});

test('totals count each interview once, and withdrawn ones only as withdrawn', () => {
	const list = [
		facts({ lines: 3, text_source: 'typed', review: 'approved', status: 'published', text_checked_at: 1 }),
		facts({ lines: 3, text_source: 'machine', text_drafted_ms: 3600000 }),
		facts({ duration_ms: null }),
		facts({ status: 'withdrawn', review: 'withdrawn', lines: 3 })
	];
	assert.deepEqual(totals(list), { interviews: 3, recorded_ms: 7200000, unknown: 1, transcribed: 1, drafts: 1, checked: 1, approved: 1, published: 1, withdrawn: 1 });
	assert.equal(hours(5400000), '1.5');
	const rows = list.map((row, i) => ({ ...row, narrator: `Narrator${i}`, id: `${i}`, accession: `T-${i}`, interviewer: '=cmd()', recorded_on: '', consent_method: '', published_at: 0 }) as InterviewListRow);
	const named = interviewsCsv(rows, true);
	assert.match(named, /Narrator0/);
	assert.match(named, /"'=cmd\(\)"/, 'nothing runs as a formula');
	assert.doesNotMatch(named, /Narrator3/, 'someone who withdrew is not named');
	assert.match(named, /"Hours recorded","2.0"/);
	assert.doesNotMatch(interviewsCsv(rows, false), /Narrator\d/);
});
