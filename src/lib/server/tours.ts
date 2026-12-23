import { error } from '@sveltejs/kit';
import { canSeeEntity, isSteward, recordClause, type Viewer } from './access.ts';
import { mapFor } from './basemap.ts';
import { oldMapsFor } from './old-maps.ts';
import { routeFor } from './routes.ts';
import { collectionBySlug, readFeatures } from './collections.ts';
import { all, one } from './db.ts';
import { exhibitItems } from './exhibits.ts';
import { chooseFiles } from './files.ts';
import { stopsFor, type ShownStop, type TourRow } from './places.ts';
import { streetsFor } from './streets.ts';
import type { ExhibitItem } from '../exhibit/types.ts';
import { readEmbedSites } from '../shared/embed.ts';
import { ARRIVE, guessView, numbersIn, sourceLines, type View } from '../shared/walk.ts';

export type PictureRole = 'picture' | 'then' | 'now' | 'around';

export interface PictureRow {
	stop_id: string;
	sort: number;
	role: PictureRole;
	item_id: string;
	caption: string;
	zoom: number;
	shift_x: number;
	shift_y: number;
}

export interface StopVoice {
	accession: string;
	title: string;
	credit: string;
	note: string;
	media: { id: string; type: 'audio' | 'video' };
	/** The part to play, in seconds. */
	start: number;
	end: number | null;
	/** The open words of that part, and never a line that is private or that nobody has checked. */
	lines: { at: number; end: number; speaker: string; text: string }[];
	bytes: number;
}

export interface StopPicture {
	accession: string;
	title: string;
	date: string;
	caption: string;
	credit: string;
	/** Something to read before looking. */
	note: string;
	image: { id: string; width: number | null; height: number | null; alt: string };
	/** A view of something, which can fill the window. A page or a plan is shown whole instead. */
	scenic: boolean;
	bytes: number;
	zoom: number;
	shift_x: number;
	shift_y: number;
}

export interface TourStop extends ShownStop {
	landmark: string;
	onward: string;
	/** The size of the small picture on the item's card. */
	thumbBytes: number;
	/** How close counts as arriving, in meters. Null when only the walker can say. */
	arrive: number | null;
	voice: StopVoice | null;
	pictures: StopPicture[];
	pair: { then: StopPicture; now: StopPicture } | null;
	around: (StopPicture & { view: View }) | null;
	/** One to a line, in Markdown, with links to the items this reader may see. */
	sources: string[];
}

/**
 * Adds the voice, pictures and sources to each stop. They come from the same
 * place as an exhibit's, so every check is the same one: a withdrawn or closed
 * item, a private stretch or a held-back original is simply missing, and the
 * stop keeps its text.
 */
async function fillStops(db: D1Database, viewer: Viewer, tour: TourRow): Promise<TourStop[]> {
	const stops = await stopsFor(db, viewer, tour.id);
	const rows = await all<PictureRow>(
		db,
		'SELECT tour_picture.* FROM tour_picture JOIN tour_stop ON tour_stop.id = tour_picture.stop_id WHERE tour_stop.tour_id = ? ORDER BY tour_picture.stop_id, tour_picture.sort',
		[tour.id]
	);
	const met = new Set(stops.map((stop) => stop.parts.id));
	const pictures = rows.filter((row) => met.has(row.stop_id));
	const items = await exhibitItems(db, viewer, [...pictures.map((row) => row.item_id), ...stops.flatMap((stop) => stop.parts.voice_item_id ?? [])], { lines: true });
	const files = [...[...items.values()].flatMap((item) => [item.image?.id, item.media?.id]), ...stops.map((stop) => stop.item?.thumb)].flatMap((id) => id ?? []);
	const numbers = numbersIn([...stops.map((stop) => stop.parts.sources), tour.credits].join('\n'));
	const record = recordClause(viewer);
	const [served, views, named] = await Promise.all([
		chooseFiles(db, viewer, files, { original: false, size: 'web' }),
		all<{ file_id: string; degrees_h: number | null; degrees_v: number | null; facing: number }>(
			db,
			"SELECT file_id, degrees_h, degrees_v, facing FROM file_view WHERE kind = 'around' AND file_id IN (SELECT value FROM json_each(?))",
			[JSON.stringify(files)]
		),
		numbers.length
			? all<{ accession: string; title: string; seen: number }>(
					db,
					`SELECT accession, title, (status != 'withdrawn' AND ${record.sql}) AS seen FROM item WHERE collection_id = ? AND accession IN (SELECT value FROM json_each(?))`,
					[...record.params, tour.collection_id, JSON.stringify(numbers)]
				)
			: []
	]);
	const titles = new Map(named.filter((item) => item.seen).map((item) => [item.accession, item.title]));
	const closed = new Set(named.filter((item) => !item.seen).map((item) => item.accession));
	const bytes = (id: string) => served.get(id)?.size ?? 0;

	const picture = (row: PictureRow | undefined): StopPicture | null => {
		const item = row && items.get(row.item_id);
		if (!row || !item?.image) return null;
		return {
			...about(item),
			date: item.date_text,
			caption: row.caption,
			image: item.image,
			scenic: ['photograph', 'artwork', 'print', 'video', 'object', 'sculpture'].includes(item.kind),
			bytes: bytes(item.image.id),
			zoom: row.zoom,
			shift_x: row.shift_x,
			shift_y: row.shift_y
		};
	};

	return stops.map(({ parts, ...stop }) => {
		const mine = pictures.filter((row) => row.stop_id === parts.id);
		const pick = (role: PictureRole) => picture(mine.find((row) => row.role === role));
		const [then, now, around] = [pick('then'), pick('now'), pick('around')];
		const plain = mine.filter((row) => row.role === 'picture').flatMap((row) => picture(row) ?? []);
		const view = views.find((row) => row.file_id === around?.image.id);
		const guess = guessView(around?.image.width ?? null, around?.image.height ?? null);
		const voice = parts.voice_item_id ? items.get(parts.voice_item_id) : undefined;
		const [start, end] = [parts.voice_start_s ?? 0, parts.voice_end_s];
		return {
			...stop,
			landmark: parts.landmark,
			onward: parts.onward,
			thumbBytes: stop.item?.thumb ? bytes(stop.item.thumb) : 0,
			arrive: stop.place.point && !stop.place.point.approximate ? (parts.arrive_m ?? ARRIVE) : null,
			voice: voice?.media
				? {
						...about(voice),
						media: { id: voice.media.id, type: voice.media.type },
						start,
						end,
						lines: voice.media.lines.filter((line) => line.end > start && (end === null || line.at < end)),
						bytes: bytes(voice.media.id)
					}
				: null,
			// Half of a pair is still a picture.
			pictures: [...(then && now ? [] : [then ?? now].flatMap((one) => one ?? [])), ...plain],
			pair: then && now ? { then, now } : null,
			around: around && { ...around, view: view ? { h: view.degrees_h ?? guess.h, v: view.degrees_v ?? guess.v, facing: view.facing } : guess },
			sources: sourceLines(parts.sources, titles, closed)
		};
	});
}

const about = (item: ExhibitItem) => ({ accession: item.accession, title: item.title, credit: item.credit, note: item.content_note });

export async function loadTour(db: D1Database, viewer: Viewer, slug: string, tourSlug: string) {
	const collection = await collectionBySlug(db, slug);
	if (!readFeatures(collection.features).places) error(404, 'We could not find that.');
	const tour = await one<TourRow>(db, 'SELECT * FROM tour WHERE collection_id = ? AND slug = ?', [collection.id, tourSlug]);
	if (!tour || !canSeeEntity(viewer, tour)) error(404, 'We could not find that.');
	const [stops, streets, source, way, overlays] = await Promise.all([
		fillStops(db, viewer, tour),
		streetsFor(db, collection.id, tour.id),
		mapFor(db, viewer, collection.id, tour.id),
		routeFor(db, tour.id),
		oldMapsFor(db, viewer, { collectionId: collection.id, tourId: tour.id })
	]);
	return {
		collection: { slug: collection.slug, title: collection.title },
		tour: {
			id: tour.id,
			slug: tour.slug,
			title: tour.title,
			summary: tour.summary,
			length_note: tour.length_note,
			care_note: tour.care_note,
			travel: tour.travel,
			credits: tour.credits,
			status: tour.status,
			access: tour.access
		},
		stops,
		streets,
		/** For ArchiveMap. Every part is null or empty when there is nothing this reader may see. */
		map: { source, ...way, overlays },
		steward: isSteward(viewer, collection.id),
		shareable: tour.status === 'published' && tour.access === 'public' && readEmbedSites(collection.embed_sites).length > 0
	};
}
