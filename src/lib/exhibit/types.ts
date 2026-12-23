/**
 * What an exhibit looks like to one reader, after every access check has been
 * made. The exhibit page and other websites that show the exhibit use exactly
 * this, so nothing that is not already allowed for that reader may be put here.
 */
import type { Streets } from '../shared/streets.ts';

export const EXHIBIT_BLOCK_KINDS = ['section', 'text', 'quote', 'item', 'gallery', 'compare', 'recording', 'map', 'timeline'] as const;
export type ExhibitBlockKind = (typeof EXHIBIT_BLOCK_KINDS)[number];

/** The first layout of each kind is its default. */
export const LAYOUTS = {
	section: ['plain', 'cover'],
	text: ['column', 'large'],
	quote: ['column', 'large'],
	item: ['wide', 'full', 'beside-left', 'beside-right'],
	gallery: ['wall', 'grid', 'strip'],
	compare: ['side'],
	recording: ['player'],
	map: ['wide'],
	timeline: ['line']
} as const satisfies Record<ExhibitBlockKind, readonly string[]>;

export type Look = 'light' | 'paper' | 'dark';

export interface ExhibitImage {
	/** Id for /file/[id]. Ask for `?size=web` to get the web-size copy. */
	id: string;
	/** Null when the size was never recorded. */
	width: number | null;
	height: number | null;
	alt: string;
}

export interface ExhibitMedia {
	id: string;
	type: 'audio' | 'video';
	/** Whether /i/[accession]/captions/[id] has a transcript this reader may read. */
	captions: boolean;
	/** The transcript lines between the block's start and end, in seconds. */
	lines: { at: number; end: number; speaker: string; text: string }[];
}

export interface ExhibitItem {
	accession: string;
	title: string;
	kind: string;
	creator: string;
	date_text: string;
	/** Sortable year or date, for the timeline. */
	date_sort: number | null;
	/** One line of credit and rights, ready to print. */
	credit: string;
	/** A warning to show before the picture or recording, if there is one. */
	content_note: string;
	/** Null when there is no picture, or this reader may not open it. */
	image: ExhibitImage | null;
	media: ExhibitMedia | null;
	/** Millimeters, once a steward has confirmed them. Only in an exhibit offered as a room. */
	size?: { height: number; width: number } | null;
	/** A 3D scan this reader may open. Only in an exhibit offered as a room. */
	model?: { id: string; bytes: number; facing: number } | null;
}

export interface ExhibitPlace {
	id: string;
	name: string;
	summary: string;
	point: { lat: number; lng: number; approximate: boolean } | null;
}

export interface Entry<T> {
	thing: T;
	caption: string;
}

export type ExhibitBlock =
	/** `cover` sets a picture behind or beside the room's title. */
	| {
			kind: 'section';
			anchor: string;
			layout: string;
			title: string;
			body: string;
			cover: ExhibitItem | null;
			/** Only in a tour: its number, and where to stand. */
			stop?: { n: number; place: { id: string; name: string } | null; landmark: string };
	  }
	| { kind: 'text'; layout: string; title: string; body: string }
	| { kind: 'quote'; layout: string; body: string; attribution: string; item: ExhibitItem | null; start: number | null }
	| { kind: 'item'; layout: string; title: string; body: string; item: Entry<ExhibitItem> }
	| { kind: 'gallery'; layout: string; title: string; body: string; items: Entry<ExhibitItem>[] }
	| { kind: 'compare'; layout: string; title: string; body: string; items: [Entry<ExhibitItem>, Entry<ExhibitItem>] }
	| { kind: 'recording'; layout: string; title: string; body: string; item: Entry<ExhibitItem>; start: number | null; end: number | null }
	| { kind: 'map'; layout: string; title: string; body: string; places: Entry<ExhibitPlace>[] }
	| { kind: 'timeline'; layout: string; title: string; body: string; items: Entry<ExhibitItem>[] };

/** What a walking tour has besides its blocks. Each stop is a section. */
export interface ExhibitTour {
	/** How many stops, how much there is to hear, how far it is. */
	facts: string;
	/** What to know before going. */
	care: string;
	/** Where the walk with a phone begins, for a tour that is walked. */
	walk: string | null;
	/** `point` is null where the place is kept off the map. */
	stops: { n: number; name: string; point: { lat: number; lng: number; approximate: boolean } | null }[];
	/** Longitude and latitude along the way, between the stops anyone may see exactly. */
	route: [lng: number, lat: number][] | null;
	/** Whether the drawing owes something to OpenStreetMap. */
	from_streets: boolean;
	/** Drawn under the way. Left out of the plain data. */
	streets?: Streets | null;
}

export interface ShownExhibit {
	/** Address on the archive, starting with a slash. */
	path: string;
	title: string;
	subtitle: string;
	summary: string;
	/** Markdown. Who made it, who gave to it, who paid for it. */
	credits: string;
	look: Look;
	cover: ExhibitItem | null;
	archive: string;
	collection: { slug: string; title: string };
	blocks: ExhibitBlock[];
	/** Offered as a room to walk through, with things larger than they are or at their real size. */
	room?: 'larger' | 'real';
	/** Set when this is a walking tour. */
	tour?: ExhibitTour;
}
