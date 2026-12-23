import { english, type Translate } from '../i18n/say.ts';

/**
 * What a phone works out while somebody takes a tour. Everything here runs on
 * the phone. Nothing about where the walker is, or which stop they have reached,
 * is ever sent.
 */
import { distance, type Point } from './geo.ts';

/** How close counts as arriving, in meters, unless the stop says otherwise. */
export const ARRIVE = 40;
/** Past this the phone is guessing, so the walker is asked instead of told. */
const VAGUE = 100;
/** Past this it does not know at all. */
const LOST = 500;
/** An approximate place is a rounded point, up to about this far from the real one. */
const ROUNDED = 800;

export interface Fix extends Point {
	/** The phone's own idea of how far off it may be, in meters. */
	accuracy: number;
}

export type Nearness =
	/** No fix yet, or the stop has no point on the map. */
	| 'unknown'
	/** The phone has a fix, but not one worth repeating. */
	| 'lost'
	| 'away'
	/** Close, as far as the phone can tell. The walker decides. */
	| 'near'
	| 'here';

export function nearness(fix: Fix | null, target: (Point & { approximate: boolean }) | null, arrive: number | null = null): Nearness {
	if (!fix || !target) return 'unknown';
	if (fix.accuracy > LOST) return 'lost';
	const away = distance(fix, target);
	if (target.approximate) return away <= ROUNDED + fix.accuracy ? 'near' : 'away';
	const reach = arrive ?? ARRIVE;
	if (fix.accuracy > VAGUE) return away <= reach + fix.accuracy ? 'near' : 'away';
	return away <= reach ? 'here' : 'away';
}

export type Phase = 'going' | 'here' | 'done';

/** Kept in the browser tab so that a refresh does not lose the walk. It holds a stop number, never a location. */
export interface Progress {
	mode: 'home' | 'walk';
	at: number;
	phase: Phase;
	/** Start each recording on arrival. */
	auto: boolean;
	/** Keep the screen on. */
	awake: boolean;
	saved: number;
}

/** A walk left longer ago than this is started again from the beginning. */
const STALE = 12 * 3600 * 1000;

export function readProgress(text: string | null, stops: number, now = Date.now()): Progress | null {
	try {
		const kept = JSON.parse(text ?? 'null') as Partial<Progress> | null;
		if (!kept || typeof kept.saved !== 'number' || now - kept.saved > STALE || now < kept.saved) return null;
		if (kept.mode !== 'home' && kept.mode !== 'walk') return null;
		if (!Number.isInteger(kept.at) || kept.at! < 0 || kept.at! >= stops) return null;
		const phase = (['going', 'here', 'done'] as const).find((one) => one === kept.phase) ?? 'here';
		return { mode: kept.mode, at: kept.at!, phase: kept.mode === 'home' && phase === 'going' ? 'here' : phase, auto: kept.auto === true, awake: kept.awake === true, saved: kept.saved };
	} catch {
		return null;
	}
}

/** The line being spoken at this moment, or the last one if the speaker has only paused. -1 before the first. */
export function lineAt(lines: { at: number; end: number }[], seconds: number): number {
	let found = -1;
	for (const [index, line] of lines.entries()) {
		if (line.at > seconds + 0.05) break;
		found = index;
	}
	return found >= 0 && seconds > lines[found].end + 4 ? -1 : found;
}

const NUMBER = /(?<![\w[/-])[A-Z][A-Z0-9]{0,9}-\d{3,6}(?![\w\]-])/g;

/** Item numbers typed into a list of sources, such as HS-0004. */
export const numbersIn = (text: string): string[] => [...new Set(text.match(NUMBER) ?? [])];

/**
 * A stop's sources, one to a line, with each item number made into a link for a
 * reader who may see the item. A line that is only a number gets the title too,
 * and is left out for a reader who may not see it, or once it is withdrawn.
 */
export function sourceLines(text: string, titles: Map<string, string>, closed: Set<string> = new Set()): string[] {
	return text
		.split('\n')
		.map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
		.filter((line) => line && !closed.has(line))
		.map((line) => {
			const title = titles.get(line);
			if (title) return `[${title.replace(/[[\]]/g, '')}](/i/${line}), ${line}`;
			return line.replace(NUMBER, (number) => (titles.has(number) ? `[${number}](/i/${number})` : number));
		});
}

export interface View {
	/** Degrees covered from side to side, and from top to bottom. */
	h: number;
	v: number;
	/** Where to face first, in degrees from the middle. */
	facing: number;
}

/** A first guess at how much a wide picture covers, from its shape: a full sphere is twice as wide as high, and a phone sees about 58 degrees from top to bottom. */
export function guessView(width: number | null, height: number | null): View {
	const shape = width && height ? width / height : 2;
	if (shape > 1.9 && shape < 2.1) return { h: 360, v: 180, facing: 0 };
	return { h: Math.max(30, Math.min(360, Math.round(58 * shape))), v: 58, facing: 0 };
}

export const megabytes = (bytes: number, t: Translate = english): string => (bytes < 100_000 ? t('under 1 MB') : `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`);
