// Makes the fictional sample interview used by the demo seed, with the voices
// built into macOS. Run it only to change the sample: the results are committed
// in scripts/fixtures, so seeding works on any computer.
//
//   node scripts/make-sample-interview.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const VOICES = { 'Sam Ortiz': 'Daniel', 'Lena Sayles': 'Samantha' };
const LINES = [
	['Sam Ortiz', 'This is Sam Ortiz, with Lena Sayles, at Bethel Church hall in Alder Falls. Lena, do you agree to this interview being recorded and kept in the Harbor Street Mill archive?'],
	['Lena Sayles', 'Yes. I agree.'],
	['Sam Ortiz', 'Tell me about your grandfather.'],
	['Lena Sayles', 'My grandfather was the Reverend Thomas Sayles. He lived at number nine, Canal Row, and he kept the church open every night of the strike.'],
	['Sam Ortiz', 'What did your family say about the second kitchen?'],
	['Lena Sayles', 'That it was Ruth Odom’s idea. She and my grandmother cooked in our front room, because the church kitchen was too small for forty families.'],
	['Lena Sayles', 'My aunt never forgave the Pruitts. She said the superintendent’s wife took names for the company. But I do not want that said in public.', true],
	['Sam Ortiz', 'What happened to Canal Row?'],
	['Lena Sayles', 'The houses came down in 1958, for the highway. You can still see the stone steps of number one, by the river path.'],
	['Sam Ortiz', 'Is there anything you want people to remember?'],
	['Lena Sayles', 'That the mill did not feed this town. The town fed itself.']
];
const GAP = 0.7;

const dir = mkdtempSync(join(tmpdir(), 'storywell-interview-'));
const seconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));
const wav = (input, output) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-ar', '22050', '-ac', '1', output]);

const cues = [];
const original = [];
const silenced = [];
let at = 0.4;
const lead = join(dir, 'lead.wav');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono', '-t', String(at), lead]);
const gap = join(dir, 'gap.wav');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono', '-t', String(GAP), gap]);
original.push(lead);
silenced.push(lead);

LINES.forEach(([speaker, words, restricted], index) => {
	const aiff = join(dir, `${index}.aiff`);
	const spoken = join(dir, `${index}.wav`);
	execFileSync('say', ['-v', VOICES[speaker], '-r', '172', '-o', aiff, words]);
	wav(aiff, spoken);
	const length = seconds(spoken);
	let quiet = spoken;
	if (restricted) {
		quiet = join(dir, `${index}-quiet.wav`);
		execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono', '-t', String(length), quiet]);
	}
	cues.push({ start_ms: Math.round(at * 1000), end_ms: Math.round((at + length) * 1000), speaker, body: words, restricted: Boolean(restricted) });
	original.push(spoken, gap);
	silenced.push(quiet, gap);
	at += length + GAP;
});

function join_(parts, output) {
	const list = join(dir, `${output}.txt`);
	writeFileSync(list, parts.map((part) => `file '${part}'`).join('\n'));
	execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', join('scripts/fixtures', output)]);
}
join_(original, 'sample-interview.m4a');
join_(silenced, 'sample-interview-public.m4a');
writeFileSync('scripts/fixtures/sample-interview.json', JSON.stringify({ narrator: 'Lena Sayles', interviewer: 'Sam Ortiz', cues }, null, '\t') + '\n');
rmSync(dir, { recursive: true, force: true });
console.log(`Made a ${Math.round(at)} second interview with ${cues.length} lines.`);
