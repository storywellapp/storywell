import { error, type RequestEvent } from '@sveltejs/kit';
import { canContribute, canSeeEntity, canSeeRecord, entityClause, isSteward, loadItemCircles, recordClause, type Access, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { loadExhibitParts, type ExhibitRow } from './exhibits.ts';
import { counted, engineName, helpFor, mustBeAllowed, readersFor, whyNot, type Allowed } from './helpers.ts';
import { HelpError } from './helper-calls.ts';
import type { ItemRow } from './items.ts';
import type { StopRow, TourRow } from './places.ts';
import { reindexTranslated } from './record-search.ts';
import { approveFor, reopenFor, submitFor, unpublishFor, type ReviewedRow } from './review.ts';
import type { StoryRow } from './stories.ts';
import type { FrontPage } from '../shared/front.ts';
import { LANGUAGE_IN_ENGLISH } from '../i18n/languages.ts';
import { inLots, isTranslated, LONGEST_PART, putWords, readTranslation, tidyWords, TRANSLATE_SHAPE, translateWords, wordsIn, type Part, type Translated } from '../shared/translation.ts';

/**
 * The archive's own words in other languages. A page is loaded as always, with
 * the same rules about who may see what, and then the words in it that have a
 * published translation are changed for it. Nothing is ever looked up by record.
 */

// ------------------------------------------------------------------ on a page

/** Visitors who would rather read what was written. */
export const AS_WRITTEN = 'original';

interface Asked {
	locals: App.Locals;
	url: URL;
}

/** The visitor's language, when something is translated into it. */
export const readsIn = ({ t, site }: App.Locals) => (site.translated.includes(t.lang) ? t.lang : null);

/** Puts published translations in a page's data, and answers with the words that are now in the visitor's language. */
export async function translateInto({ locals, url }: Asked, data: unknown): Promise<string[]> {
	const lang = locals.t.lang;
	if (!locals.site.translated.includes(lang) || url.searchParams.get('words') === AS_WRITTEN) return [];
	const wanted = wordsIn(data);
	if (!wanted.length) return [];
	const found = await all<{ original: string; words: string }>(
		locals.db,
		`SELECT part.original, part.words FROM translation_part AS part JOIN translation ON translation.id = part.translation_id
		 WHERE translation.lang = ?1 AND translation.status = 'published'
			AND substr(part.original, 1, 60) IN (SELECT substr(value, 1, 60) FROM json_each(?2)) AND part.original IN (SELECT value FROM json_each(?2))
		 ORDER BY translation.updated_at`,
		[lang, JSON.stringify(wanted)]
	);
	return found.length ? putWords(data, new Map(found.map((row) => [row.original, row.words]))) : [];
}

/** What a page returns, with its words in the visitor's language where somebody has translated them. */
export async function inTheirLanguage<T extends object>(asked: Asked, data: T): Promise<T & { translated: string[] }> {
	return { ...data, translated: await translateInto(asked, data) };
}

// ------------------------------------------------------------ what there is to translate

export interface Target {
	kind: Translated;
	id: string;
	collectionId: string;
	title: string;
	/** The page visitors see. */
	href: string;
	desk: string;
	status: string;
	/** What it is written in, as a code. */
	from: string;
	parts: Part[];
	item: ItemRow | null;
}

const COLUMN: Record<Translated, string | null> = { item: 'item_id', tour: 'tour_id', exhibit: 'exhibit_id', story: 'story_id', place: 'place_id', collection: null };

/** Without the empty ones, and each stretch once. */
function distinct(parts: Part[]): Part[] {
	const seen = new Set<string>();
	return parts.filter(({ original }) => {
		if (!original?.trim() || original.length > LONGEST_PART || seen.has(original)) return false;
		seen.add(original);
		return true;
	});
}

/** One thing and its words. Null when it is not there, or not for this viewer to work on. */
export async function loadTarget(db: D1Database, viewer: Viewer, archive: string, kind: string, id: string): Promise<Target | null> {
	if (!isTranslated(kind)) return null;
	const collectionOf = (collectionId: string) => one<{ slug: string }>(db, 'SELECT slug FROM collection WHERE id = ?', [collectionId]);

	if (kind === 'collection') {
		const row = await one<Record<'id' | 'slug' | 'title' | 'summary' | 'statement' | 'language_note', string>>(db, 'SELECT id, slug, title, summary, statement, language_note FROM collection WHERE id = ?', [id]);
		if (!row || !isSteward(viewer, row.id)) return null;
		const settings = new Map((await all<{ key: string; value: string }>(db, "SELECT key, value FROM setting WHERE key IN ('tagline', 'front_page')")).map((one) => [one.key, one.value]));
		let front: Partial<FrontPage> = {};
		try {
			front = JSON.parse(settings.get('front_page') ?? '{}') as Partial<FrontPage>;
		} catch {
			// The front page has no words of its own then.
		}
		return {
			kind,
			id,
			collectionId: row.id,
			title: row.title,
			href: `/c/${row.slug}`,
			desk: '/desk/settings',
			status: 'published',
			from: archive,
			item: null,
			parts: distinct([
				{ label: 'Name of the collection', original: row.title },
				{ label: 'Summary', original: row.summary },
				{ label: 'What it is', original: row.statement },
				{ label: 'About the words in old records', original: row.language_note },
				{ label: 'Front page of the archive: the line under its name', original: settings.get('tagline') ?? '' },
				{ label: 'Front page of the archive: title', original: front.words?.title ?? '' },
				{ label: 'Front page of the archive: words', original: front.words?.body ?? '' }
			])
		};
	}

	const row = await one<ItemRow & TourRow & ExhibitRow & StoryRow & { name: string }>(db, `SELECT * FROM ${kind} WHERE id = ?`, [id]);
	if (!row || !canContribute(viewer, row.collection_id)) return null;
	const collection = (await collectionOf(row.collection_id))!;
	const common = { kind, id, collectionId: row.collection_id, status: row.status as string, from: archive, item: null };

	if (kind === 'item') {
		if (!canSeeRecord(viewer, row, await loadItemCircles(db, row.id))) return null;
		return {
			...common,
			item: row,
			title: row.title,
			from: row.language || archive,
			href: `/i/${row.accession}`,
			desk: `/desk/items/${row.id}`,
			parts: distinct([
				{ label: 'Title', original: row.title },
				{ label: 'Summary', original: row.summary },
				{ label: 'Something to read before opening it', original: row.content_note },
				{ label: 'Description', original: row.description },
				{ label: 'What the picture shows', original: row.alt_text }
			])
		};
	}
	if (!canSeeEntity(viewer, row as { collection_id: string; status: string; access: Access; circle_id: string | null })) return null;

	if (kind === 'place') {
		return { ...common, title: row.name, href: `/p/${row.id}`, desk: `/desk/places/${row.id}`, parts: distinct([{ label: 'About this place', original: row.summary }]) };
	}
	if (kind === 'tour') {
		const [stops, pictures] = await Promise.all([
			all<StopRow>(db, 'SELECT * FROM tour_stop WHERE tour_id = ? ORDER BY sort', [id]),
			all<{ stop_id: string; caption: string }>(db, 'SELECT tour_picture.stop_id, tour_picture.caption FROM tour_picture JOIN tour_stop ON tour_stop.id = tour_picture.stop_id WHERE tour_stop.tour_id = ? ORDER BY tour_picture.sort', [id])
		]);
		return {
			...common,
			title: row.title,
			href: `/c/${collection.slug}/tours/${row.slug}`,
			desk: `/desk/places/tours/${row.id}`,
			parts: distinct([
				{ label: 'Title', original: row.title },
				{ label: 'Summary', original: row.summary },
				{ label: 'How long it is', original: row.length_note },
				{ label: 'Before people go', original: row.care_note },
				...stops.flatMap((stop, at) => [
					{ label: `Stop ${at + 1}: name`, original: stop.title },
					{ label: `Stop ${at + 1}: what to look for`, original: stop.landmark },
					{ label: `Stop ${at + 1}: the story`, original: stop.body },
					...pictures.filter((picture) => picture.stop_id === stop.id).map((picture) => ({ label: `Stop ${at + 1}: words under a picture`, original: picture.caption })),
					{ label: `Stop ${at + 1}: the way to the next one`, original: stop.onward }
				])
			])
		};
	}
	if (kind === 'story') {
		const blocks = await all<{ kind: string; body: string; caption: string; item_id: string | null }>(db, 'SELECT kind, body, caption, item_id FROM story_block WHERE story_id = ? ORDER BY sort', [id]);
		return {
			...common,
			title: row.title,
			href: `/c/${collection.slug}/stories/${row.slug}`,
			desk: `/desk/stories/${row.id}`,
			parts: distinct([
				{ label: 'Title', original: row.title },
				{ label: 'Summary', original: row.summary },
				...blocks.flatMap((block, at) => [
					// What somebody said in an interview stays as they said it.
					...(block.kind === 'quote' && block.item_id ? [] : [{ label: `Part ${at + 1}${block.kind === 'heading' ? ': heading' : ''}`, original: block.body }]),
					{ label: `Part ${at + 1}: words beside it`, original: block.caption }
				])
			])
		};
	}
	const { blocks, entries } = await loadExhibitParts(db, id);
	return {
		...common,
		title: row.title,
		href: `/c/${collection.slug}/exhibits/${row.slug}`,
		desk: `/desk/exhibits/${row.id}`,
		parts: distinct([
			{ label: 'Title', original: row.title },
			{ label: 'Second line', original: row.subtitle },
			{ label: 'Summary', original: row.summary },
			...blocks.flatMap((block, at) => {
				const mine = entries.get(block.id) ?? [];
				return [
					{ label: `Part ${at + 1}: ${block.kind === 'section' ? 'name of the room' : 'heading'}`, original: block.title },
					...(block.kind === 'quote' && mine.some((entry) => entry.item_id) ? [] : [{ label: `Part ${at + 1}: words`, original: block.body }]),
					...mine.map((entry) => ({ label: `Part ${at + 1}: words under a picture`, original: entry.caption }))
				];
			})
		])
	};
}

// ------------------------------------------------------------------ the translations

export interface TranslationRow extends ReviewedRow {
	lang: string;
	drafted_by: string;
	updated_at: number;
}

export interface KeptPart {
	original: string;
	words: string;
	unread: number;
}

export async function loadTranslation(db: D1Database, target: Pick<Target, 'kind' | 'id' | 'collectionId'>, lang: string): Promise<{ row: TranslationRow | null; parts: KeptPart[] }> {
	const column = COLUMN[target.kind];
	const row = await one<TranslationRow>(
		db,
		`SELECT id, collection_id, lang, drafted_by, status, submitted_by, revision, updated_at FROM translation WHERE collection_id = ? AND lang = ?
			AND ${column ? `${column} = ?` : 'COALESCE(item_id, tour_id, exhibit_id, story_id, place_id) IS NULL'}`,
		[target.collectionId, lang, ...(column ? [target.id] : [])]
	);
	return { row, parts: row ? await all<KeptPart>(db, 'SELECT original, words, unread FROM translation_part WHERE translation_id = ?', [row.id]) : [] };
}

/** Finds the translation, or begins one. */
async function beginTranslation(db: D1Database, viewer: Viewer, target: Target, lang: string): Promise<TranslationRow> {
	const { row } = await loadTranslation(db, target, lang);
	if (row) return row;
	const column = COLUMN[target.kind];
	const now = Date.now();
	await run(
		db,
		`INSERT INTO translation (id, collection_id, ${column ? `${column}, ` : ''}lang, created_by, created_at, updated_at) VALUES (?, ?, ${column ? '?, ' : ''}?, ?, ?, ?) ON CONFLICT DO NOTHING`,
		[newId(), target.collectionId, ...(column ? [target.id] : []), lang, viewer.memberId, now, now]
	);
	return (await loadTranslation(db, target, lang)).row!;
}

/** A contributor works on it until it is handed over, as with an item. */
export function mayChange(viewer: Viewer, row: Pick<TranslationRow, 'collection_id' | 'status'> | null, collectionId: string): boolean {
	return isSteward(viewer, collectionId) || (canContribute(viewer, collectionId) && (!row || row.status === 'draft'));
}

const about = (viewer: Viewer, target: Target, row: { id: string; lang: string }, action: string, detail: Record<string, unknown> = {}) => ({
	actor: viewer,
	action: `translation.${action}`,
	targetType: 'translation',
	targetId: row.id,
	collectionId: target.collectionId,
	detail: { language: LANGUAGE_IN_ENGLISH[row.lang] ?? row.lang, of: target.title, ...detail }
});

/** Search goes by what visitors can read, so it follows whenever that may have changed. */
const findable = async (db: D1Database, target: Target) => void (target.kind === 'item' && (await db.batch(reindexTranslated(db, target.id))));

/** Keeps what a person typed. An empty box takes that stretch back to the original. */
export async function saveTranslation(db: D1Database, viewer: Viewer, target: Target, lang: string, typed: Map<string, string>): Promise<{ changed: number; movedToReview: boolean }> {
	const { row: before, parts } = await loadTranslation(db, target, lang);
	if (!mayChange(viewer, before, target.collectionId)) error(403, 'This has been handed over. A steward can change it now.');
	const had = new Map(parts.map((part) => [part.original, part.words]));
	const changes = target.parts.flatMap(({ original }) => {
		if (!typed.has(original)) return [];
		const words = tidyWords(typed.get(original)!);
		return words === (had.get(original) ?? '') ? [] : [{ original, words }];
	});
	if (!changes.length) return { changed: 0, movedToReview: false };
	const row = before ?? (await beginTranslation(db, viewer, target, lang));
	const movedToReview = await reopenFor(db, viewer, 'translation', row);
	await db.batch([
		...changes.flatMap(({ original, words }) => [
			stmt(db, 'DELETE FROM translation_part WHERE translation_id = ? AND original = ?', [row.id, original]),
			...(words ? [stmt(db, 'INSERT INTO translation_part (translation_id, original, words) VALUES (?, ?, ?)', [row.id, original, words])] : [])
		]),
		stmt(db, 'UPDATE translation SET updated_at = ? WHERE id = ?', [Date.now(), row.id])
	]);
	if (before?.status === 'published') await findable(db, target);
	await record(db, about(viewer, target, row, 'edited', { parts: changes.length }));
	return { changed: changes.length, movedToReview };
}

/** Somebody has read all of it beside the original, and says it is right. What has no original any more goes. */
export async function sendTranslation(db: D1Database, viewer: Viewer, target: Target, lang: string): Promise<string | null> {
	const { row, parts } = await loadTranslation(db, target, lang);
	const there = new Set(target.parts.map((part) => part.original));
	if (!row || !parts.some((part) => there.has(part.original))) return 'There is no translation to send yet.';
	if (row.status !== 'draft') return 'It has already been sent.';
	await db.batch([
		stmt(db, 'DELETE FROM translation_part WHERE translation_id = ? AND original NOT IN (SELECT value FROM json_each(?))', [row.id, JSON.stringify([...there])]),
		stmt(db, 'UPDATE translation_part SET unread = 0 WHERE translation_id = ?', [row.id])
	]);
	if (isSteward(viewer, target.collectionId)) {
		await submitFor(db, viewer, 'translation', row);
		await findable(db, target);
	} else {
		// Whoever is not a steward hands it over, whatever the collection asks of its stewards.
		await run(db, "UPDATE translation SET status = 'review', submitted_by = ?, updated_at = ? WHERE id = ?", [viewer.memberId, Date.now(), row.id]);
		await record(db, about(viewer, target, row, 'submitted'));
	}
	return null;
}

export async function approveTranslation(db: D1Database, viewer: Viewer, target: Target, lang: string, seen: number | null): Promise<string | null> {
	const { row } = await loadTranslation(db, target, lang);
	if (!row) return 'There is no translation to approve.';
	const result = await approveFor(db, viewer, 'translation', row, seen);
	if (result.ok) await findable(db, target);
	return result.ok ? null : result.reason;
}

export async function takeDownTranslation(db: D1Database, viewer: Viewer, target: Target, lang: string) {
	const { row } = await loadTranslation(db, target, lang);
	if (!row || row.status === 'draft') return;
	await unpublishFor(db, viewer, 'translation', row);
	await findable(db, target);
}

export async function deleteTranslation(db: D1Database, viewer: Viewer, target: Target, lang: string) {
	const { row } = await loadTranslation(db, target, lang);
	if (!row) return;
	await run(db, 'DELETE FROM translation WHERE id = ?', [row.id]);
	await findable(db, target);
	await record(db, about(viewer, target, row, 'deleted'));
}

// ------------------------------------------------------------------ a first draft by software

/** Whether software may draft this one, who would do it, and whether to ask first. */
export async function draftOffer(db: D1Database, env: Env, viewer: Viewer, target: Target) {
	const help = await helpFor(db, env, target.collectionId);
	const steward = isSteward(viewer, target.collectionId);
	const refused = !help.translate ? null : target.item ? await whyNot(db, target.item, help.translate, 'translate', steward) : steward ? null : 'Only stewards can ask for this.';
	return { engine: help.translate, name: engineName(help, help.translate), refused, asks: isOpen(target) ? false : Boolean(help.translate), left: Math.max(0, help.limit - help.used) };
}

/** Whether everybody can read the original already. */
const isOpen = ({ item, status }: Target) => (item ? item.record_access === 'public' && item.status === 'published' && !(item.sealed_until && item.sealed_until > Date.now()) : status === 'published');

const PAGE_OF_TEXT = 6_000;

/** Drafts whatever has no translation yet. Everything it writes is marked until somebody has read it. */
export async function draftTranslation(env: Env, viewer: Viewer, target: Target, lang: string, sure: string): Promise<{ drafted: number; left: number }> {
	const db = env.DB;
	if (!isSteward(viewer, target.collectionId)) error(403, 'Only stewards can ask for this.');
	const { row: before, parts } = await loadTranslation(db, target, lang);
	const done = new Set(parts.map((part) => part.original));
	const missing = target.parts.map((part) => part.original).filter((original) => !done.has(original));
	if (!missing.length) error(400, 'Every part has a translation already. Empty a box and save it to have that part drafted again.');
	const help = await helpFor(db, env, target.collectionId);
	const offer = await draftOffer(db, env, viewer, target);
	if (offer.refused) error(403, offer.refused);
	if (!offer.engine) error(403, 'Help from software is off for this. A steward can turn it on in Settings.');
	if (offer.asks && sure !== offer.name) error(409, `This is not open to everyone. Say yes first if it may go to ${offer.name}.`);
	const allowed: Allowed = target.item ? await mustBeAllowed({ env, viewer, item: target.item, steward: true }, 'translate', sure, 'server') : { help, engine: offer.engine, name: offer.name };

	const [from, to] = [LANGUAGE_IN_ENGLISH[target.from] ?? target.from, SPOKEN[lang] ?? LANGUAGE_IN_ENGLISH[lang] ?? lang];
	const [lot] = inLots(missing);
	const [reader] = await readersFor(env, target.collectionId, allowed.engine);
	const words = await counted(db, target.collectionId, allowed, Math.ceil(lot.join('').length / PAGE_OF_TEXT), async () => {
		const read = readTranslation(await reader.ask({ words: translateWords(from, to, lot), shape: TRANSLATE_SHAPE, room: 8000 }), lot.length);
		if (!read) throw new HelpError('strange');
		return read;
	});
	const drafted = lot.flatMap((original, at) => (words[at] ? [{ original, words: words[at] }] : []));
	const row = before ?? (await beginTranslation(db, viewer, target, lang));
	await reopenFor(db, viewer, 'translation', row);
	await db.batch([
		// Somebody may have typed one of them in the meantime. A person's words stay.
		...drafted.map((one) => stmt(db, 'INSERT INTO translation_part (translation_id, original, words, unread) VALUES (?, ?, ?, 1) ON CONFLICT DO NOTHING', [row.id, one.original, one.words])),
		// What nobody has read is never public, also where one steward can publish alone.
		stmt(db, "UPDATE translation SET drafted_by = ?, updated_at = ?, status = CASE WHEN status = 'published' THEN 'draft' ELSE status END WHERE id = ?", [reader.model, Date.now(), row.id])
	]);
	if (before?.status === 'published') await findable(db, target);
	await record(db, about(viewer, target, row, 'drafted_by_software', { by: allowed.name, model: reader.model, parts: drafted.length }));
	return { drafted: drafted.length, left: missing.length - drafted.length };
}

/** Where a language is written in more than one way, the one our own pages use. */
const SPOKEN: Record<string, string> = { es: 'Spanish as written in Latin America', pt: 'Portuguese as written in Brazil', 'zh-Hans': 'Simplified Chinese' };

// ------------------------------------------------------------------ the list in the Desk

export interface Listed {
	kind: Translated;
	id: string;
	title: string;
	line: string;
	status: string;
	/** Null where nobody has begun. */
	translation: 'draft' | 'review' | 'published' | null;
	unread: number;
}

/** Everything of a collection that this person may read and translate, with what there is in one language. */
export async function translationList(db: D1Database, viewer: Viewer, collectionId: string, lang: string): Promise<Listed[]> {
	const list = (kind: Exclude<Translated, 'collection'>, title: string, line: string, order: string) => {
		const access = kind === 'item' ? recordClause(viewer, 'item') : entityClause(viewer, kind);
		return all<Listed>(
			db,
			`SELECT '${kind}' AS kind, ${kind}.id, ${title} AS title, ${line} AS line, ${kind}.status, translation.status AS translation,
				(SELECT COUNT(*) FROM translation_part WHERE translation_part.translation_id = translation.id AND unread = 1) AS unread
			 FROM ${kind} LEFT JOIN translation ON translation.${kind}_id = ${kind}.id AND translation.lang = ? WHERE ${kind}.collection_id = ? AND ${kind}.status != 'withdrawn' AND ${access.sql} ORDER BY ${order} LIMIT 1000`,
			[lang, collectionId, ...access.params]
		);
	};
	const [own, tours, exhibits, stories, places, items] = await Promise.all([
		!isSteward(viewer, collectionId) ? [] : all<Listed>(
			db,
			`SELECT 'collection' AS kind, collection.id, collection.title, 'The collection and the front page' AS line, 'published' AS status, translation.status AS translation,
				(SELECT COUNT(*) FROM translation_part WHERE translation_part.translation_id = translation.id AND unread = 1) AS unread
			 FROM collection LEFT JOIN translation ON translation.collection_id = collection.id AND translation.lang = ? AND COALESCE(translation.item_id, translation.tour_id, translation.exhibit_id, translation.story_id, translation.place_id) IS NULL
			 WHERE collection.id = ?`,
			[lang, collectionId]
		),
		list('tour', 'tour.title', "'Tour'", 'tour.title COLLATE NOCASE'),
		list('exhibit', 'exhibit.title', "'Exhibit'", 'exhibit.title COLLATE NOCASE'),
		list('story', 'story.title', "'Story'", 'story.title COLLATE NOCASE'),
		list('place', 'place.name', "'Place'", 'place.name COLLATE NOCASE'),
		list('item', 'item.title', 'item.accession', 'item.accession')
	]);
	return [...own, ...tours, ...exhibits, ...stories, ...places, ...items];
}

/** Where the Desk works on it. */
export const translationAddress = (kind: string, id: string, lang: string) => `/desk/translations/${kind}/${id}?in=${encodeURIComponent(lang)}`;

/** Translations waiting for a second steward, for the Queue. */
export async function waitingTranslations(db: D1Database, collectionId: string) {
	const rows = await all<{ id: string; lang: string; updated_at: number; submitter: string | null; kind: Translated; target: string; title: string }>(
		db,
		`SELECT translation.id, translation.lang, translation.updated_at, member.name AS submitter,
			CASE WHEN translation.item_id IS NOT NULL THEN 'item' WHEN tour_id IS NOT NULL THEN 'tour' WHEN exhibit_id IS NOT NULL THEN 'exhibit' WHEN story_id IS NOT NULL THEN 'story' WHEN place_id IS NOT NULL THEN 'place' ELSE 'collection' END AS kind,
			COALESCE(translation.item_id, tour_id, exhibit_id, story_id, place_id, translation.collection_id) AS target,
			COALESCE((SELECT title FROM item WHERE item.id = translation.item_id), (SELECT title FROM tour WHERE tour.id = tour_id), (SELECT title FROM exhibit WHERE exhibit.id = exhibit_id),
				(SELECT title FROM story WHERE story.id = story_id), (SELECT name FROM place WHERE place.id = place_id), (SELECT title FROM collection WHERE collection.id = translation.collection_id)) AS title
		 FROM translation LEFT JOIN member ON member.id = translation.submitted_by WHERE translation.collection_id = ? AND translation.status = 'review'`,
		[collectionId]
	);
	return rows.map((row) => ({
		kind: 'translation',
		id: row.id,
		title: `${row.title}, in ${LANGUAGE_IN_ENGLISH[row.lang] ?? row.lang}`,
		updated_at: row.updated_at,
		submitter: row.submitter,
		collection_slug: '',
		href: translationAddress(row.kind, row.target, row.lang)
	}));
}

/** The thing a Desk address is about, for whoever may work on it. */
export async function requireTarget(event: RequestEvent, viewer: Viewer): Promise<Target> {
	const params = event.params as { kind?: string; id?: string };
	const target = await loadTarget(event.locals.db, viewer, event.locals.site.languages.own, params.kind ?? '', params.id ?? '');
	if (!target) error(404, 'We could not find that.');
	return target;
}
