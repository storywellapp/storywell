// Makes the fictional sample interview used by the demo seed and the website,
// with computer-made voices from ElevenLabs (their v4 model). Run it only to
// change the sample: the results are committed in scripts/fixtures, so seeding
// works on any computer and costs nothing.
//
//   ELEVENLABS_API_KEY=... node scripts/make-sample-interview.mjs [seed]
//   ELEVENLABS_API_KEY=... node scripts/make-sample-interview.mjs --interviewer [seed]
//
// The second one makes only the interviewer's lines again and leaves the
// narrator's as they are in the committed recording.
//
// Nobody was recorded for this. The two voices are from ElevenLabs' own library.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SAM = 'Sam Ortiz';
const LENA = 'Lena Sayles';
const VOICES = { [SAM]: 'XlDdozLmuTofIxK4BjPD', [LENA]: 'MHPwHxLx0nmGIb5Jnbly' };
/** Who speaks, the words as they stand in the transcript, how they are said, and whether Lena kept them private. */
const LINES = [
	[SAM, 'This is Sam Ortiz, with Lena Sayles, at Bethel Church hall in Alder Falls. Lena, do you agree to this interview being recorded and kept in the Harbor Street Mill archive?', '[quiet, friendly, unhurried]'],
	[LENA, 'Yes. I agree.'],
	[SAM, 'Tell me about your grandfather.', '[gently, with interest]'],
	[LENA, 'My grandfather was the Reverend Thomas Sayles. He lived at number nine, Canal Row, and he kept the church open every night of the strike.', '[elderly woman remembering, unhurried]'],
	[SAM, 'What did your family say about the second kitchen?', '[gently]'],
	[LENA, 'That it was Ruth Odom’s idea. She and my grandmother cooked in our front room, because the church kitchen was too small for forty families.', '[smiling]'],
	[LENA, 'My aunt never forgave the Pruitts. She said the superintendent’s wife took names for the company. But I do not want that said in public.', '[lower, in confidence]', true],
	[SAM, 'What happened to Canal Row?', '[softly]'],
	[LENA, 'The houses came down in 1958, for the highway. You can still see the stone steps of number one, by the river path.'],
	[SAM, 'Is there anything you want people to remember?', '[warm, quiet]'],
	[LENA, 'That the mill did not feed this town. The town fed itself.', '[thinking, then slowly]']
];
const LEAD = 0.4;
const GAP = 0.45;
const RATE = 44100;
const ONLY_SAM = process.argv.includes('--interviewer');
const SEED = Number(process.argv.slice(2).find((word) => /^\d+$/.test(word)) ?? (ONLY_SAM ? 21 : 11));
const SPOKEN = LINES.filter(([who]) => !ONLY_SAM || who === SAM);

const key = process.env.ELEVENLABS_API_KEY;
if (!key) {
	console.error('Set ELEVENLABS_API_KEY first.');
	process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'storywell-interview-'));
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);

const response = await fetch('https://api.elevenlabs.io/v1/text-to-dialogue/with-timestamps?output_format=mp3_44100_192', {
	method: 'POST',
	headers: { 'xi-api-key': key, 'content-type': 'application/json' },
	body: JSON.stringify({
		model_id: 'eleven_v4',
		language_code: 'en',
		seed: SEED,
		settings: { stability: ONLY_SAM ? 0.6 : 0.45 },
		inputs: SPOKEN.map(([who, words, how]) => ({ voice_id: VOICES[who], text: how ? `${how} ${words}` : words }))
	})
});
if (!response.ok) {
	console.error(`ElevenLabs answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
	process.exit(1);
}
const made = await response.json();
writeFileSync(join(dir, 'spoken.mp3'), Buffer.from(made.audio_base64, 'base64'));
ffmpeg('-i', join(dir, 'spoken.mp3'), '-ac', '1', '-ar', String(RATE), '-af', 'highpass=f=75', '-f', 'f32le', join(dir, 'spoken.raw'));

// Cut between the lines and set them down again with a breath between, so that
// each line has its own time and the private one stands apart from the others.
const raw = readFileSync(join(dir, 'spoken.raw'));
const spoken = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const WINDOW = Math.round(RATE * 0.02);
const loud = (at) => {
	let sum = 0;
	for (let i = 0; i < WINDOW; i++) sum += (spoken[at + i] ?? 0) ** 2;
	return Math.sqrt(sum / WINDOW) > 0.004;
};
const fresh = made.voice_segments.map((segment) => {
	let from = Math.round(segment.start_time_seconds * RATE);
	let to = Math.min(spoken.length, Math.round(segment.end_time_seconds * RATE)) - WINDOW;
	while (from < to && !loud(from)) from += WINDOW;
	while (to > from && !loud(to)) to -= WINDOW;
	const part = spoken.slice(Math.max(Math.round(segment.start_time_seconds * RATE), from - WINDOW * 2), to + WINDOW * 3);
	const fade = Math.round(RATE * 0.012);
	for (let i = 0; i < fade; i++) {
		part[i] *= i / fade;
		part[part.length - 1 - i] *= i / fade;
	}
	return part;
});
/** Everything that is loud enough to be speech, as one level. */
const level = (part) => {
	const heard = part.filter((value) => Math.abs(value) > 0.01);
	return Math.sqrt(heard.reduce((sum, value) => sum + value * value, 0) / heard.length);
};
/** The narrator's lines as they stand in the committed recording, with the echo and the hum they already have. */
let kept = new Map();
if (ONLY_SAM) {
	const before = JSON.parse(readFileSync('scripts/fixtures/sample-interview.json', 'utf8')).cues;
	ffmpeg('-i', 'scripts/fixtures/sample-interview.m4a', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', join(dir, 'before.raw'));
	const bytes = readFileSync(join(dir, 'before.raw'));
	const whole = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
	kept = new Map(before.flatMap((cue, index) => (cue.speaker === LENA ? [[index, whole.slice(Math.round((cue.start_ms / 1000 - 0.02) * RATE), Math.round((cue.end_ms / 1000 + 0.3) * RATE))]] : [])));
	const lena = level([...kept.values()].reduce((all, part) => Float32Array.of(...all, ...part.filter((_, i) => i % 40 === 0)), new Float32Array()));
	// A little under the narrator, as somebody is who sits farther from the recorder.
	const sam = level(fresh.reduce((all, part) => Float32Array.of(...all, ...part.filter((_, i) => i % 40 === 0)), new Float32Array()));
	for (const part of fresh) for (let i = 0; i < part.length; i++) part[i] *= (lena / sam) * 0.95;
}
const waiting = [...fresh];
/** Lines without sound here are laid in at the end, out of the old recording. */
const parts = LINES.map((_, index) => (kept.has(index) ? new Float32Array(kept.get(index).length - Math.round(0.32 * RATE)) : waiting.shift()));
const cues = [];
const all = new Float32Array(Math.round((LEAD + 1.2) * RATE) + parts.reduce((sum, part) => sum + part.length + GAP * RATE, 0));
let at = Math.round(LEAD * RATE);
LINES.forEach(([speaker, body, , restricted = false], index) => {
	all.set(parts[index], at);
	const end = at + parts[index].length;
	cues.push({ start_ms: Math.round((at / RATE) * 1000), end_ms: Math.round((end / RATE) * 1000), speaker, body, restricted });
	at = end + Math.round((LINES[index + 1]?.[0] === speaker ? GAP * 1.4 : GAP) * RATE);
});
const length = at / RATE + 0.8;
writeFileSync(join(dir, 'dry.raw'), Buffer.from(all.buffer, 0, Math.min(all.byteLength, Math.round(length * RATE) * 4)));
ffmpeg('-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', join(dir, 'dry.raw'), join(dir, 'dry.wav'));

// A church hall: a short echo, and the quiet hum any room has.
ffmpeg('-f', 'lavfi', '-i', `anoisesrc=r=${RATE}:d=0.7:c=pink:seed=4`, '-af', "volume='exp(-9*t)':eval=frame,highpass=f=250,lowpass=f=5200", join(dir, 'hall.wav'));
const closed = cues.filter((cue) => cue.restricted).map((cue) => `between(t,${cue.start_ms / 1000 - 0.05},${cue.end_ms / 1000 + 0.05})`).join('+');
const AAC = ['-ar', String(RATE), '-ac', '1', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart'];
const hush = `volume=0:enable='${closed}'`;
function finish(output, silence) {
	ffmpeg(
		'-i', join(dir, 'dry.wav'), '-i', join(dir, 'hall.wav'), '-f', 'lavfi', '-i', `anoisesrc=r=${RATE}:d=${length}:c=brown:a=0.004:seed=9`,
		'-filter_complex',
		// The private words are taken out before the echo is added, and again after it, so that not even their echo is left.
		`[0]${silence ? `${hush},` : ''}asplit[dry][send];[send][1]afir=dry=0:wet=1:gtype=gn,volume=-19dB[echo];[dry][echo][2]amix=inputs=3:normalize=0${ONLY_SAM ? '' : `,loudnorm=I=-17:TP=-1.5:LRA=11${silence ? `,${hush}` : ''}`}`,
		...(ONLY_SAM ? ['-ar', String(RATE), '-ac', '1', '-f', 'f32le', join(dir, 'hall.raw')] : [...AAC, join('scripts/fixtures', output)])
	);
	if (!ONLY_SAM) return;
	// The narrator's own lines go back in where they belong, each fading in and out over the room's hum.
	const bytes = readFileSync(join(dir, 'hall.raw'));
	const hall = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
	for (const [index, part] of kept) {
		if (silence && cues[index].restricted) continue;
		const from = Math.round((cues[index].start_ms / 1000 - 0.02) * RATE);
		const [enter, leave] = [Math.round(0.015 * RATE), Math.round(0.24 * RATE)];
		for (let i = 0; i < part.length && from + i < hall.length; i++) {
			const share = Math.min(1, i / enter, (part.length - 1 - i) / leave);
			hall[from + i] = hall[from + i] * (1 - share) + part[i] * share;
		}
	}
	writeFileSync(join(dir, 'mixed.raw'), Buffer.from(hall.buffer));
	ffmpeg('-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', join(dir, 'mixed.raw'), '-af', `alimiter=limit=0.84:level=0${silence ? `,${hush}` : ''}`, ...AAC, join('scripts/fixtures', output));
}
finish('sample-interview.m4a', false);
finish('sample-interview-public.m4a', true);
writeFileSync('scripts/fixtures/sample-interview.json', JSON.stringify({ narrator: LENA, interviewer: SAM, cues }, null, '\t') + '\n');
rmSync(dir, { recursive: true, force: true });
console.log(`Made a ${Math.round(length)} second interview with ${cues.length} lines.`);
for (const cue of cues) console.log(`${(cue.start_ms / 1000).toFixed(1)}-${(cue.end_ms / 1000).toFixed(1)}  ${cue.restricted ? '(private) ' : ''}${cue.speaker}`);
