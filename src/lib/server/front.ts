import { english, phrase, type Translate } from '../i18n/say.ts';
import { itemsFor } from './stories.ts';
import { entityClause, fileClause, recordClause, type Viewer } from './access.ts';
import { all, one, placeholders } from './db.ts';
import { exhibitItems, listExhibits, type ListedExhibit } from './exhibits.ts';
import { listItems, type ListedItem } from './items.ts';
import { personClause } from './search.ts';
import type { ExhibitItem } from '../exhibit/types.ts';
import type { Features } from '../shared/features.ts';
import type { FrontPage, FrontPart } from '../shared/front.ts';

/** The home page, one part at a time. Each part asks for its own things with the same rules as the pages they come from, and a part with nothing to show is left out. */

export interface Listed {
	id: string;
	slug: string;
	title: string;
	summary: string;
	features: Features;
}

export interface FrontTour {
	collection: string;
	slug: string;
	title: string;
	summary: string;
	length_note: string;
	stops: number;
	picture: { id: string; alt: string } | null;
	points: { lat: number; lng: number }[];
}

export interface Voice {
	accession: string;
	title: string;
	speaker: string;
	text: string;
	media: { id: string; type: 'audio' | 'video' };
	/** Seconds into the recording. */
	at: number;
	end: number;
	picture: { id: string; alt: string } | null;
}

/** Pictures big enough to fill a screen, wide ones first, a few from each collection. */
export async function openingPictures(db: D1Database, viewer: Viewer, collections: Listed[], picks: string[], limit = 6): Promise<ExhibitItem[]> {
	if (!collections.length) return [];
	const file = fileClause(viewer, 'item');
	const record = recordClause(viewer, 'item');
	const ids = collections.map((collection) => collection.id);
	const rows = await all<{ id: string; accession: string }>(
		db,
		`SELECT id, accession FROM (
			SELECT item.id, item.accession, item.published_at, f.width, f.height,
				ROW_NUMBER() OVER (PARTITION BY item.collection_id ORDER BY (f.width >= f.height * 1.15) DESC, item.published_at DESC) AS place
			FROM item JOIN file f ON f.item_id = item.id AND f.role = 'original' AND f.width >= 900 AND f.height >= 500
			WHERE item.collection_id IN (${placeholders(ids)}) AND item.status = 'published' AND item.content_note = ''
				AND ${record.sql} AND ${file.sql}
				AND ${picks.length ? 'item.accession IN (SELECT value FROM json_each(?))' : "item.kind IN ('photograph', 'print', 'artwork', 'poster', 'chart', 'object', 'textile', 'sculpture', 'album')"}
			GROUP BY item.id
		) WHERE place <= ? ORDER BY place, published_at DESC LIMIT ?`,
		[...ids, ...record.params, ...file.params, ...(picks.length ? [JSON.stringify(picks)] : []), picks.length ? 99 : Math.max(2, Math.ceil(limit / ids.length)), limit]
	);
	const found = await exhibitItems(db, viewer, rows.map((row) => row.id));
	const items = [...found.values()].filter((item) => item.image && !item.content_note);
	const order = picks.length ? picks : rows.map((row) => row.accession);
	return items.sort((a, b) => order.indexOf(a.accession) - order.indexOf(b.accession));
}

async function starts(db: D1Database, viewer: Viewer, ids: string[]) {
	const people = personClause(viewer);
	const record = recordClause(viewer, 'item');
	const [names, subjects] = await Promise.all([
		all<{ id: string; name: string; n: number }>(
			db,
			`SELECT person.id, person.name, COUNT(DISTINCT mention.item_id) AS n FROM person JOIN mention ON mention.person_id = person.id
			 JOIN item ON item.id = mention.item_id AND item.status = 'published' AND ${record.sql}
			 WHERE person.collection_id IN (${placeholders(ids)}) AND ${people.sql} GROUP BY person.id ORDER BY n DESC, person.name LIMIT 6`,
			[...record.params, ...ids, ...people.params]
		),
		all<{ subject: string; n: number }>(
			db,
			`SELECT s.subject, COUNT(*) AS n FROM item_subject s JOIN item ON item.id = s.item_id
			 WHERE item.collection_id IN (${placeholders(ids)}) AND item.status = 'published' AND ${record.sql}
			 GROUP BY s.subject ORDER BY n DESC, s.subject LIMIT 10`,
			[...ids, ...record.params]
		)
	]);
	return { names, subjects };
}

export async function frontTours(db: D1Database, viewer: Viewer, collections: Listed[], limit = 6): Promise<FrontTour[]> {
	const ids = collections.filter((collection) => collection.features.places).map((collection) => collection.id);
	if (!ids.length) return [];
	const access = entityClause(viewer, 'tour');
	const place = entityClause(viewer, 'place');
	const tours = await all<{ id: string; collection_id: string; slug: string; title: string; summary: string; length_note: string }>(
		db,
		`SELECT id, collection_id, slug, title, summary, length_note FROM tour WHERE collection_id IN (${placeholders(ids)}) AND status = 'published' AND ${access.sql} ORDER BY created_at DESC, title LIMIT ?`,
		[...ids, ...access.params, limit]
	);
	const list = JSON.stringify(tours.map((tour) => tour.id));
	const [stops, pictures] = await Promise.all([
		all<{ tour_id: string; lat: number | null; lng: number | null; precision: string }>(
			db,
			`SELECT tour_stop.tour_id, place.lat, place.lng, place.precision FROM tour_stop JOIN place ON place.id = tour_stop.place_id
			 WHERE tour_stop.tour_id IN (SELECT value FROM json_each(?)) AND ${place.sql} ORDER BY tour_stop.sort`,
			[list, ...place.params]
		),
		all<{ tour_id: string; item_id: string }>(
			db,
			`SELECT tour_stop.tour_id, tour_picture.item_id FROM tour_picture JOIN tour_stop ON tour_stop.id = tour_picture.stop_id
			 WHERE tour_stop.tour_id IN (SELECT value FROM json_each(?)) AND tour_picture.role != 'around' ORDER BY tour_stop.sort, tour_picture.role = 'now', tour_picture.sort`,
			[list]
		)
	]);
	const items = await exhibitItems(db, viewer, pictures.map((row) => row.item_id));
	return tours.map((tour) => {
		const mine = stops.filter((stop) => stop.tour_id === tour.id);
		const shown = pictures.filter((row) => row.tour_id === tour.id).map((row) => items.get(row.item_id)).find((item) => item?.image && !item.content_note);
		return {
			collection: collections.find((collection) => collection.id === tour.collection_id)!.slug,
			slug: tour.slug,
			title: tour.title,
			summary: tour.summary,
			length_note: tour.length_note,
			stops: mine.length,
			picture: shown?.image ? { id: shown.image.id, alt: shown.image.alt } : null,
			// Only exact places that are open to be shown. An outline of the walk needs nothing more.
			points: mine.flatMap((stop) => (stop.precision === 'exact' && stop.lat !== null && stop.lng !== null ? [{ lat: stop.lat, lng: stop.lng }] : []))
		};
	});
}

/** A line by the narrator, long enough to mean something and short enough to read at a glance. */
function bestLine<Line extends { speaker: string; text: string }>(lines: Line[], narrator: string): Line | undefined {
	const own = lines.filter((line) => !narrator || line.speaker === narrator);
	return own.filter((one) => one.text.length >= 60 && one.text.length <= 260).sort((a, b) => Math.abs(a.text.length - 130) - Math.abs(b.text.length - 130))[0] ?? own[0];
}

/** One good sentence from each interview, with where it begins, so it can be played. */
export async function voices(db: D1Database, viewer: Viewer, collections: Listed[], limit = 6): Promise<Voice[]> {
	const ids = collections.map((collection) => collection.id);
	if (!ids.length) return [];
	const file = fileClause(viewer, 'item');
	const record = recordClause(viewer, 'item');
	const rows = await all<{ id: string; narrator: string }>(
		db,
		`SELECT item.id, interview.narrator FROM item JOIN interview ON interview.item_id = item.id
		 WHERE item.collection_id IN (${placeholders(ids)}) AND item.status = 'published' AND item.content_note = '' AND ${record.sql} AND ${file.sql}
		 ORDER BY item.published_at DESC LIMIT ?`,
		[...ids, ...record.params, ...file.params, limit]
	);
	const items = await exhibitItems(db, viewer, rows.map((row) => row.id), { lines: true });
	return rows.flatMap((row) => {
		const item = items.get(row.id);
		if (!item?.media) return [];
		const line = bestLine(item.media.lines, row.narrator);
		if (!line) return [];
		return [{ accession: item.accession, title: item.title, speaker: line.speaker, text: line.text, media: { id: item.media.id, type: item.media.type }, at: line.at, end: line.end, picture: item.image ? { id: item.image.id, alt: item.image.alt } : null }];
	});
}

export interface Recording {
	accession: string;
	title: string;
	kind: string;
	who: string;
	date_text: string;
	summary: string;
	thumb: string | null;
	noted: boolean;
	media: { id: string; type: 'audio' | 'video' } | null;
	quote: { text: string; at: number; end: number } | null;
}

/** Everything with sound or film that this reader may play, interviews first. */
export async function recordings(db: D1Database, viewer: Viewer, collections: Listed[], limit = 120): Promise<Recording[]> {
	const ids = collections.map((collection) => collection.id);
	if (!ids.length) return [];
	const file = fileClause(viewer, 'item');
	const record = recordClause(viewer, 'item');
	const rows = await all<{ id: string; accession: string; title: string; kind: string; creator: string; narrator: string | null; date_text: string; summary: string; content_note: string; thumb: string | null; open: number }>(
		db,
		`SELECT item.id, item.accession, item.title, item.kind, item.creator, interview.narrator, item.date_text, item.summary, item.content_note,
			CASE WHEN ${file.sql} AND item.content_note = '' THEN item.thumb_file_id END AS thumb, CASE WHEN ${file.sql} THEN 1 ELSE 0 END AS open
		 FROM item LEFT JOIN interview ON interview.item_id = item.id
		 WHERE item.collection_id IN (${placeholders(ids)}) AND item.status = 'published' AND ${record.sql}
			AND (interview.item_id IS NOT NULL OR item.kind IN ('oral-history', 'audio', 'music', 'video'))
		 ORDER BY interview.item_id IS NULL, item.published_at DESC LIMIT ?`,
		[...file.params, ...file.params, ...ids, ...record.params, limit]
	);
	const items = await exhibitItems(db, viewer, rows.filter((row) => row.open).map((row) => row.id), { lines: true });
	return rows.map((row) => {
		const media = items.get(row.id)?.media ?? null;
		const line = media && !row.content_note ? bestLine(media.lines, row.narrator ?? '') : null;
		return {
			accession: row.accession,
			title: row.title,
			kind: row.kind,
			who: row.narrator || row.creator,
			date_text: row.date_text,
			summary: row.summary,
			thumb: row.thumb,
			noted: row.content_note !== '',
			media: media && !row.content_note ? { id: media.id, type: media.type } : null,
			quote: line ? { text: line.text, at: line.at, end: line.end } : null
		};
	});
}

async function years(db: D1Database, viewer: Viewer, ids: string[]) {
	const file = fileClause(viewer, 'item');
	const record = recordClause(viewer, 'item');
	return all<{ decade: number; n: number; thumb: string | null }>(
		db,
		`SELECT (item.date_sort / 100000) * 10 AS decade, COUNT(*) AS n,
			MAX(CASE WHEN ${file.sql} AND item.content_note = '' THEN item.thumb_file_id END) AS thumb
		 FROM item WHERE item.collection_id IN (${placeholders(ids)}) AND item.status = 'published' AND item.date_sort IS NOT NULL AND ${record.sql}
		 GROUP BY decade ORDER BY decade`,
		[...file.params, ...ids, ...record.params]
	);
}

/** Items whose own date falls in the week around today. `date_sort` is a year, month and day written as one number. */
async function thisWeek(db: D1Database, viewer: Viewer, collections: Listed[], now: number): Promise<ListedItem[]> {
	const days = Array.from({ length: 7 }, (_, at) => new Date(now + (at - 3) * 86400000)).map((day) => (day.getUTCMonth() + 1) * 100 + day.getUTCDate());
	return listItems(db, viewer, { collections: collections.map((collection) => collection.id), days, order: 'date', limit: 8 });
}

/** Visitors see only collections with something to show them. */
export async function collectionCards(db: D1Database, viewer: Viewer, collections: Listed[]) {
	const cards = await Promise.all(
		collections.map(async (collection) => ({
			slug: collection.slug,
			title: collection.title,
			summary: collection.summary,
			count: await countIn(db, viewer, [collection.id]),
			items: await listItems(db, viewer, { collectionId: collection.id, order: 'added', pictured: true, limit: 4 })
		}))
	);
	return cards.filter((card) => card.count > 0 || viewer.steward.some((id) => collections.find((collection) => collection.slug === card.slug)?.id === id));
}

export async function countIn(db: D1Database, viewer: Viewer, ids: string[]): Promise<number> {
	if (!ids.length) return 0;
	const record = recordClause(viewer, 'item');
	return (await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM item WHERE item.status = 'published' AND item.collection_id IN (${placeholders(ids)}) AND ${record.sql}`, [...ids, ...record.params]))?.n ?? 0;
}

export async function frontExhibitList(db: D1Database, viewer: Viewer, collections: Listed[], limit = 6): Promise<(ListedExhibit & { collection: string; collection_title: string })[]> {
	const lists = await Promise.all(
		collections.map(async (collection) => (await listExhibits(db, viewer, collection, { published: true, limit })).map((exhibit) => ({ ...exhibit, collection: collection.slug, collection_title: collection.title })))
	);
	return lists
		.flat()
		.sort((a, b) => (b.published_at ?? 0) - (a.published_at ?? 0))
		.slice(0, limit);
}

export interface FrontStory {
	slug: string;
	title: string;
	summary: string;
	status: 'draft' | 'review' | 'published';
	collection: string;
	collection_title: string;
	/** Its cover, or else the first picture in it that this reader may see. */
	picture: string | null;
}

/** Stories, newest first. `drafts` adds the ones not published yet, for a reader who may see them. */
export async function frontStories(db: D1Database, viewer: Viewer, collections: Listed[], limit = 6, drafts = false): Promise<FrontStory[]> {
	const ids = collections.filter((collection) => collection.features.stories).map((collection) => collection.id);
	if (!ids.length) return [];
	const access = entityClause(viewer, 'story');
	const rows = await all<Omit<FrontStory, 'picture'> & { id: string; cover_item_id: string | null }>(
		db,
		`SELECT story.id, story.slug, story.title, story.summary, story.status, story.cover_item_id, collection.slug AS collection, collection.title AS collection_title
		 FROM story JOIN collection ON collection.id = story.collection_id
		 WHERE story.collection_id IN (${placeholders(ids)}) ${drafts ? '' : "AND story.status = 'published'"} AND ${access.sql}
		 ORDER BY story.published_at IS NULL, story.published_at DESC, story.title LIMIT ?`,
		[...ids, ...access.params, limit]
	);
	const blocks = await all<{ story_id: string; item_id: string }>(
		db,
		'SELECT story_id, item_id FROM story_block WHERE story_id IN (SELECT value FROM json_each(?)) AND item_id IS NOT NULL ORDER BY story_id, sort',
		[JSON.stringify(rows.map(({ id }) => id))]
	);
	const wanted = new Map(rows.map((row) => [row.id, [row.cover_item_id, ...blocks.filter((block) => block.story_id === row.id).map((block) => block.item_id)].filter((id) => id !== null)]));
	const items = await itemsFor(db, viewer, [...wanted.values()].flat());
	return rows.map(({ id, cover_item_id: _, ...row }) => ({ ...row, picture: wanted.get(id)!.map((item) => items.get(item)?.thumb).find(Boolean) ?? null }));
}

export interface WayIn {
	kind: 'Exhibit' | 'Walking tour' | 'Story';
	href: string;
	title: string;
	line: string;
	picture: string | null;
}

/** What a person can start with in one collection: its newest exhibits, walking tours and stories. */
export async function waysIn(db: D1Database, viewer: Viewer, collection: Listed, t: Translate = english): Promise<WayIn[]> {
	const [exhibits, tours, stories] = await Promise.all([frontExhibitList(db, viewer, [collection], 3), frontTours(db, viewer, [collection], 2), frontStories(db, viewer, [collection], 2)]);
	const root = `/c/${collection.slug}`;
	return [
		...exhibits.map((one): WayIn => ({
			kind: phrase('Exhibit'),
			href: `${root}/exhibits/${one.slug}`,
			title: one.title,
			line: one.subtitle || one.summary,
			picture: one.cover?.image && !one.cover.content_note ? one.cover.image.id : null
		})),
		...tours.map((one): WayIn => ({
			kind: phrase('Walking tour'),
			href: `${root}/tours/${one.slug}`,
			title: one.title,
			line: [one.length_note, t.n(one.stops, '{n} stop', '{n} stops')].filter(Boolean).join(', '),
			picture: one.picture?.id ?? null
		})),
		...stories.map((one): WayIn => ({ kind: phrase('Story'), href: `${root}/stories/${one.slug}`, title: one.title, line: one.summary, picture: one.picture }))
	];
}

const LOADERS = {
	find: (db, viewer, collections) => starts(db, viewer, collections.map((one) => one.id)),
	exhibits: (db, viewer, collections) => frontExhibitList(db, viewer, collections, 5),
	tours: (db, viewer, collections) => frontTours(db, viewer, collections, 4),
	newest: (db, viewer, collections) => listItems(db, viewer, { collections: collections.map((one) => one.id), order: 'added', limit: 18 }),
	voices: (db, viewer, collections) => voices(db, viewer, collections, 4),
	collections: (db, viewer, collections) => collectionCards(db, viewer, collections),
	years: (db, viewer, collections) => years(db, viewer, collections.map((one) => one.id)),
	today: (db, viewer, collections, now) => thisWeek(db, viewer, collections, now),
	stories: (db, viewer, collections) => frontStories(db, viewer, collections, 4),
	words: async () => null
} satisfies Record<FrontPart, (db: D1Database, viewer: Viewer, collections: Listed[], now: number) => Promise<unknown>>;

type Loaded = { [Kind in FrontPart]: { kind: Kind; data: Awaited<ReturnType<(typeof LOADERS)[Kind]>> } }[FrontPart];

export async function loadFront(db: D1Database, viewer: Viewer, front: FrontPage, collections: Listed[], now = Date.now()) {
	const wanted = collections.length ? front.parts.filter((part) => part.on) : [];
	const [pictures, total, ...parts] = await Promise.all([
		front.opening === 'words' ? [] : openingPictures(db, viewer, collections, front.picks, front.opening === 'wall' ? 18 : 6),
		countIn(db, viewer, collections.map((one) => one.id)),
		...wanted.map(async (part) => ({ kind: part.kind, data: await LOADERS[part.kind](db, viewer, collections, now) }) as Loaded)
	]);
	const empty = (part: Loaded) =>
		part.kind === 'words'
			? !(front.words.title || front.words.body)
			: part.kind === 'find'
				? !part.data.names.length && part.data.subjects.length < 3
				: part.kind === 'collections'
					? part.data.length < Math.min(2, wanted.length)
					: part.kind === 'years'
						? part.data.length < 3
						: !part.data.length;
	return { opening: front.opening, pictures, total, words: front.words, parts: parts.filter((part) => !empty(part)) };
}

/** What the menu at the top may offer. Only parts with something in them for this reader. */
export async function menu(db: D1Database, viewer: Viewer, collections: Listed[]) {
	const ids = collections.map((collection) => collection.id);
	const none = { exhibits: false, map: false, voices: false, stories: false, gatherings: false };
	if (!ids.length) return none;
	const [exhibit, place, story, record] = [entityClause(viewer, 'exhibit'), entityClause(viewer, 'place'), entityClause(viewer, 'story'), recordClause(viewer, 'item')];
	const using = (feature: keyof Features) => JSON.stringify(collections.filter((collection) => collection.features[feature]).map((collection) => collection.id));
	const together = entityClause(viewer, 'gathering');
	const row = await one<Record<keyof typeof none, number>>(
		db,
		`SELECT EXISTS (SELECT 1 FROM exhibit WHERE collection_id IN (SELECT value FROM json_each(?)) AND status = 'published' AND ${exhibit.sql}) AS exhibits,
			EXISTS (SELECT 1 FROM place WHERE collection_id IN (SELECT value FROM json_each(?)) AND status = 'published' AND ${place.sql}) AS map,
			EXISTS (SELECT 1 FROM item JOIN interview ON interview.item_id = item.id WHERE item.collection_id IN (SELECT value FROM json_each(?)) AND item.status = 'published' AND ${record.sql}) AS voices,
			EXISTS (SELECT 1 FROM story WHERE collection_id IN (SELECT value FROM json_each(?)) AND status = 'published' AND ${story.sql}) AS stories,
			EXISTS (SELECT 1 FROM gathering WHERE collection_id IN (SELECT value FROM json_each(?)) AND status = 'published' AND ${together.sql}) AS gatherings`,
		[using('exhibits'), ...exhibit.params, using('places'), ...place.params, JSON.stringify(ids), ...record.params, using('stories'), ...story.params, using('gatherings'), ...together.params]
	);
	return { exhibits: Boolean(row?.exhibits), map: Boolean(row?.map), voices: Boolean(row?.voices), stories: Boolean(row?.stories), gatherings: Boolean(row?.gatherings) };
}
