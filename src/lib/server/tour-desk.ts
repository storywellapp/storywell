import { error, type RequestEvent } from '@sveltejs/kit';
import { isSteward, type Viewer } from './access.ts';
import { all, newId, one, stmt } from './db.ts';
import { exhibitItems, HAS_MEDIA, itemsToPick } from './exhibits.ts';
import { requireFeature } from './features.ts';
import { requireMember } from './guards.ts';
import type { StopRow, TourRow } from './places.ts';
import type { PictureRole, PictureRow } from './tours.ts';
import { readSeconds, type PickItem } from '../exhibit/parts.ts';
import { guessView, type View } from '../shared/walk.ts';

export const MOST_PICTURES = 8;
const ROLES: PictureRole[] = ['picture', 'then', 'now', 'around'];

/** The tour in this address, for one of its stewards. To anyone else it does not exist. */
export async function deskTour(event: RequestEvent) {
	const viewer = requireMember(event);
	const db = event.locals.db;
	const tour = await one<TourRow>(db, 'SELECT * FROM tour WHERE id = ?', [event.params.id ?? '']);
	if (!tour || !isSteward(viewer, tour.collection_id)) error(404, 'We could not find that.');
	await requireFeature(db, tour.collection_id, 'places');
	return { viewer, tour, db };
}

/** What the editor needs to know about a chosen item beyond its line in the picker. */
export interface Inside {
	image: { id: string; width: number | null; height: number | null } | null;
	/** The picture as it was sent in, to make a wider copy from. */
	original: { id: string; name: string; mime: string; width: number | null } | null;
	view: View;
	lines: { at: number; end: number; speaker: string; text: string }[];
}

export interface DeskPicture extends Pick<PictureRow, 'role' | 'caption' | 'zoom' | 'shift_x' | 'shift_y'> {
	item: PickItem;
	inside: Inside;
}

export interface DeskStop extends Pick<StopRow, 'place_id' | 'title' | 'body' | 'at' | 'landmark' | 'onward' | 'sources' | 'arrive_m'> {
	accession: string;
	voice: { item: PickItem; inside: Inside; start: number | null; end: number | null } | null;
	pictures: DeskPicture[];
}

export async function lookInsideItems(db: D1Database, viewer: Viewer, itemIds: string[]): Promise<Map<string, Inside>> {
	const items = await exhibitItems(db, viewer, itemIds, { lines: true });
	const images = JSON.stringify([...items.values()].flatMap((item) => item.image?.id ?? []));
	const [views, originals] = await Promise.all([
		all<{ file_id: string; degrees_h: number | null; degrees_v: number | null; facing: number }>(
			db,
			"SELECT file_id, degrees_h, degrees_v, facing FROM file_view WHERE kind = 'around' AND file_id IN (SELECT value FROM json_each(?))",
			[images]
		),
		all<{ id: string; name: string; mime: string; width: number | null }>(
			db,
			"SELECT file.id, file.name, blob.mime, file.width FROM file JOIN blob ON blob.sha256 = file.sha256 WHERE file.role = 'original' AND file.id IN (SELECT value FROM json_each(?))",
			[images]
		)
	]);
	return new Map(
		[...items].map(([id, item]) => {
			const guess = guessView(item.image?.width ?? null, item.image?.height ?? null);
			const view = views.find((row) => row.file_id === item.image?.id);
			return [
				id,
				{
					image: item.image && { id: item.image.id, width: item.image.width, height: item.image.height },
					original: originals.find((file) => file.id === item.image?.id) ?? null,
					view: view ? { h: view.degrees_h ?? guess.h, v: view.degrees_v ?? guess.v, facing: view.facing } : guess,
					lines: item.media?.lines ?? []
				}
			];
		})
	);
}

export async function stopsForDesk(db: D1Database, viewer: Viewer, tour: TourRow): Promise<DeskStop[]> {
	const [stops, pictures] = await Promise.all([
		all<StopRow & { accession: string | null }>(
			db,
			'SELECT tour_stop.*, item.accession FROM tour_stop LEFT JOIN item ON item.id = tour_stop.item_id WHERE tour_id = ? ORDER BY sort',
			[tour.id]
		),
		all<PictureRow>(db, 'SELECT tour_picture.* FROM tour_picture JOIN tour_stop ON tour_stop.id = tour_picture.stop_id WHERE tour_stop.tour_id = ? ORDER BY stop_id, tour_picture.sort', [tour.id])
	]);
	const ids = [...stops.flatMap((stop) => stop.voice_item_id ?? []), ...pictures.map((row) => row.item_id)];
	const [picks, insides] = ids.length ? await Promise.all([itemsToPick(db, tour, ids), lookInsideItems(db, viewer, ids)]) : [new Map<string, PickItem>(), new Map<string, Inside>()];
	const empty: Inside = { image: null, original: null, view: guessView(null, null), lines: [] };
	return stops.map((stop) => {
		const { place_id, title, body, at, landmark, onward, sources, arrive_m } = stop;
		const voice = stop.voice_item_id ? picks.get(stop.voice_item_id) : undefined;
		return {
			place_id,
			title,
			body,
			at,
			landmark,
			onward,
			sources,
			arrive_m,
			accession: stop.accession ?? '',
			voice: voice ? { item: voice, inside: insides.get(stop.voice_item_id!) ?? empty, start: stop.voice_start_s, end: stop.voice_end_s } : null,
			pictures: pictures
				.filter((row) => row.stop_id === stop.id && picks.has(row.item_id))
				.map(({ role, item_id, caption, zoom, shift_x, shift_y }) => ({ role, caption, zoom, shift_x, shift_y, item: picks.get(item_id)!, inside: insides.get(item_id) ?? empty }))
		};
	});
}

interface StopInput {
	place_id?: unknown;
	title?: unknown;
	body?: unknown;
	accession?: unknown;
	at?: unknown;
	landmark?: unknown;
	onward?: unknown;
	sources?: unknown;
	arrive_m?: unknown;
	voice?: { accession?: unknown; start?: unknown; end?: unknown } | null;
	pictures?: { role?: unknown; accession?: unknown; caption?: unknown; zoom?: unknown; shift_x?: unknown; shift_y?: unknown; view?: { h?: unknown; v?: unknown; facing?: unknown } | null }[];
}

type CleanStop = Omit<StopRow, 'id' | 'tour_id' | 'sort'> & { pictures: Omit<PictureRow, 'stop_id' | 'sort'>[] };
export interface CleanStops {
	stops: CleanStop[];
	views: { file: string; view: View }[];
}

const words = (value: unknown, most: number) => (value === undefined || value === null ? '' : String(value)).trim().slice(0, most);
const within = (value: unknown, least: number, most: number, usual: number) => {
	const number = Number(value ?? NaN);
	return Number.isFinite(number) ? Math.min(most, Math.max(least, number)) : usual;
};

/** Checks what the editor sent. Everything but the place is optional. */
export async function cleanStops(db: D1Database, viewer: Viewer, tour: TourRow, source: string): Promise<CleanStops | { problem: string }> {
	let input: StopInput[];
	try {
		input = JSON.parse(source || '[]');
		if (!Array.isArray(input) || input.length > 100 || input.some((stop) => typeof stop !== 'object' || !stop)) throw new Error();
	} catch {
		return { problem: 'The stops could not be read. Reload the page and try again.' };
	}
	const known = new Set(
		(
			await all<{ id: string }>(db, 'SELECT id FROM place WHERE collection_id = ? AND id IN (SELECT value FROM json_each(?))', [
				tour.collection_id,
				JSON.stringify(input.map((stop) => String(stop.place_id ?? '')))
			])
		).map((place) => place.id)
	);
	if (input.some((stop) => !known.has(String(stop.place_id)))) return { problem: 'Every stop needs a place from this collection.' };

	const picturesOf = (stop: StopInput) => (Array.isArray(stop.pictures) ? stop.pictures : []).filter((one) => one && words(one.accession, 40));
	const numbers = [...new Set(input.flatMap((stop) => [words(stop.accession, 40), words(stop.voice?.accession, 40), ...picturesOf(stop).map((one) => words(one.accession, 40))]).filter(Boolean))];
	const items = new Map(
		numbers.length
			? (
					await all<{ id: string; accession: string; sounds: number }>(
						db,
						`SELECT item.id, item.accession, ${HAS_MEDIA} AS sounds FROM item WHERE item.collection_id = ? AND item.accession IN (SELECT value FROM json_each(?))`,
						[tour.collection_id, JSON.stringify(numbers)]
					)
				).map((item) => [item.accession, item])
			: []
	);
	const missing = numbers.find((accession) => !items.has(accession));
	if (missing) return { problem: `There is no item ${missing} in this collection.` };

	const stops: CleanStop[] = [];
	const around: { item: string; view: View }[] = [];
	for (const [index, stop] of input.entries()) {
		const here = `Stop ${index + 1}`;
		const at = Number(stop.at);
		const voice = items.get(words(stop.voice?.accession, 40));
		if (voice && !voice.sounds) return { problem: `${here}: ${voice.accession} has no sound to play.` };
		const [start, end] = voice ? [readSeconds(stop.voice!.start), readSeconds(stop.voice!.end)] : [null, null];
		if (start === undefined || end === undefined) return { problem: `${here}: write the start and end of the recording as minutes and seconds, such as 1:23.` };
		if (end !== null && end <= (start ?? 0)) return { problem: `${here}: the recording has to end after it starts.` };
		const pictures = picturesOf(stop).map((one) => ({
			role: ROLES.find((role) => role === one.role) ?? ('picture' as const),
			item_id: items.get(words(one.accession, 40))!.id,
			caption: words(one.caption, 500),
			zoom: within(one.zoom, 0.25, 4, 1),
			shift_x: within(one.shift_x, -1, 1, 0),
			shift_y: within(one.shift_y, -1, 1, 0),
			view: one.view
		}));
		if (pictures.length > MOST_PICTURES) return { problem: `${here} has more than ${MOST_PICTURES} pictures. Choose the ones that matter most.` };
		if ((['then', 'now', 'around'] as const).some((role) => pictures.filter((one) => one.role === role).length > 1)) return { problem: `${here} can have one picture of each kind: then, now, and one to look around in.` };
		for (const { role, item_id, view } of pictures) {
			if (role === 'around' && view) around.push({ item: item_id, view: { h: within(view.h, 30, 360, 360), v: within(view.v, 20, 180, 180), facing: within(view.facing, -180, 180, 0) } });
		}
		stops.push({
			place_id: String(stop.place_id),
			title: words(stop.title, 200),
			body: String(stop.body ?? '').slice(0, 8000),
			item_id: items.get(words(stop.accession, 40))?.id ?? null,
			at: stop.at !== null && stop.at !== undefined && Number.isFinite(at) && at >= 0 ? Math.floor(at) : null,
			landmark: words(stop.landmark, 500),
			onward: words(stop.onward, 2000),
			sources: words(stop.sources, 4000),
			arrive_m: stop.arrive_m ? Math.round(within(stop.arrive_m, 20, 300, 40)) : null,
			voice_item_id: voice?.id ?? null,
			voice_start_s: start,
			voice_end_s: end,
			pictures: pictures.map(({ view: _view, ...row }) => row)
		});
	}
	const shown = around.length ? await exhibitItems(db, viewer, around.map(({ item }) => item)) : new Map();
	return { stops, views: around.flatMap(({ item, view }) => (shown.get(item)?.image ? [{ file: shown.get(item)!.image!.id as string, view }] : [])) };
}

/** Replaces a tour's stops and everything in them, for one batch. */
export function stopStatements(db: D1Database, tourId: string, { stops, views }: CleanStops) {
	const put = (table: string, row: Record<string, string | number | null>) =>
		stmt(db, `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, Object.values(row));
	return [
		stmt(db, 'DELETE FROM tour_stop WHERE tour_id = ?', [tourId]),
		...stops.flatMap(({ pictures, ...stop }, sort) => {
			const id = newId();
			return [put('tour_stop', { id, tour_id: tourId, sort, ...stop }), ...pictures.map((row, at) => put('tour_picture', { stop_id: id, sort: at, ...row }))];
		}),
		...views.map(({ file, view }) =>
			stmt(
				db,
				`INSERT INTO file_view (file_id, kind, degrees_h, degrees_v, facing) VALUES (?, 'around', ?, ?, ?)
				 ON CONFLICT(file_id) DO UPDATE SET kind = excluded.kind, degrees_h = excluded.degrees_h, degrees_v = excluded.degrees_v, facing = excluded.facing`,
				[file, view.h, view.v, view.facing]
			)
		)
	];
}
