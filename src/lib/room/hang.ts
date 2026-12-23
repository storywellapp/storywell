/**
 * Hangs an exhibit in rooms. An exhibit goes in and positions come out, in
 * meters, with nothing here that draws. The order in the exhibit is the order on
 * the walls: along the left wall, across the far one, back along the right.
 *
 * The visitor walks away from us, toward smaller z. Each room opens into the next
 * through a doorway in its far wall, to the right of what hangs there.
 */
import { english, type Translate } from '../i18n/say.ts';
import type { Entry, ExhibitBlock, ExhibitItem, ShownExhibit } from '../exhibit/types.ts';
import { enlargement, type Shown, type Size } from './size.ts';

export type ThingKind = 'room' | 'text' | 'quote' | 'picture' | 'slip' | 'recording' | 'object' | 'pointer';

/** One thing to step to: a room as you enter it, or something in it. */
export interface Thing {
	/** Where it comes in the walk, from 0. */
	at: number;
	kind: ThingKind;
	room: number;
	/** Its middle. */
	x: number;
	y: number;
	z: number;
	/** Which way a visitor looks to see it: 0 is ahead, a quarter turn is left. */
	yaw: number;
	/** The whole of it, frame included. */
	width: number;
	height: number;
	/** The picture itself, inside its mat and frame. */
	art: { width: number; height: number; mat: number; rail: number } | null;
	shown: Shown | null;
	/** Among the pictures only: "Picture 4 of 14". */
	number: number | null;
	entry: Entry<ExhibitItem> | null;
	title: string;
	body: string;
	attribution: string;
	/** Longer words are cut on the wall, and whole on the exhibit's page. */
	cut: string;
	/** Letters on the wall, in meters. */
	letter: number;
	block: ExhibitBlock | null;
	/** The part of the exhibit's page this belongs to. */
	anchor: string;
}

export interface Doorway {
	/** Its middle. */
	x: number;
	width: number;
	height: number;
}

export interface Room {
	index: number;
	title: string;
	/** Lettering high on the far wall: where it starts and how wide it may run. */
	heading: { x: number; y: number; width: number; letter: number };
	left: number;
	right: number;
	/** The wall the visitor comes in by, and the one ahead. */
	near: number;
	far: number;
	height: number;
	entrance: Doorway | null;
	exit: Doorway | null;
	/** Somewhere to sit, where there is space for it. */
	bench: { x: number; z: number } | null;
	things: Thing[];
}

export interface Hall {
	rooms: Room[];
	things: Thing[];
	pictures: number;
	/** How much larger than life everything hangs. */
	times: number;
}

export const EYE = 1.56;
/** Where the middle of a picture hangs, as in most museums. */
const MIDDLE = 1.52;
export const WALL = 0.36;
const DOOR = { width: 1.55, height: 2.5 };
const CORNER = 0.6;
const GAP = 0.46;
const LONGEST = 13;
/** The largest anything may hang, in meters. */
const MOST = { height: 2.3, width: 3.4 };
/** What a card with a title takes on the wall beside a picture. */
export const CARD = { width: 0.19, height: 0.115, gap: 0.075 };

type Loose = Omit<Thing, 'at' | 'room' | 'x' | 'y' | 'z' | 'yaw' | 'number'> & { space: number; together: boolean };

const round = (value: number) => Number(value.toFixed(4));
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Cuts at the end of a sentence where there is one, or else at a word. */
export function shorten(words: string, most: number): string {
	const text = words.trim();
	if (text.length <= most) return text;
	const start = text.slice(0, most);
	const sentence = Math.max(start.lastIndexOf('. '), start.lastIndexOf('.\n'), start.lastIndexOf('? '), start.lastIndexOf('! '));
	if (sentence > most * 0.4) return start.slice(0, sentence + 1);
	return `${start.slice(0, Math.max(start.lastIndexOf(' '), most / 2)).replace(/[\s,;:]+$/, '')}…`;
}

const BLANK = { art: null, shown: null, entry: null, title: '', body: '', attribution: '', cut: '', letter: 0, block: null, together: false };

/** Width over height. The small copy of a paper has no size on record, so its real size answers, or the shape of a page. */
function shapeOf({ image, size }: ExhibitItem): number {
	if (image?.width && image.height) return image.width / image.height;
	return size ? size.width / size.height : 0.77;
}

/** How large something hangs. Things of unknown size all take up the same amount of wall. */
export function hungSize(size: Size | null | undefined, shape: number, times: number): { height: number; width: number; shown: Shown } {
	if (!size) {
		const steady = clamp(shape, 0.35, 3);
		const height = Math.sqrt(0.4 / steady);
		return { height: round(height), width: round(height * steady), shown: { how: 'unknown' } };
	}
	// The recorded size says how large, and the scan says what shape, so no picture is ever stretched.
	const long = (Math.max(size.height, size.width) / 1000) * times;
	let [height, width] = shape >= 1 ? [long / shape, long] : [long, long * shape];
	const over = Math.max(height / MOST.height, width / MOST.width, 1);
	[height, width] = [height / over, width / over];
	const shown: Shown = over > 1.001 ? (times / over >= 1.001 ? { how: 'times', times: Number((times / over).toFixed(1)) } : { how: 'smaller' }) : times > 1 ? { how: 'times', times } : { how: 'real' };
	return { height: round(height), width: round(width), shown };
}

export function hang(exhibit: ShownExhibit, t: Translate = english): Hall {
	const wanted = things(exhibit, t);
	const real = exhibit.room === 'real';
	const sizes = wanted.flatMap(({ list }) => list.flatMap((item) => ('item' in item && item.item.thing.size ? [item.item.thing.size] : [])));
	const times = real ? 1 : enlargement(sizes, { height: MOST.height * 1000, width: MOST.width * 1000 });

	const rooms: Room[] = [];
	const all: Thing[] = [];
	let pictures = 0;
	const parts = wanted.flatMap(({ title, anchor, list }, index) => {
		const loose = list.map((one) => size(one, times));
		return split(loose, index === 0).map((run, part) => ({ title: part ? t('{title}, continued', { title }) : title, anchor, run }));
	});

	let middle = 0;
	let near = 0;
	for (const [index, { title, anchor, run }] of parts.entries()) {
		const last = index === parts.length - 1;
		const plan = arrange(run, index === 0 ? 0 : 1, !last);
		const tallest = Math.max(0, ...run.map((thing) => thing.height));
		const height = round(Math.max(3.5, tallest + 1.15));
		const left = round(middle - plan.width / 2);
		const right = round(middle + plan.width / 2);
		const far = round(near - plan.depth);
		const exit = last ? null : { x: round(right - 0.5 - DOOR.width / 2), ...DOOR };
		const room: Room = {
			index,
			title,
			heading: { x: round(left + CORNER), y: round(Math.min(2.86, height - 0.62)), width: round(plan.width - CORNER * 2 - (last ? 0 : DOOR.width + 0.35)), letter: index ? 0.2 : 0.3 },
			left,
			right,
			near: round(near),
			far,
			height,
			entrance: index ? { x: round(middle), ...DOOR } : null,
			exit,
			bench: plan.width >= 5.8 && plan.depth >= 6 && !run.some((thing) => thing.kind === 'object') ? { x: round(middle), z: round(near - plan.depth * 0.52) } : null,
			things: []
		};
		const put = (thing: Omit<Thing, 'at' | 'room' | 'number'>) => {
			const made = { ...thing, at: all.length, room: index, number: thing.kind === 'picture' ? ++pictures : null };
			all.push(made);
			room.things.push(made);
		};
		put({ ...BLANK, kind: 'room', title, anchor, body: index ? '' : exhibit.summary, attribution: index ? '' : exhibit.subtitle, x: round(middle), y: EYE, z: round(near), yaw: 0, width: 0, height: 0 });
		for (const [wall, group] of plan.walls.entries()) {
			const from = [left, left, right][wall];
			// Along each wall from left to right as you face it.
			group.forEach(({ thing, along }) => {
				const { space: _space, together: _together, ...rest } = thing;
				const out = thing.kind === 'object' ? 0.62 : 0;
				const at =
					wall === 0
						? { x: from + out, z: near - along, yaw: Math.PI / 2 }
						: wall === 1
							? { x: from + along, z: far + out, yaw: 0 }
							: { x: from - out, z: far + along, yaw: -Math.PI / 2 };
				const y = thing.kind === 'object' ? 1.05 + thing.height / 2 : Math.max(MIDDLE, thing.height / 2 + 0.42);
				put({ ...rest, anchor, x: round(at.x), y: round(y), z: round(at.z), yaw: at.yaw });
			});
		}
		rooms.push(room);
		if (exit) middle = exit.x;
		near = far - WALL;
	}
	return { rooms, things: all, pictures, times };
}

/* ------------------------------------------------------- what there is to hang */

type Words = { words: Partial<Loose> & Pick<Loose, 'kind'> };
type Held = { item: Entry<ExhibitItem>; block: ExhibitBlock; title?: string; body?: string; together?: boolean };
type Wanted = Words | Held;

function things(exhibit: ShownExhibit, t: Translate) {
	const rooms: { title: string; anchor: string; list: Wanted[] }[] = [{ title: exhibit.title, anchor: '', list: [] }];
	const panel = (title: string, body: string, block: ExhibitBlock | null = null): Wanted[] => (title || body ? [{ words: { kind: 'text', title, body, block } }] : []);
	for (const block of exhibit.blocks) {
		if (block.kind === 'section') {
			rooms.push({ title: block.title || t('The next room'), anchor: block.anchor, list: panel('', block.body, block) });
			if (block.cover) rooms.at(-1)!.list.push({ item: { thing: block.cover, caption: '' }, block });
			continue;
		}
		const list = rooms.at(-1)!.list;
		if (block.kind === 'text') list.push(...panel(block.title, block.body, block));
		else if (block.kind === 'quote') list.push({ words: { kind: 'quote', body: block.body, attribution: block.attribution, block, entry: block.item && { thing: block.item, caption: '' } } });
		else if (block.kind === 'item' || block.kind === 'recording') list.push({ item: block.item, block, title: block.title, body: block.body });
		else if (block.kind === 'gallery' || block.kind === 'compare') {
			list.push(...panel(block.title, block.body, block), ...block.items.map((item, index) => ({ item, block, together: block.kind === 'compare' && index > 0 })));
		} else list.push({ words: { kind: 'pointer', title: block.title || (block.kind === 'map' ? t('On the map') : t('In order of time')), body: block.body, block } });
	}
	// The cover hangs at the entrance, unless it is waiting further in.
	const cover = exhibit.cover;
	const again = rooms.some(({ list }) => list.some((one) => 'item' in one && one.item.thing.accession === cover?.accession));
	if (cover?.image && !again) rooms[0].list.unshift({ item: { thing: cover, caption: '' }, block: exhibit.blocks[0] });
	return rooms;
}

const LONGEST_TEXT = 460;

function size(one: Wanted, times: number): Loose {
	if ('words' in one) {
		const { kind, title = '', body = '', attribution = '' } = one.words;
		if (kind === 'quote') {
			const cut = shorten(body, 420);
			const letter = cut.length < 90 ? 0.105 : cut.length < 180 ? 0.082 : 0.062;
			const width = cut.length < 90 ? 1.7 : 2.05;
			const lines = Math.ceil((cut.length * letter * 0.44) / width) + (attribution ? 1 : 0);
			return { ...BLANK, ...one.words, anchor: '', cut, letter, width, height: round(lines * letter * 1.32), space: width + 0.1 };
		}
		const cut = shorten(body, LONGEST_TEXT);
		const large = one.words.block?.kind === 'text' && one.words.block.layout === 'large' && cut.length < 220;
		const letter = large ? 0.058 : 0.04;
		const width = large ? 1.5 : cut.length > 200 ? 1.2 : 1.02;
		const lines = Math.ceil((cut.length * letter * 0.45) / width) + (cut.split(/\n\s*\n/).length - 1) * 0.6;
		return { ...BLANK, ...one.words, anchor: '', title, cut, letter, width, height: round(lines * letter * 1.42 + (title ? letter * 3.4 : 0) + (kind === 'pointer' ? 0.62 : 0)), space: width };
	}
	const { item, block, title = '', body = '', together = false } = one;
	const base = { ...BLANK, anchor: '', entry: item, block, title, body, together };
	const thing = item.thing;
	if (block.kind === 'recording') return { ...base, kind: 'recording', width: 0.62, height: 1.1, space: 0.9 };
	if (thing.model) {
		// Without a size it stands at one that suits its plinth, and the label says so.
		const known = thing.size ? hungSize(thing.size, thing.size.width / thing.size.height, times) : null;
		const over = known ? Math.max(1, known.height / 1.1, known.width / 0.9) : 1;
		const shown: Shown = !known ? { how: 'unknown' } : over > 1 ? hungSize(thing.size, thing.size!.width / thing.size!.height, times / over).shown : known.shown;
		return { ...base, kind: 'object', shown: over > 1 && times / over < 1 ? { how: 'smaller' } : over > 1 && shown.how === 'times' ? { how: 'times', times: Number((times / over).toFixed(1)) } : shown, width: round(known ? known.width / over : 0.42), height: round(known ? known.height / over : 0.42), space: 1.15 };
	}
	if (!thing.image) return { ...base, kind: 'slip', width: 0.46, height: 0.6, art: { width: 0.4, height: 0.54, mat: 0, rail: 0.03 }, space: 0.46 + CARD.gap + CARD.width };
	const { height, width, shown } = hungSize(thing.size, clamp(shapeOf(thing), 0.2, 5), times);
	const small = Math.min(height, width);
	const mat = Math.max(height, width) > 1.5 ? 0 : clamp(small * 0.17, 0.035, 0.105);
	const rail = clamp(Math.max(height, width) * 0.03, 0.016, 0.034);
	const edge = (mat + rail) * 2;
	return { ...base, kind: 'picture', shown, art: { width, height, mat: round(mat), rail: round(rail) }, width: round(width + edge), height: round(height + edge), space: round(width + edge + CARD.gap + CARD.width) };
}

/* ------------------------------------------------------------------- the walls */

interface Plan {
	width: number;
	depth: number;
	walls: { thing: Loose; along: number }[][];
}

const spread = (list: Loose[]) => list.reduce((sum, thing, index) => sum + thing.space + (index ? (thing.together ? GAP * 0.55 : GAP) : 0), 0);

/** The heading on the entrance wall is an exhibit's title, so nothing else hangs under it but what has to. */
function arrange(run: Loose[], from: 0 | 1, door: boolean): Plan {
	const total = spread(run);
	const widest = Math.max(0, ...run.map((thing) => thing.space));
	const taken = door ? DOOR.width + 0.5 + 0.3 : CORNER;
	const width = round(Math.max(from ? 5.4 : 6.2, Math.min(8.4, 4.9 + total * 0.17), widest + CORNER + taken));
	const across = width - CORNER - taken;
	for (let depth = from ? 4.8 : 5; ; depth += 0.2) {
		const along = depth - CORNER * 2;
		const walls = share(run, [along, across, along]);
		if (walls) return { width, depth: round(depth), walls: walls.map((list, wall) => space(list, [along, across, along][wall])) };
	}
}

/** Where to turn the corners, so the walls are as evenly filled as their lengths allow. Null when it does not fit. */
function share(run: Loose[], lengths: number[]): Loose[][] | null {
	let best: Loose[][] | null = null;
	let least = Infinity;
	for (let one = 0; one <= run.length; one++) {
		if (run[one]?.together) continue;
		for (let two = one; two <= run.length; two++) {
			if (run[two]?.together) continue;
			const walls = [run.slice(0, one), run.slice(one, two), run.slice(two)];
			const filled = walls.map((list, wall) => spread(list) / lengths[wall]);
			if (filled.some((share) => share > 1)) continue;
			// The wall ahead is what a visitor sees first, so it is never left bare.
			const cost = Math.max(filled[0], filled[1] * 0.92, filled[2]) + (walls[1].length || !run.length ? 0 : 5) + (walls[0].length < walls[2].length ? 0.05 : 0);
			if (cost < least) [least, best] = [cost, walls];
		}
	}
	return best;
}

function space(list: Loose[], length: number) {
	const loose = list.filter((thing, index) => index && !thing.together).length;
	const gap = clamp((length - spread(list)) / (loose + 2) + GAP, GAP, 1.25);
	const used = spread(list) + loose * (gap - GAP);
	let at = CORNER + (length - used) / 2;
	return list.map((thing, index) => {
		if (index) at += thing.together ? GAP * 0.55 : gap;
		// The card stands to the right of a picture, so the picture is a little left of its own middle.
		const along = at + thing.width / 2 + (thing.kind === 'picture' || thing.kind === 'slip' ? 0 : (thing.space - thing.width) / 2);
		at += thing.space;
		return { thing, along: round(along) };
	});
}

/** A long section becomes several rooms, none longer than a visitor would want to walk. */
function split(run: Loose[], first: boolean): Loose[][] {
	const side = LONGEST - CORNER * 2;
	const ahead = 8.4 - CORNER - DOOR.width - 0.8;
	const lengths = first ? [side * 0.6, ahead, side * 0.6] : [side, ahead, side];
	const out: Loose[][] = [[]];
	for (const thing of run) {
		const now = [...out.at(-1)!, thing];
		if (out.at(-1)!.length && !share(now, lengths)) out.push([thing]);
		else out[out.length - 1] = now;
	}
	// The last room gets its share, so nobody walks into one with a single picture in it.
	for (let last = out.at(-1)!, before = out.at(-2); before && spread(last) < spread(before) * 0.8; ) {
		let from = before.length - 1;
		while (from > 0 && before[from].together) from--;
		const moved = [...before.slice(from), ...last];
		if (from < 1 || !share(moved, lengths)) break;
		before.length = from;
		last.splice(0, last.length, ...moved);
	}
	return out;
}

/* ---------------------------------------------------------------- where to stand */

export interface Standing {
	x: number;
	y: number;
	z: number;
	yaw: number;
	pitch: number;
	/** How much is in view from top to bottom, in degrees. */
	fov: number;
}

/** Where a visitor stands to see something whole, always inside its room. `shape` is the width of the view over its height. */
export function standAt(hall: Hall, thing: Thing, shape: number): Standing {
	const room = hall.rooms[thing.room];
	if (thing.kind === 'room') {
		// Just inside the doorway, or against the wall at the very start, with as much of the room in view as will fit.
		const fov = shape < 1 ? 74 : 60;
		return { x: thing.x, y: EYE, z: round(room.entrance ? room.near - 0.05 : room.near - 0.12), yaw: 0, pitch: shape < 1 ? -0.02 : 0.015, fov };
	}
	const fov = shape < 0.8 ? 50 : 42;
	const half = Math.tan((fov * Math.PI) / 360);
	const card = thing.kind === 'picture' || thing.kind === 'slip' ? CARD.gap + CARD.width : 0;
	const wide = thing.width / 2 + (shape < 0.8 ? 0.06 : card + 0.1);
	const tall = thing.height / 2 + (thing.kind === 'object' ? 0.26 : 0.16);
	const across = thing.yaw === 0 ? room.near - room.far : room.right - room.left;
	const most = across - (thing.kind === 'object' ? 0.62 : 0) - 0.3;
	const words = thing.kind === 'text' || thing.kind === 'quote' || thing.kind === 'pointer';
	const away = clamp(Math.max(tall / half, wide / (half * shape)), Math.min(words ? 1.9 : 0.75, most), most);
	const y = thing.kind === 'object' ? thing.y + 0.2 : clamp(thing.y, 1.2, 1.75);
	return {
		x: round(thing.x + Math.sin(thing.yaw) * away),
		y: round(y),
		z: round(thing.z + Math.cos(thing.yaw) * away),
		yaw: thing.yaw,
		pitch: round(Math.atan2(thing.y - (thing.kind === 'object' ? 0.07 : 0) - y, away)),
		fov
	};
}
