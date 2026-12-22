import { chooseCut, isSilent, LONGEST_PIECE_MS, openStretches, RATE, toWav, type Range } from '../shared/draft.ts';
import { openSound, type Bytes, type Sound } from '../shared/sound.ts';
import type { Cue } from '../shared/transcript.ts';

/**
 * Asks for a draft transcript, one short piece at a time.
 *
 * The recording is opened and cut here, in the steward's browser, so a private
 * stretch never leaves it. The server keeps the lines and how far it has got, so
 * a draft can stop at any point and carry on later, on another computer if need be.
 */

export interface DraftedCue extends Cue {
	id: string;
	restricted: number;
}

export interface DraftReport {
	/** How far through the recording it is, and how long the recording is. */
	at_ms: number;
	duration_ms: number;
	lines?: DraftedCue[];
	/** Set while waiting to try again after a lost connection. */
	waiting?: boolean;
}

export class DraftProblem extends Error {
	/** True when pressing the button again is worth trying. */
	again: boolean;
	constructor(message: string, again: boolean) {
		super(message);
		this.again = again;
	}
}

/** A decoded recording larger than this would close the tab. */
const LARGEST_WHOLE = 60 * 1024 * 1024;

/** Reads a file from the server a part at a time, so a two-gigabyte recording is never held in memory. */
async function remote(url: string): Promise<Bytes> {
	const get = async (from: number, to: number) => {
		const response = await fetch(url, { headers: { Range: `bytes=${from}-${to - 1}` }, cache: 'no-store' });
		if (response.status !== 206) throw new DraftProblem('The recording could not be opened.', true);
		return response;
	};
	const first = await get(0, 65536);
	const size = Number(first.headers.get('content-range')?.split('/')[1]);
	if (!size) throw new DraftProblem('The recording could not be opened.', true);
	let cache = { from: 0, bytes: new Uint8Array(await first.arrayBuffer()) };
	return {
		size,
		async read(from, to) {
			to = Math.min(to, size);
			if (to <= from) return new Uint8Array();
			if (from >= cache.from && to <= cache.from + cache.bytes.length) return cache.bytes.subarray(from - cache.from, to - cache.from);
			const bytes = new Uint8Array(await (await get(from, Math.min(size, Math.max(to, from + 65536)))).arrayBuffer());
			cache = { from, bytes };
			return bytes.subarray(0, to - from);
		}
	};
}

const context = () => new OfflineAudioContext(1, 1, RATE);

/** Decodes a small file to one channel at 16 kHz. */
async function decode(data: Uint8Array): Promise<Float32Array> {
	const buffer = await context().decodeAudioData(data.slice().buffer);
	const out = new Float32Array(buffer.length);
	for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
		const samples = buffer.getChannelData(channel);
		for (let i = 0; i < out.length; i++) out[i] += samples[i] / buffer.numberOfChannels;
	}
	return out;
}

interface Reader {
	duration_ms: number;
	/** Exactly the sound between two moments. Shorter only at the end of the recording. */
	read(from_ms: number, to_ms: number): Promise<Float32Array>;
}

export async function openReader(url: string): Promise<Reader> {
	const bytes = await remote(url);
	const sound: Sound | null = await openSound(bytes);
	const perMs = RATE / 1000;
	if (sound) {
		return {
			duration_ms: sound.duration_ms,
			async read(from_ms, to_ms) {
				const stretch = await sound.slice(from_ms, to_ms);
				const samples = await decode(stretch.data);
				const missing = stretch.length_ms === null ? 0 : Math.max(0, stretch.length_ms - samples.length / perMs);
				const begins = stretch.start_ms + missing;
				const start = Math.max(0, Math.round((from_ms - begins) * perMs));
				return samples.slice(start, start + Math.round((to_ms - from_ms) * perMs));
			}
		};
	}
	if (bytes.size > LARGEST_WHOLE) {
		throw new DraftProblem('This recording is in a format that can only be opened all at once, and it is too long for that. Save a copy as M4A, MP3 or WAV, and draft the transcript from that.', false);
	}
	const samples = await decode(await bytes.read(0, bytes.size)).catch(() => {
		throw new DraftProblem('This browser cannot read the sound in this file. Try another browser, or save a copy as M4A, MP3 or WAV.', false);
	});
	return {
		duration_ms: Math.floor(samples.length / perMs),
		read: async (from_ms, to_ms) => samples.slice(Math.round(from_ms * perMs), Math.round(to_ms * perMs))
	};
}

const pause = (ms: number, signal: AbortSignal) =>
	new Promise<void>((resolve) => {
		const timer = setTimeout(resolve, ms);
		signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
	});

async function said(response: Response): Promise<string> {
	return ((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? 'Something went wrong. Please try again.';
}

const WAITS = [2000, 5000, 15000, 30000, 60000];

/** Runs a draft to the end, or until it is stopped. Returns true when it finished. */
export async function runDraft(options: { fileId: string; url: string; again: boolean; signal: AbortSignal; report: (now: DraftReport) => void }): Promise<boolean> {
	const { fileId, url, signal, report } = options;
	const api = `/desk/api/transcripts/${fileId}`;
	const post = (body: unknown) => fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

	const reader = await openReader(url);
	const began = await post({ step: 'start', again: options.again });
	if (!began.ok) throw new DraftProblem(await said(began), began.status >= 500);
	const { drafted_ms, skip } = (await began.json()) as { drafted_ms: number; skip: Range[] };
	const duration_ms = reader.duration_ms;
	let done = drafted_ms;
	report({ at_ms: done, duration_ms });

	const send = async (wav: ArrayBuffer, from: number, to: number): Promise<DraftedCue[]> => {
		for (let attempt = 0; ; attempt++) {
			let message = 'The connection was lost. The draft is kept as far as it got.';
			try {
				const response = await fetch(`${api}/piece?start=${from}&end=${to}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav });
				if (response.ok) return ((await response.json()) as { lines: DraftedCue[] }).lines;
				message = await said(response);
				if (response.status === 409 && attempt > 0) {
					// The answer to an earlier try may have been lost on its way back.
					const state = (await (await fetch(api)).json()) as { drafted_ms: number | null };
					if (state.drafted_ms !== null && state.drafted_ms >= to) return [];
				}
				if (response.status < 500 || response.status === 501) throw new DraftProblem(message, response.status === 429);
			} catch (error) {
				if (error instanceof DraftProblem) throw error;
			}
			if (attempt >= WAITS.length) throw new DraftProblem(message, true);
			report({ at_ms: done, duration_ms, waiting: true });
			await pause(WAITS[attempt], signal);
			if (signal.aborted) return [];
		}
	};

	for (const [from, to] of openStretches(done, duration_ms, skip)) {
		let at = from;
		while (to - at >= 400) {
			if (signal.aborted) return false;
			const end = Math.min(to, at + LONGEST_PIECE_MS + 2000);
			const samples = await reader.read(at, end);
			// The last sound can fall a little short of the length the file gives.
			const cut = end === to && to - at <= LONGEST_PIECE_MS ? Math.floor(samples.length / 16) * 16 : chooseCut(samples);
			if (cut < 16 * 200) break;
			const piece = samples.subarray(0, cut);
			const until = at + cut / 16;
			const lines = isSilent(piece) ? [] : await send(toWav(piece), at, until);
			if (signal.aborted) return false;
			at = until;
			done = until;
			report({ at_ms: done, duration_ms, lines });
		}
	}
	const finished = await post({ step: 'finish', duration_ms });
	if (!finished.ok) throw new DraftProblem(await said(finished), true);
	report({ at_ms: duration_ms, duration_ms });
	return true;
}
