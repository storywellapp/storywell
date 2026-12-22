import type { Cue } from './transcript.ts';

/**
 * The arithmetic behind a drafted transcript: where to cut a long recording,
 * which stretches must never be sent, and how the words that come back get
 * their right times. Nothing here touches a browser or a server.
 */

export const RATE = 16000;
/** Each piece ends at the quietest moment between these two lengths. */
export const SHORTEST_PIECE_MS = 30000;
export const LONGEST_PIECE_MS = 58000;
/** Sound this close to a private stretch is not sent either. */
export const PRIVATE_MARGIN_MS = 250;

export type Range = [number, number];

export function mergeRanges(ranges: Range[], gap = 0): Range[] {
	const out: Range[] = [];
	for (const [from, to] of [...ranges].filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])) {
		const last = out[out.length - 1];
		if (last && from <= last[1] + gap) last[1] = Math.max(last[1], to);
		else out.push([from, to]);
	}
	return out;
}

/** True when every part of `inner` lies inside `outer`. */
export function covers(outer: Range[], inner: Range[]): boolean {
	const whole = mergeRanges(outer);
	return mergeRanges(inner).every(([from, to]) => whole.some(([a, b]) => a <= from && b >= to));
}

export const overlaps = (ranges: Range[], from: number, to: number) => ranges.some(([a, b]) => from < b && to > a);

/** What is left to send, from one moment to the end, with the private stretches taken out. */
export function openStretches(from_ms: number, end_ms: number, skip: Range[]): Range[] {
	const closed = mergeRanges(skip.map(([a, b]) => [a - PRIVATE_MARGIN_MS, b + PRIVATE_MARGIN_MS] as Range));
	const out: Range[] = [];
	let at = from_ms;
	for (const [from, to] of closed) {
		if (from > at) out.push([at, Math.min(from, end_ms)]);
		at = Math.max(at, to);
		if (at >= end_ms) break;
	}
	if (at < end_ms) out.push([at, end_ms]);
	return out.filter(([a, b]) => b - a >= 400);
}

const FRAME = RATE / 50;

function loudness(samples: Float32Array, from: number, to: number): number {
	let sum = 0;
	for (let i = from; i < to; i++) sum += samples[i] * samples[i];
	return to > from ? sum / (to - from) : 0;
}

/**
 * Finds the best place to end a piece: the middle of the quietest 300 ms between
 * the shortest and longest length. Returns a count of samples that is a whole
 * number of milliseconds, so times never drift.
 */
export function chooseCut(samples: Float32Array, shortest_ms = SHORTEST_PIECE_MS, longest_ms = LONGEST_PIECE_MS): number {
	const perMs = RATE / 1000;
	if (samples.length <= longest_ms * perMs) return Math.floor(samples.length / perMs) * perMs;
	const first = Math.floor((shortest_ms * perMs) / FRAME);
	const last = Math.floor((longest_ms * perMs) / FRAME);
	const frames: number[] = [];
	for (let i = first; i < last; i++) frames.push(loudness(samples, i * FRAME, (i + 1) * FRAME));
	const span = Math.min(15, frames.length);
	let sum = 0;
	for (let i = 0; i < span; i++) sum += frames[i];
	let best = sum;
	let at = 0;
	for (let i = span; i < frames.length; i++) {
		sum += frames[i] - frames[i - span];
		if (sum < best - 1e-9) {
			best = sum;
			at = i - span + 1;
		}
	}
	const middle = (first + at + span / 2) * FRAME;
	return Math.floor(middle / perMs) * perMs;
}

/** True when nobody is speaking in a piece, so there is nothing to send. */
export function isSilent(samples: Float32Array): boolean {
	const window = FRAME * 5;
	for (let i = 0; i < samples.length; i += window) {
		if (loudness(samples, i, Math.min(samples.length, i + window)) > 0.0012 ** 2) return false;
	}
	return true;
}

/** A plain WAV file: one channel, 16 bits, 16 kHz. */
export function toWav(samples: Float32Array): ArrayBuffer {
	const buffer = new ArrayBuffer(44 + samples.length * 2);
	const view = new DataView(buffer);
	const word = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
	word(0, 'RIFF');
	view.setUint32(4, 36 + samples.length * 2, true);
	word(8, 'WAVEfmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, RATE, true);
	view.setUint32(28, RATE * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	word(36, 'data');
	view.setUint32(40, samples.length * 2, true);
	for (let i = 0; i < samples.length; i++) {
		const value = Math.max(-1, Math.min(1, samples[i]));
		view.setInt16(44 + i * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true);
	}
	return buffer;
}

/** How long a piece is, or null if it is not a WAV made by toWav. */
export function wavLength(bytes: ArrayBuffer): number | null {
	if (bytes.byteLength < 44) return null;
	const view = new DataView(bytes);
	const word = (at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
	if (word(0) !== 'RIFF' || word(8) !== 'WAVE' || word(36) !== 'data') return null;
	if (view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== 1 || view.getUint32(24, true) !== RATE || view.getUint16(34, true) !== 16) return null;
	if (view.getUint32(40, true) !== bytes.byteLength - 44) return null;
	return (bytes.byteLength - 44) / 2 / (RATE / 1000);
}

/** What speech recognition sends back. Times are seconds within the piece. */
export interface Heard {
	text?: string;
	segments?: {
		start?: number;
		end?: number;
		text?: string;
		avg_logprob?: number;
		no_speech_prob?: number;
		words?: { word?: string; start?: number; end?: number }[];
	}[];
}

const LONGEST_LINE_MS = 14000;
const PAUSE_MS = 900;

/**
 * Turns what came back for one piece into transcript lines, with times counted
 * from the start of the whole recording. A line ends where a sentence does, at a
 * long pause, or when it has run on for a while. No time falls outside the piece.
 */
export function linesFrom(heard: Heard, start_ms: number, end_ms: number): Cue[] {
	const inside = (seconds: number | undefined, otherwise: number) =>
		typeof seconds === 'number' && Number.isFinite(seconds) ? Math.min(end_ms, Math.max(start_ms, start_ms + Math.round(seconds * 1000))) : otherwise;
	const clean = (value: string | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
	const out: Cue[] = [];
	const push = (from: number, to: number, body: string) => {
		if (body) out.push({ start_ms: from, end_ms: Math.max(to, Math.min(end_ms, from + 1)), speaker: '', body: body.slice(0, 4000) });
	};

	const spoken = (heard.segments ?? []).filter(
		// The model's own sign that it was guessing at silence.
		(part) => clean(part.text) && !((part.no_speech_prob ?? 0) > 0.6 && (part.avg_logprob ?? 0) < -1)
	);
	if (!heard.segments?.length) {
		push(start_ms, end_ms, clean(heard.text));
		return out;
	}

	let from = -1;
	let to = -1;
	let body = '';
	const close = () => {
		push(from, to, clean(body));
		body = '';
		from = -1;
	};
	for (const part of spoken) {
		if (!part.words?.length) {
			close();
			from = inside(part.start, start_ms);
			to = inside(part.end, end_ms);
			body = part.text ?? '';
			close();
			continue;
		}
		for (const word of part.words) {
			const begins = inside(word.start, to < 0 ? start_ms : to);
			if (body && (begins - to > PAUSE_MS || begins - from > LONGEST_LINE_MS)) close();
			if (from < 0) from = begins;
			body += /^\s/.test(word.word ?? '') || !body ? (word.word ?? '') : /^[\p{L}\p{N}]/u.test(word.word ?? '') && !/['’-]$/.test(body) ? ` ${word.word}` : (word.word ?? '');
			to = Math.max(begins, inside(word.end, begins));
			// "Mr." and "St." are not the end of a sentence, and neither is a very short line.
			if (/[.?!]["”’)]?$/.test(body.trim()) && !/\b(Mr|Mrs|Ms|Dr|St|Rev|Jr|Sr|[A-Z])\.$/.test(body.trim()) && to - from > 1200) close();
		}
	}
	close();
	return out.sort((a, b) => a.start_ms - b.start_ms);
}

/** What Cloudflare lists for this model, in US cents for a length of sound. December 2026. */
export const CENTS_PER_MINUTE = 0.0513;
