import { plain, renderMarkdown, type Block } from '../shared/markdown.ts';
import type { RouteLeg } from '../shared/route.ts';

/** The words of a stop without any marks, one part for each paragraph. */
export function paragraphs(source: string): string[] {
	const words = (block: Block): string[] => ('items' in block ? block.items.map(plain) : 'c' in block ? [plain(block.c)] : []);
	return renderMarkdown(source)
		.flatMap(words)
		.map((text) => text.trim())
		.filter(Boolean);
}

/** Longest line that stands comfortably over a picture. */
const LONGEST = 150;

export interface Caption {
	text: string;
	/** Seconds from the start of the stop. */
	at: number;
	end: number;
}

/**
 * A stop with no recording is still told: its words stand over the picture a
 * sentence or two at a time, long enough to be read without hurry.
 */
export function captionsFrom(source: string): Caption[] {
	const parts: string[] = [];
	for (const paragraph of paragraphs(source)) {
		let line = '';
		for (const sentence of paragraph.match(/[^.!?]+(?:[.!?]+["”’)]*|$)(?=\s|$)|\S.*$/g) ?? [paragraph]) {
			const next = sentence.trim();
			if (line && line.length + next.length > LONGEST) {
				parts.push(line);
				line = '';
			}
			line = line ? `${line} ${next}` : next;
		}
		if (line) parts.push(line);
	}
	let at = 0;
	return parts.map((text) => {
		const start = at;
		at += Math.max(2.6, 1.2 + text.split(/\s+/).length * 0.36);
		return { text, at: start, end: at };
	});
}

/** A length in minutes, for the button that plays the whole tour. */
export function minutes(seconds: number): string {
	const whole = Math.max(1, Math.round(seconds / 60));
	return whole === 1 ? 'about a minute' : `about ${whole} minutes`;
}

/** How far it is to walk, in the words people use for it. */
export function legWords(leg: Pick<RouteLeg, 'meters' | 'minutes' | 'straight'>): string {
	const feet = leg.meters * 3.28084;
	const far = feet < 1000 ? `${Math.max(50, Math.round(feet / 50) * 50)} feet` : `${(leg.meters / 1609.34).toFixed(1)} miles`.replace('1.0 miles', '1 mile');
	return leg.straight ? `${far} in a straight line` : `${far}, ${leg.minutes} ${leg.minutes === 1 ? 'minute' : 'minutes'} on foot`;
}

/** Points on a map of the world, drawn into a box of 100 by 100 with north up. */
export function fitted<T extends { lat: number; lng: number }>(points: T[], edge = 10): { x: number; y: number }[] {
	if (!points.length) return [];
	const squeeze = Math.cos((points[0].lat * Math.PI) / 180);
	const flat = points.map((point) => [point.lng * squeeze, -point.lat]);
	const [xs, ys] = [flat.map((p) => p[0]), flat.map((p) => p[1])];
	const [left, top] = [Math.min(...xs), Math.min(...ys)];
	const [wide, high] = [Math.max(...xs) - left, Math.max(...ys) - top];
	const size = Math.max(wide, high) || 1;
	const span = 100 - 2 * edge;
	return flat.map(([x, y]) => ({ x: edge + span * ((x - left) / size + (1 - wide / size) / 2), y: edge + span * ((y - top) / size + (1 - high / size) / 2) }));
}
