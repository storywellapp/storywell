import { canSeeEntity, entityClause, type Access, type Viewer } from './access.ts';
import { all, one } from './db.ts';
import { featureOn } from './features.ts';
import { itemFor, type ShownItem } from './stories.ts';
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
	const tours = await all<{ slug: string; title: string; n: number }>(
		db,
		`SELECT tour.slug, tour.title, MIN(tour_stop.sort) AS n FROM tour JOIN tour_stop ON tour_stop.tour_id = tour.id
		 WHERE tour_stop.place_id = ? AND ${access.sql} GROUP BY tour.id ORDER BY tour.title`,
		[place.id, ...access.params]
	);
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

/** A tour as one reader may see it. Stops at places they may not see drop out. */
export async function stopsFor(db: D1Database, viewer: Viewer, tourId: string): Promise<ShownStop[]> {
	const rows = await all<StopRow & PlaceRow & { stop_title: string; stop_body: string; stop_item: string | null; stop_at: number | null }>(
		db,
		`SELECT place.*, tour_stop.title AS stop_title, tour_stop.body AS stop_body, tour_stop.item_id AS stop_item, tour_stop.at AS stop_at, tour_stop.sort
		 FROM tour_stop JOIN place ON place.id = tour_stop.place_id WHERE tour_stop.tour_id = ? ORDER BY tour_stop.sort`,
		[tourId]
	);
	const cache = new Map<string, ShownItem | null>();
	const out: ShownStop[] = [];
	for (const row of rows) {
		if (!canSeeEntity(viewer, row)) continue;
		const item = await itemFor(db, viewer, row.stop_item, cache);
		out.push({
			n: out.length + 1,
			title: row.stop_title || row.name,
			body: row.stop_body,
			place: { id: row.id, name: row.name, summary: row.summary, point: shownPoint(row.precision, row.lat, row.lng) },
			item,
			at: item?.canListen ? row.stop_at : null
		});
	}
	return out;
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
