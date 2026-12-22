import type { Cue } from './transcript.ts';

/** Small operations on transcript lines, shared by the checking screen and its tests. */

export interface EditLine extends Cue {
	id: string;
	restricted: boolean;
}

/** An id a new line can keep from the moment it is made in the browser. */
export function lineId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return `l${[...bytes].map((b) => (b % 36).toString(36)).join('')}`;
}

/** Splits a line at a place in its words. The time is shared out by length. */
export function splitLine(line: EditLine, at: number, id = lineId()): [EditLine, EditLine] | null {
	const before = line.body.slice(0, at).trim();
	const after = line.body.slice(at).trim();
	if (!before || !after) return null;
	const middle = Math.round(line.start_ms + ((line.end_ms - line.start_ms) * before.length) / (before.length + after.length));
	return [
		{ ...line, body: before, end_ms: middle },
		{ ...line, id, body: after, start_ms: middle }
	];
}

/** Joins a line to the one above it. If either was private, the whole stays private. */
export function joinLines(above: EditLine, below: EditLine): EditLine {
	return {
		...above,
		start_ms: Math.min(above.start_ms, below.start_ms),
		end_ms: Math.max(above.end_ms, below.end_ms),
		speaker: above.speaker || below.speaker,
		body: [above.body.trim(), below.body.trim()].filter(Boolean).join(' '),
		restricted: above.restricted || below.restricted
	};
}

/** The line being spoken at a moment: the last one that has begun. -1 before the first. */
export function lineAt(lines: { start_ms: number }[], ms: number): number {
	let low = 0;
	let high = lines.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (lines[middle].start_ms <= ms) low = middle + 1;
		else high = middle;
	}
	return low - 1;
}

/**
 * How far someone has checked, after hearing the recording play from one moment
 * to another. Only sound that follows on from what was already checked counts.
 */
export function heardTo(checked_ms: number, from_ms: number, to_ms: number, lines: { start_ms: number }[]): number {
	if (to_ms <= checked_ms) return checked_ms;
	const next = lines.find((line) => line.start_ms >= checked_ms - 50);
	// Skipping a silence before the next line is not skipping anything.
	const reach = next ? Math.max(checked_ms, next.start_ms) : checked_ms;
	return from_ms <= reach + 1500 ? to_ms : checked_ms;
}

/** Every name in use, the most used first. Lines with no name are counted under ''. */
export function speakers(lines: { speaker: string }[]): { name: string; lines: number }[] {
	const count = new Map<string, number>();
	for (const line of lines) count.set(line.speaker, (count.get(line.speaker) ?? 0) + 1);
	return [...count].map(([name, n]) => ({ name, lines: n })).sort((a, b) => b.lines - a.lines || a.name.localeCompare(b.name));
}
