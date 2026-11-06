export interface Cue {
	start_ms: number;
	end_ms: number;
	speaker: string;
	body: string;
}

/** "1:02:03.5", "02:03", "123" or "00:02:03,500" into milliseconds. */
export function parseTime(value: string): number | null {
	const clean = value.trim().replace(',', '.');
	if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(clean)) return null;
	const parts = clean.split(':').map(Number);
	let seconds = 0;
	for (const part of parts) seconds = seconds * 60 + part;
	return Math.round(seconds * 1000);
}

export function formatTime(ms: number, withHours = false): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = total % 60;
	const pad = (n: number) => String(n).padStart(2, '0');
	return hours || withHours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

function vttTime(ms: number): string {
	const date = new Date(Math.max(0, ms));
	return date.toISOString().slice(11, 23);
}

function splitSpeaker(text: string): { speaker: string; body: string } {
	const voice = text.match(/^<v(?:\.[^ >]*)? ([^>]+)>([\s\S]*?)(?:<\/v>)?$/);
	if (voice) return { speaker: voice[1].trim(), body: voice[2].trim() };
	const named = text.match(/^([A-Z][\w .'-]{0,40}):\s+([\s\S]+)$/);
	if (named) return { speaker: named[1].trim(), body: named[2].trim() };
	return { speaker: '', body: text.trim() };
}

const stripTags = (text: string) => text.replace(/<(?!v[ .])[^>]*>/g, '');

/**
 * Reads WebVTT, SRT, or plain text with times such as "[00:01:23] Speaker: words".
 * Lines without a time join the line before. End times default to the next start.
 */
export function parseTranscript(source: string): Cue[] {
	const text = source.replace(/\r/g, '').replace(/^﻿/, '');
	const cues: Cue[] = [];
	const arrow = /^\s*(\d[\d:.,]*)\s*-->\s*(\d[\d:.,]*)/;

	if (/^WEBVTT/.test(text) || arrow.test(text.split('\n').find((line) => line.includes('-->')) ?? '')) {
		for (const block of text.split(/\n{2,}/)) {
			const lines = block.split('\n').filter(Boolean);
			const at = lines.findIndex((line) => arrow.test(line));
			if (at === -1) continue;
			const [, from, to] = lines[at].match(arrow)!;
			const start = parseTime(from);
			const end = parseTime(to);
			const words = stripTags(lines.slice(at + 1).join(' '));
			if (start === null || !words.trim()) continue;
			cues.push({ start_ms: start, end_ms: end ?? start, ...splitSpeaker(words) });
		}
	} else {
		const stamp = /^\s*\[?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\]?\s*[-–]?\s*(.*)$/;
		for (const line of text.split('\n')) {
			if (!line.trim()) continue;
			const match = line.match(stamp);
			const start = match ? parseTime(match[1]) : null;
			if (match && start !== null) {
				cues.push({ start_ms: start, end_ms: start, ...splitSpeaker(match[2]) });
			} else if (cues.length) {
				cues[cues.length - 1].body += ` ${line.trim()}`;
			} else {
				cues.push({ start_ms: 0, end_ms: 0, ...splitSpeaker(line) });
			}
		}
	}

	cues.sort((a, b) => a.start_ms - b.start_ms);
	for (let i = 0; i < cues.length; i++) {
		const next = cues[i + 1]?.start_ms;
		if (cues[i].end_ms <= cues[i].start_ms) cues[i].end_ms = next ?? cues[i].start_ms + 5000;
		cues[i].body = cues[i].body.replace(/\s+/g, ' ').trim().slice(0, 4000);
		cues[i].speaker = cues[i].speaker.slice(0, 80);
	}
	return cues.filter((cue) => cue.body).slice(0, 20000);
}

/** WebVTT for captions. Callers pass only the lines a viewer may read. */
export function toVtt(cues: Cue[]): string {
	const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
	const blocks = cues.map(
		(cue) =>
			`${vttTime(cue.start_ms)} --> ${vttTime(cue.end_ms)}\n${cue.speaker ? `<v ${escape(cue.speaker)}>` : ''}${escape(cue.body)}`
	);
	return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
}

export type Line = { kind: 'line'; start_ms: number; end_ms: number; speaker: string; body: string } | { kind: 'gap'; start_ms: number; end_ms: number };

/** What visitors read: every open line, and one quiet gap for each run of private ones. */
export function publicTranscript(cues: (Cue & { restricted: number })[]): Line[] {
	const out: Line[] = [];
	for (const cue of cues) {
		if (cue.restricted) {
			const last = out[out.length - 1];
			if (last?.kind === 'gap') last.end_ms = Math.max(last.end_ms, cue.end_ms);
			else out.push({ kind: 'gap', start_ms: cue.start_ms, end_ms: cue.end_ms });
		} else {
			out.push({ kind: 'line', start_ms: cue.start_ms, end_ms: cue.end_ms, speaker: cue.speaker, body: cue.body });
		}
	}
	return out;
}
