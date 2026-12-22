/**
 * What the parts of an exhibit are called, what each one needs, and the
 * starting points for an empty exhibit. The Desk and the server share this, so
 * the page and the check behind it always say the same thing.
 */
import { LAYOUTS, type ExhibitBlockKind, type Look } from './types.ts';
import { parseTime } from '../shared/transcript.ts';

/** What the editor sends for one block. Items are named by number, places by id. */
export interface ExhibitBlockInput {
	kind: ExhibitBlockKind;
	layout?: string;
	title?: string;
	body?: string;
	attribution?: string;
	/** Seconds, or a time as a person writes it, such as "1:23". */
	start?: number | string | null;
	end?: number | string | null;
	entries?: { accession?: string; place_id?: string; caption?: string }[];
}

export const PART: Record<ExhibitBlockKind, { name: string; does: string }> = {
	section: { name: 'Room', does: 'Opens a new room with a title.' },
	text: { name: 'Text', does: 'A few paragraphs, like the text on a gallery wall.' },
	item: { name: 'One item', does: 'A picture, document or object from the collection, shown large.' },
	gallery: { name: 'Gallery', does: 'Several pictures together.' },
	compare: { name: 'Side by side', does: 'Two pictures to look at against each other.' },
	recording: { name: 'Recording', does: 'All or part of an interview or a film, with its words.' },
	quote: { name: 'Quote', does: 'A line worth stopping at, from a person or a record.' },
	map: { name: 'Map', does: 'Places from this collection, drawn on one map.' },
	timeline: { name: 'Timeline', does: 'Items in the order of their dates.' }
};

/** The kinds that go inside a room, in the order the Desk offers them. */
export const ADDABLE = ['text', 'item', 'gallery', 'recording', 'quote', 'compare', 'map', 'timeline'] as const satisfies readonly ExhibitBlockKind[];

export const LAYOUT_NAME: { [K in ExhibitBlockKind]: Record<(typeof LAYOUTS)[K][number], string> } = {
	section: { plain: 'Title on its own', cover: 'Title with a picture' },
	text: { column: 'Reading size', large: 'Large, for a few lines' },
	quote: { column: 'In the column', large: 'Large, across the page' },
	item: { wide: 'Wide', full: 'Edge to edge', 'beside-left': 'Picture left, words right', 'beside-right': 'Words left, picture right' },
	gallery: { wall: 'A wall, each at its own shape', grid: 'An even grid', strip: 'One row to move along' },
	compare: { side: 'Side by side' },
	recording: { player: 'Player with its words' },
	map: { wide: 'Wide' },
	timeline: { line: 'Along a line' }
};

export const LOOKS: { value: Look; name: string; does: string }[] = [
	{ value: 'light', name: 'Light', does: 'White walls and dark letters. It suits most things.' },
	{ value: 'paper', name: 'Paper', does: 'A warm page. It suits letters, documents and family papers.' },
	{ value: 'dark', name: 'Dark', does: 'A darkened room. It suits photographs and film.' }
];

export const MOST_BLOCKS = 300;
/** The most items or places each kind of block can hold. */
export const MOST_ENTRIES: Record<ExhibitBlockKind, number> = {
	section: 1,
	text: 0,
	quote: 1,
	item: 1,
	gallery: 60,
	compare: 2,
	recording: 1,
	map: 60,
	timeline: 100
};

/** Seconds from "1:23", "1:02:03", "83" or a number. Null when empty, undefined when it cannot be read. */
export function readSeconds(value: unknown): number | null | undefined {
	if (value === null || value === undefined) return null;
	if (typeof value === 'number') return Number.isFinite(value) && value >= 0 && value < 1e6 ? Math.floor(value) : undefined;
	if (typeof value !== 'string') return undefined;
	if (!value.trim()) return null;
	const ms = parseTime(value);
	return ms === null || ms >= 1e9 ? undefined : Math.floor(ms / 1000);
}

/** What a block still needs before visitors would see anything of it, or null if it is ready. */
export function missingFrom(block: { kind: ExhibitBlockKind; title: string; body: string; entries: number }): string | null {
	const { kind, entries } = block;
	const words = block.title.trim() || block.body.trim();
	if (kind === 'section') return block.title.trim() ? null : 'This room needs a name.';
	if (kind === 'text') return words ? null : 'This text is still empty.';
	if (kind === 'quote') return block.body.trim() ? null : 'Write the words you are quoting.';
	if (kind === 'item') return entries ? null : 'Choose an item.';
	if (kind === 'recording') return entries ? null : 'Choose a recording.';
	if (kind === 'compare') return entries === 2 ? null : entries === 1 ? 'Choose one more item to compare.' : 'Choose two items to compare.';
	if (kind === 'map') return entries ? null : 'Choose at least one place.';
	return entries ? null : 'Choose some items.';
}

/** An item as the Desk offers it, with what visitors would see of it. */
export interface PickItem {
	accession: string;
	title: string;
	kind: string;
	date_text: string;
	/** For the steward's own eyes: the picture as it is, whoever may see it. */
	thumb: string | null;
	media: { id: string; type: 'audio' | 'video' } | null;
	/** Whether visitors to this exhibit would see all of it, only its title, or nothing. */
	shows: 'all' | 'title' | 'nothing';
	/** Said plainly beside the item, when visitors would not see all of it. */
	note: string;
}

export interface PickPlace {
	id: string;
	name: string;
	shows: 'all' | 'title' | 'nothing';
	note: string;
}

export interface StartingPoint {
	key: string;
	name: string;
	does: string;
	look: Look;
	blocks: ExhibitBlockInput[];
}

/** Sensible empty parts, so that nobody faces a blank page. The words in them are left for the maker. */
export const STARTING_POINTS: StartingPoint[] = [
	{
		key: 'wall',
		name: 'Photographs on a wall',
		does: 'A few words, one picture shown large, then a wall of others. It suits a photographer, an album or a single event.',
		look: 'light',
		blocks: [
			{ kind: 'section', title: 'The photographs' },
			{ kind: 'text', layout: 'large' },
			{ kind: 'item', layout: 'full' },
			{ kind: 'gallery', layout: 'wall' },
			{ kind: 'text' }
		]
	},
	{
		key: 'life',
		name: 'A life or a family in order',
		does: 'Three rooms that follow the years, with papers, pictures and a timeline. It suits a person, a family or an organization.',
		look: 'paper',
		blocks: [
			{ kind: 'section', title: 'Beginnings' },
			{ kind: 'text' },
			{ kind: 'item', layout: 'beside-left' },
			{ kind: 'section', title: 'The middle years' },
			{ kind: 'text' },
			{ kind: 'gallery', layout: 'grid' },
			{ kind: 'quote' },
			{ kind: 'section', title: 'What was left' },
			{ kind: 'timeline' },
			{ kind: 'text' }
		]
	},
	{
		key: 'voices',
		name: 'Voices and places',
		does: 'Parts of recorded interviews beside the places they speak about. It suits oral histories and neighborhoods.',
		look: 'light',
		blocks: [
			{ kind: 'section', title: 'The voices' },
			{ kind: 'text' },
			{ kind: 'recording' },
			{ kind: 'quote', layout: 'large' },
			{ kind: 'section', title: 'The places' },
			{ kind: 'map' },
			{ kind: 'item', layout: 'beside-right' }
		]
	}
];
