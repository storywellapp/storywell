import { canSeeEntity, entityClause, type Access, type Viewer } from './access.ts';
import { all, one } from './db.ts';
import { featureOn } from './features.ts';
import { itemFor, itemsFor, type ShownItem } from './stories.ts';
import { shownPoint, validCoordinates, type Point } from '../shared/geo.ts';

export type Precision = 'exact' | 'approximate' | 'hidden';

export interface PlaceRow {
	id: string;
	collection_id: string;
	name: string;
	summary: string;
	lat: number | null;
	lng: number | null;
	precision: Precision;
	access: Access;
	circle_id: string | null;
	status: 'draft' | 'review' | 'published';
	submitted_by: string | null;
	created_by: string | null;
	created_at: number;
	updated_at: number;
	revision: number;
}

export interface TourRow {
	id: string;
	collection_id: string;
	slug: string;
	title: string;
	summary: string;
	length_note: string;
	care_note: string;
	/** How people get from stop to stop. 'anywhere' has no route to follow. */
	travel: 'walk' | 'drive' | 'anywhere';
	credits: string;
	access: Access;
	circle_id: string | null;
	status: 'draft' | 'review' | 'published';
	submitted_by: string | null;
	created_by: string | null;
	created_at: number;
	updated_at: number;
	revision: number;
}

export interface StopRow {
	id: string;
	tour_id: string;
	sort: number;
	place_id: string;
	title: string;
	body: string;
	item_id: string | null;
	at: number | null;
	/** What to look for, so that somebody can find the spot without a map. */
	landmark: string;
	/** How to get from here to the next stop. */
	onward: string;
	sources: string;
	arrive_m: number | null;
	voice_item_id: string | null;
	voice_start_s: number | null;
	voice_end_s: number | null;
}

/**
 * Reads coordinates however people have them: "33.77, -84.43", a Google Maps
 * or OpenStreetMap link, or a geo: address.
 */
export function parseCoordinates(input: string): Point | null {
	const text = input.trim();
	if (!text) return null;
	const patterns = [
		/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
		/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
		/[?&](?:q|query|ll|center|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
		/mlat=(-?\d+(?:\.\d+)?)&mlon=(-?\d+(?:\.\d+)?)/,
		/#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/,
		/^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i,
		/^\(?\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*\)?$/
	];
	for (const pattern of patterns) {
		const match = text.match(pattern);
		if (!match) continue;
		const lat = Number(match[1]);
		const lng = Number(match[2]);
		if (validCoordinates(lat, lng)) return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
	}
	return null;
}

export interface MapPoint {
	id: string;
	name: string;
	lat: number;
	lng: number;
	approximate: boolean;
	n?: number;
}

/** Published places a reader may see, with only the point their precision allows. */
export async function visiblePlaces(db: D1Database, viewer: Viewer, collectionId: string) {
	const access = entityClause(viewer, 'place');
	const rows = await all<PlaceRow>(db, `SELECT * FROM place WHERE collection_id = ? AND ${access.sql} ORDER BY name COLLATE NOCASE`, [
		collectionId,
		...access.params
	]);
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		summary: row.summary,
		status: row.status,
		point: shownPoint(row.precision, row.lat, row.lng)
	}));
}

export async function placeForPage(db: D1Database, viewer: Viewer, id: string) {
	const place = await one<PlaceRow>(db, `SELECT * FROM place WHERE id = ? AND ${featureOn('place', 'places')}`, [id]);
	if (!place || !canSeeEntity(viewer, place)) return null;
	const links = await all<{ item_id: string; note: string }>(db, 'SELECT item_id, note FROM item_place WHERE place_id = ?', [place.id]);
	const cache = new Map<string, ShownItem | null>();
	const items: (ShownItem & { note: string })[] = [];
	for (const link of links) {
		const item = await itemFor(db, viewer, link.item_id, cache);
		if (item) items.push({ ...item, note: link.note });
	}
	const access = entityClause(viewer, 'tour');
	const found = await all<{ id: string; slug: string; title: string }>(
		db,
		`SELECT id, slug, title FROM tour WHERE id IN (SELECT tour_id FROM tour_stop WHERE place_id = ?) AND ${access.sql} ORDER BY title LIMIT 10`,
		[place.id, ...access.params]
	);
	// The number is the one this reader will see on the tour. Stops at places kept
	// from them are not counted there, so the position in the table would be wrong.
	const tours: { slug: string; title: string; n: number }[] = [];
	for (const { id: tourId, slug, title } of found) {
		const stop = (await stopRowsFor(db, viewer, tourId)).findIndex((row) => row.id === place.id);
		if (stop >= 0) tours.push({ slug, title, n: stop + 1 });
	}
	return { place, point: shownPoint(place.precision, place.lat, place.lng), items, tours };
}

export interface ShownStop {
	n: number;
	title: string;
	body: string;
	place: { id: string; name: string; summary: string; point: ReturnType<typeof shownPoint> };
	item: ShownItem | null;
	at: number | null;
}

type StopAtPlace = PlaceRow &
	Pick<StopRow, 'landmark' | 'onward' | 'sources' | 'arrive_m' | 'voice_item_id' | 'voice_start_s' | 'voice_end_s'> & {
		stop_id: string;
		stop_title: string;
		stop_body: string;
		stop_item: string | null;
		stop_at: number | null;
	};

/** The stops one reader will meet, in order. Those at places they may not see are not among them. */
async function stopRowsFor(db: D1Database, viewer: Viewer, tourId: string): Promise<StopAtPlace[]> {
	const rows = await all<StopAtPlace>(
		db,
		`SELECT place.*, tour_stop.id AS stop_id, tour_stop.title AS stop_title, tour_stop.body AS stop_body, tour_stop.item_id AS stop_item, tour_stop.at AS stop_at,
			tour_stop.landmark, tour_stop.onward, tour_stop.sources, tour_stop.arrive_m, tour_stop.voice_item_id, tour_stop.voice_start_s, tour_stop.voice_end_s
		 FROM tour_stop JOIN place ON place.id = tour_stop.place_id WHERE tour_stop.tour_id = ? ORDER BY tour_stop.sort`,
		[tourId]
	);
	return rows.filter((row) => canSeeEntity(viewer, row));
}

export interface StopParts extends Pick<StopRow, 'id' | 'landmark' | 'onward' | 'sources' | 'arrive_m' | 'voice_item_id' | 'voice_start_s' | 'voice_end_s'> {}

/** A tour as one reader may see it. Stops at places they may not see drop out. `parts` is for the server only: it names items nobody has checked yet. */
export async function stopsFor(db: D1Database, viewer: Viewer, tourId: string): Promise<(ShownStop & { parts: StopParts })[]> {
	const rows = await stopRowsFor(db, viewer, tourId);
	const items = await itemsFor(db, viewer, rows.flatMap((row) => row.stop_item ?? []));
	return rows.map((row, index) => {
		const item = (row.stop_item && items.get(row.stop_item)) || null;
		const { stop_id: id, landmark, onward, sources, arrive_m, voice_item_id, voice_start_s, voice_end_s } = row;
		return {
			n: index + 1,
			title: row.stop_title || row.name,
			body: row.stop_body,
			place: { id: row.id, name: row.name, summary: row.summary, point: shownPoint(row.precision, row.lat, row.lng) },
			item,
			at: item?.canListen ? row.stop_at : null,
			parts: { id, landmark, onward, sources, arrive_m, voice_item_id, voice_start_s, voice_end_s }
		};
	});
}

/** Short codes for printing. No letters that are easy to confuse. */
const CODE_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export function markerCode(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	return [...bytes].map((byte) => CODE_LETTERS[byte % CODE_LETTERS.length]).join('');
}

export const TARGETS = ['place', 'tour', 'story', 'item', 'exhibit'] as const;
const PAGES = { tour: 'tours', story: 'stories', exhibit: 'exhibits' } as const;
const PART = { tour: 'places', story: 'stories', exhibit: 'exhibits' } as const;
export type Target = (typeof TARGETS)[number];

/** Where a marker leads today, or null if it leads nowhere this reader may go. */
export async function markerTarget(db: D1Database, viewer: Viewer, type: Target, id: string): Promise<string | null> {
	if (type === 'place') {
		const place = await one<PlaceRow>(db, `SELECT * FROM place WHERE id = ? AND ${featureOn('place', 'places')}`, [id]);
		return place && canSeeEntity(viewer, place) ? `/p/${place.id}` : null;
	}
	if (type === 'item') {
		const item = await itemFor(db, viewer, id);
		return item ? `/i/${item.accession}` : null;
	}
	const row = await one<{ slug: string; collection_slug: string; collection_id: string; status: string; access: Access; circle_id: string | null }>(
		db,
		`SELECT ${type}.slug, collection.slug AS collection_slug, ${type}.collection_id, ${type}.status, ${type}.access, ${type}.circle_id
		 FROM ${type} JOIN collection ON collection.id = ${type}.collection_id
		 WHERE ${type}.id = ? AND ${featureOn(type, PART[type])}`,
		[id]
	);
	if (!row || !canSeeEntity(viewer, row)) return null;
	return `/c/${row.collection_slug}/${PAGES[type]}/${row.slug}`;
}
