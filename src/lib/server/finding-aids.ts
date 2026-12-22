import { ANONYMOUS, isSteward, recordClause, type Viewer } from './access.ts';
import { record } from './audit.ts';
import type { CollectionRow } from './collections.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { publicFieldsFor } from './fields.ts';
import { reopenFor, type ReviewedRow } from './review.ts';
import { exactDate } from '../shared/describe.ts';
import { buildEad } from '../shared/ead.js';
import { GUIDE_PARTS, guideDefaults, missingParts } from '../shared/finding-aid.js';
import { seriesSlug } from '../shared/series.ts';
import { rightsLabel } from '../shared/vocab.ts';

/**
 * The guide to a collection. Its words are read by a second steward like
 * anything else visitors see. What it lists under them is asked for each time,
 * for the person who is looking, so a closed item is never named in it.
 */
export type GuideRow = ReviewedRow & { updated_at: number; creator_kind: string } & Record<string, string | number | null>;

export interface SeriesNote {
	slug: string;
	name: string;
	description: string;
	dates: string;
	extent: string;
	always_named: number;
}

export interface GuideItem {
	id: string;
	accession: string;
	local_id: string;
	title: string;
	summary: string;
	date_text: string;
	kind: string;
	creator: string;
	language: string;
	rights: string;
	rights_note: string;
	series: string;
}

export interface GuideSeries extends SeriesNote {
	items: GuideItem[];
}

export const loadGuide = (db: D1Database, collectionId: string) => one<GuideRow>(db, 'SELECT * FROM finding_aid WHERE collection_id = ?', [collectionId]);

export const seriesNotes = (db: D1Database, collectionId: string) =>
	all<SeriesNote>(db, 'SELECT slug, name, description, dates, extent, always_named FROM series_note WHERE collection_id = ? ORDER BY name', [collectionId]);

/** Whether to offer a link to the guide on public pages. */
export const guideIsPublic = async (db: D1Database, collectionId: string) =>
	(await one(db, "SELECT 1 FROM finding_aid WHERE collection_id = ? AND status = 'published'", [collectionId])) !== null;

/** What the reader may see in the collection, series by series. */
export async function guideContents(db: D1Database, viewer: Viewer, collectionId: string): Promise<{ series: GuideSeries[]; items: GuideItem[] }> {
	const clause = recordClause(viewer, 'item');
	const [rows, notes] = await Promise.all([
		all<GuideItem>(
			db,
			`SELECT item.id, item.accession, item.local_id, item.title, item.summary, item.date_text, item.kind, item.creator, item.language, item.rights, item.rights_note, item.series
			 FROM item WHERE ${clause.sql} AND item.status = 'published' AND item.collection_id = ?
			 ORDER BY item.date_sort IS NULL, item.date_sort, item.accession LIMIT 50000`,
			[...clause.params, collectionId]
		),
		seriesNotes(db, collectionId)
	]);
	const groups = new Map<string, GuideSeries>(notes.map((note) => [note.slug, { ...note, items: [] }]));
	const items: GuideItem[] = [];
	for (const item of rows) {
		if (!item.series) {
			items.push(item);
			continue;
		}
		const slug = seriesSlug(item.series);
		const group = groups.get(slug) ?? { slug, name: item.series, description: '', dates: '', extent: '', always_named: 0, items: [] };
		group.items.push(item);
		groups.set(slug, group);
	}
	const series = [...groups.values()]
		// The name of a series can give away what is in it, so an empty one stays out unless a steward chose to name it.
		.filter((group) => group.items.length > 0 || group.always_named === 1)
		.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
	return { series, items };
}

/** The dates, amount and languages of what is here, for a steward to start from. Never put in the guide by itself. */
export async function guideHints(db: D1Database, collectionId: string) {
	const [totals, languages] = await Promise.all([
		one<{ n: number; first: number | null; last: number | null }>(
			db,
			"SELECT COUNT(*) AS n, MIN(date_sort) / 10000 AS first, MAX(date_sort) / 10000 AS last FROM item WHERE collection_id = ? AND status != 'withdrawn'",
			[collectionId]
		),
		all<{ language: string }>(db, "SELECT DISTINCT language FROM item WHERE collection_id = ? AND language != '' AND status != 'withdrawn' LIMIT 12", [collectionId])
	]);
	const names = new Intl.DisplayNames(['en'], { type: 'language' });
	const name = (code: string) => {
		try {
			return names.of(code) ?? code;
		} catch {
			return code;
		}
	};
	const hints: Record<string, string> = {};
	if (totals?.n) hints.extent = `${totals.n} ${totals.n === 1 ? 'item' : 'items'}`;
	if (totals?.first && totals.last) hints.dates = totals.first === totals.last ? String(totals.first) : `${totals.first}-${totals.last}`;
	if (languages.length) hints.languages = languages.map((row) => name(row.language)).join(', ');
	return hints;
}

/** Saves the words of the guide. A published guide goes back for review before anything new is written in it. */
export async function saveGuide(db: D1Database, viewer: Viewer, collectionId: string, words: Record<string, string>) {
	const keys = [...GUIDE_PARTS.map((part) => part.key), 'creator_kind'];
	const now = Date.now();
	const guide = await loadGuide(db, collectionId);
	const changed = keys.filter((key) => (guide?.[key] ?? '') !== (words[key] ?? ''));
	if (guide && changed.length === 0) return { movedToReview: false };
	let movedToReview = false;
	if (!guide) {
		await run(
			db,
			`INSERT INTO finding_aid (id, collection_id, created_at, updated_at, ${keys.join(', ')}) VALUES (?, ?, ?, ?, ${keys.map(() => '?').join(', ')}) ON CONFLICT (collection_id) DO NOTHING`,
			[newId(), collectionId, now, now, ...keys.map((key) => words[key] ?? '')]
		);
	} else {
		movedToReview = await reopenFor(db, viewer, 'finding_aid', guide);
		await run(db, `UPDATE finding_aid SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [...keys.map((key) => words[key] ?? ''), now, guide.id]);
	}
	await record(db, { actor: viewer, action: 'finding_aid.edited', collectionId, detail: { changed } });
	return { movedToReview };
}

/** Describes one series. It is part of the guide, so it is read again with it. */
export async function saveSeriesNote(db: D1Database, viewer: Viewer, collectionId: string, note: Omit<SeriesNote, 'slug'>) {
	const slug = seriesSlug(note.name);
	const guide = await loadGuide(db, collectionId);
	const movedToReview = guide ? await reopenFor(db, viewer, 'finding_aid', guide) : false;
	const empty = !note.description && !note.dates && !note.extent && !note.always_named;
	await db.batch([
		empty
			? stmt(db, 'DELETE FROM series_note WHERE collection_id = ? AND slug = ?', [collectionId, slug])
			: stmt(
					db,
					`INSERT INTO series_note (collection_id, slug, name, description, dates, extent, always_named, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
					 ON CONFLICT (collection_id, slug) DO UPDATE SET name = excluded.name, description = excluded.description, dates = excluded.dates,
						extent = excluded.extent, always_named = excluded.always_named, updated_at = excluded.updated_at`,
					[collectionId, slug, note.name, note.description, note.dates, note.extent, note.always_named, Date.now()]
				)
	]);
	await record(db, { actor: viewer, action: 'finding_aid.series_described', collectionId, detail: { series: note.name } });
	return { movedToReview };
}

/** The guide as a visitor may see it, or null. Stewards may read it before it is published. */
export async function readableGuide(db: D1Database, viewer: Viewer, collectionId: string) {
	const guide = await loadGuide(db, collectionId);
	return guide && (guide.status === 'published' || isSteward(viewer, collectionId)) ? guide : null;
}

/** The published guide as EAD, with public records only, whoever asks. */
export async function publicEad(db: D1Database, collection: CollectionRow, archive: string, origin: string): Promise<string | null> {
	const guide = await loadGuide(db, collection.id);
	if (guide?.status !== 'published') return null;
	const { series, items } = await guideContents(db, ANONYMOUS, collection.id);
	const everything = [...items, ...series.flatMap((one) => one.items)];
	const facts = new Map<string, Record<string, string>>();
	for (let i = 0; i < everything.length; i += 1000) {
		const own = await publicFieldsFor(db, everything.slice(i, i + 1000).map((item) => item.id));
		for (const [id, list] of own) facts.set(id, Object.fromEntries(list.filter((fact) => fact.standard).map((fact) => [fact.standard!, fact.value])));
	}
	const plain = (item: GuideItem) => {
		const own = facts.get(item.id) ?? {};
		return {
			number: item.local_id || item.accession,
			title: item.title,
			date: exactDate(item.date_text)?.replace('/', '-') ?? item.date_text,
			creator: item.creator,
			extent: own.extent,
			dimensions: own.dimensions,
			medium: own.medium,
			language: item.language,
			description: item.summary,
			access: own.access_note,
			use: [rightsLabel(item.rights), item.rights_note].filter(Boolean).join('. '),
			url: `${origin}/i/${item.accession}`
		};
	};
	return buildEad({
		guide,
		collection,
		archive,
		url: `${origin}/c/${collection.slug}/guide`,
		made: new Date().toISOString().slice(0, 10),
		series: series.map((one) => ({ ...one, items: one.items.map(plain) })),
		items: items.map(plain)
	});
}

export { GUIDE_PARTS, guideDefaults, missingParts };
