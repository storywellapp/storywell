/** Words on walls and cards, set in the archive's own typefaces. */
import { english, type Translate } from '../../i18n/say.ts';
import { plain, renderMarkdown, typeset } from '../../shared/markdown.ts';
import { kindLabel } from '../../shared/vocab.ts';
import { CARD, type Thing } from '../hang.ts';
import { sayShown } from '../size.ts';
import type { Palette } from './materials.ts';

const SERIF = "'Newsreader', 'Iowan Old Style', Georgia, serif";
const SANS = "'Instrument Sans', -apple-system, 'Segoe UI', sans-serif";

/** The faces have to be here before anything is drawn, or the wall would be set in another. */
export const readyFaces = () => Promise.all([`400 40px ${SERIF}`, `500 40px ${SERIF}`, `italic 400 40px ${SERIF}`, `400 20px ${SANS}`, `500 20px ${SANS}`].map((face) => document.fonts.load(face, 'Aa').catch(() => [])));

/** Markdown as plain words, a line for each paragraph. */
export const spoken = (source: string) =>
	renderMarkdown(source)
		.flatMap((block) => (block.type === 'list' ? block.items.map((item) => plain(item)) : 'c' in block ? [plain(block.c)] : []))
		.join('\n');

export interface Set {
	canvas: HTMLCanvasElement;
	/** In meters. */
	width: number;
	height: number;
}

function wrap(draw: CanvasRenderingContext2D, text: string, most: number): string[] {
	const out: string[] = [];
	for (const paragraph of text.split('\n')) {
		if (out.length) out.push('');
		let line = '';
		for (const word of paragraph.split(/\s+/)) {
			const next = line ? `${line} ${word}` : word;
			if (line && draw.measureText(next).width > most) {
				out.push(line);
				line = word;
			} else line = next;
		}
		out.push(line);
	}
	return out;
}

interface Run {
	text: string;
	font: string;
	size: number;
	color: string;
	leading: number;
	/** Space above, as a share of the letter size. */
	above?: number;
	/** Lines of about the same length, so no word is left alone. */
	even?: boolean;
	/** Hangs the first mark outside the edge, as an opening quotation mark should. */
	hung?: boolean;
}

/** Sets several runs of words one under another. Sizes are in meters. */
function compose(runs: Run[], width: number, sharp: number, room = 0): Set {
	const canvas = document.createElement('canvas');
	const draw = canvas.getContext('2d')!;
	const lines: { text: string; run: Run; y: number; x: number }[] = [];
	let y = 0;
	for (const run of runs) {
		draw.font = run.font.replace('SIZE', `${run.size * sharp}px`);
		y += (run.above ?? 0) * run.size;
		let set = wrap(draw, run.text, (width - room) * sharp);
		for (let most = (width - room) * sharp * 0.96; run.even && set.length > 1 && set.length < 6 && most > 40; most *= 0.96) {
			const tighter = wrap(draw, run.text, most);
			if (tighter.length > set.length) break;
			set = tighter;
		}
		set.forEach((text, n) => {
			if (!text && n) return void (y += run.size * 0.62);
			y += run.size * run.leading;
			lines.push({ text, run, y, x: run.hung && n === 0 ? room - draw.measureText('“').width / sharp : room });
		});
	}
	const height = y + (runs.at(-1)?.size ?? 0) * 0.42;
	canvas.width = Math.ceil(width * sharp);
	canvas.height = Math.ceil(height * sharp);
	for (const { text, run, y: at, x } of lines) {
		draw.font = run.font.replace('SIZE', `${run.size * sharp}px`);
		draw.fillStyle = run.color;
		draw.fillText(text, x * sharp, at * sharp);
	}
	return { canvas, width, height };
}

const HEADING = `500 SIZE ${SERIF}`;
const READING = `400 SIZE ${SERIF}`;
const LABEL = `500 SIZE ${SANS}`;

export function heading(title: string, subtitle: string, summary: string, letter: number, width: number, palette: Palette): Set {
	const runs: Run[] = [{ text: typeset(title), font: HEADING, size: letter, color: palette.ink, leading: 1.04, even: true }];
	if (subtitle) runs.push({ text: typeset(subtitle), font: `italic 400 SIZE ${SERIF}`, size: letter * 0.42, color: palette.soft, leading: 1.2, above: 0.5 });
	if (summary) runs.push({ text: typeset(summary), font: READING, size: Math.max(0.05, letter * 0.27), color: palette.ink, leading: 1.4, above: 1.1, even: true });
	return compose(runs, width, 1500 / Math.max(3, width));
}

export function words(thing: Thing, palette: Palette, t: Translate = english): Set {
	if (thing.kind === 'quote') {
		const said = typeset(thing.cut.replace(/^[“"]|[”"]$/g, ''));
		const runs: Run[] = [{ text: `“${said}”`, font: READING, size: thing.letter, color: palette.ink, leading: 1.2, hung: true }];
		if (thing.attribution) runs.push({ text: thing.attribution, font: LABEL, size: 0.034, color: palette.soft, leading: 1.2, above: 1.1 });
		return compose(runs, thing.width + 0.06, 620, 0.06);
	}
	const runs: Run[] = [];
	if (thing.kind === 'pointer') runs.push({ text: thing.block?.kind === 'map' ? t('A map') : t('A timeline'), font: LABEL, size: 0.03, color: palette.soft, leading: 1.2 });
	if (thing.title) runs.push({ text: typeset(thing.title), font: HEADING, size: thing.letter * 1.7, color: palette.ink, leading: 1.12, even: true, above: runs.length ? 0.2 : 0 });
	if (thing.cut) runs.push({ text: typeset(spoken(thing.cut)), font: READING, size: thing.letter, color: palette.ink, leading: 1.4, above: thing.title ? 0.35 : 0 });
	if (thing.kind === 'pointer') runs.push({ text: t('It opens on the exhibit’s own page.'), font: LABEL, size: 0.028, color: palette.soft, leading: 1.3, above: 1 });
	else if (thing.cut.length < thing.body.trim().length) runs.push({ text: t('There is more to read on the exhibit’s own page.'), font: LABEL, size: 0.026, color: palette.soft, leading: 1.3, above: 1 });
	return compose(runs, thing.width, 900);
}

/** Stands in for a thing that has no picture, as a catalog slip does on the exhibit's page. */
export function slip(thing: Thing, palette: Palette): Set {
	const { width, height } = thing.art ?? { width: 0.4, height: 0.54 };
	const sharp = 1200;
	const canvas = document.createElement('canvas');
	[canvas.width, canvas.height] = [width * sharp, height * sharp];
	const draw = canvas.getContext('2d')!;
	draw.fillStyle = palette.card;
	draw.fillRect(0, 0, canvas.width, canvas.height);
	const item = thing.entry!.thing;
	const inner = compose(
		[
			{ text: kindLabel(item.kind), font: `400 SIZE 'IBM Plex Mono', monospace`, size: 0.017, color: '#6b665c', leading: 1.2 },
			{ text: typeset(item.title), font: HEADING, size: 0.036, color: palette.cardInk, leading: 1.16, above: 0.5 },
			...(item.date_text ? [{ text: item.date_text, font: READING, size: 0.022, color: '#6b665c', leading: 1.2, above: 0.6 }] : [])
		],
		width - 0.08,
		sharp
	);
	draw.drawImage(inner.canvas, 0.04 * sharp, 0.05 * sharp);
	return { canvas, width, height };
}

/** Every card in a room on one sheet, so they are all drawn at once. Each has its place on it, from 0 to 1. */
export function cards(things: Thing[], palette: Palette): { canvas: HTMLCanvasElement; places: Map<Thing, [number, number, number, number]> } {
	const [wide, tall] = [512, Math.round((512 * CARD.height) / CARD.width)];
	const columns = things.length > 4 ? 4 : 2;
	const rows = Math.max(1, Math.ceil(things.length / columns));
	const canvas = document.createElement('canvas');
	[canvas.width, canvas.height] = [columns * wide, rows * tall];
	const draw = canvas.getContext('2d')!;
	const places = new Map<Thing, [number, number, number, number]>();
	const sharp = wide / CARD.width;
	things.forEach((thing, index) => {
		const [x, y] = [(index % columns) * wide, Math.floor(index / columns) * tall];
		draw.fillStyle = palette.card;
		draw.fillRect(x, y, wide, tall);
		const item = thing.entry!.thing;
		const set = compose(
			[
				{ text: typeset(item.title), font: `500 SIZE ${SERIF}`, size: 0.0125, color: palette.cardInk, leading: 1.18 },
				{ text: [item.creator, item.date_text].filter(Boolean).join(', '), font: `400 SIZE ${SANS}`, size: 0.0085, color: '#57524a', leading: 1.25, above: 0.45 },
				...(thing.shown ? [{ text: sayShown(thing.shown), font: `400 SIZE ${SANS}`, size: 0.0076, color: '#6f695f', leading: 1.25, above: 0.5 }] : [])
			],
			CARD.width - 0.024,
			sharp
		);
		draw.save();
		draw.beginPath();
		draw.rect(x, y, wide, tall - 0.006 * sharp);
		draw.clip();
		draw.drawImage(set.canvas, x + 0.012 * sharp, y + 0.009 * sharp);
		draw.restore();
		places.set(thing, [x / canvas.width, 1 - (y + tall) / canvas.height, (x + wide) / canvas.width, 1 - y / canvas.height]);
	});
	return { canvas, places };
}
