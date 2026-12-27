import { ANONYMOUS, ELSEWHERE, entityClause, noteClause, recordClause } from './access.ts';
import { checkedCue, shownCue } from './cues.ts';
import { all, one } from './db.ts';
import { quotesIn as exhibitQuotes, type ExhibitBlockRow } from './exhibits.ts';
import { featureOn } from './features.ts';
import { guideContents, loadGuide } from './finding-aids.ts';
import { shownPoint } from '../shared/geo.ts';
import { openFileClause, publicFiles } from './public-files.ts';
import { hushWords, keptQuotes } from './quotes.ts';
import { SCHEMA_VERSION } from './schema-version.ts';
import { personClause } from './search.ts';
import { loadSite } from './site.ts';
import { quotesIn as storyQuotes, type BlockRow } from './stories.ts';
import { oldMapsFor } from './old-maps.ts';
import { routeFor } from './routes.ts';
import { streetsFor } from './streets.ts';
import { readAccounts, accountLines } from './accounts.ts';
import { GUIDE_PARTS } from '../shared/finding-aid.js';
import { numbersIn, sourceLines } from '../shared/walk.ts';
import { COPY_TABLES, type Copy, type Row } from '../shared/copy/tables.ts';

/** 3: files keep their names, every table is here, and it can be put back. */
export const COPY_VERSION = 3;
const PAGE = 500;

const TABLES = new Map(COPY_TABLES.map((table) => [table.key, table]));

/** The part of a copy that is not a list. */
export async function copyHeader(db: D1Database, collectionId: string, address: string): Promise<Copy> {
	const [site, collection, team, accounts] = await Promise.all([
		loadSite(db),
		one<Row>(db, 'SELECT * FROM collection WHERE id = ?', [collectionId]),
		all<{ name: string; role: string }>(
			db,
			`SELECT member.name, collection_role.role FROM collection_role JOIN member ON member.id = collection_role.member_id
			 WHERE collection_role.collection_id = ? ORDER BY collection_role.role DESC, member.name`,
			[collectionId]
		),
		readAccounts(db)
	]);
	return {
		format: 'storywell-export',
		version: COPY_VERSION,
		schema: SCHEMA_VERSION,
		scope: 'everything',
		exported_at: new Date().toISOString(),
		site: { name: site.name, tagline: site.tagline, accent: site.accent, look: site.look, contact: site.contact, address },
		team,
		accounts: accountLines(accounts),
		collection: collection!
	};
}

/** Some of one list, and where the next part begins. Null for a list that is not in a copy. */
export async function copyPage(db: D1Database, collectionId: string, key: string, after: number, limit = PAGE): Promise<{ rows: Row[]; next: number | null } | null> {
	const table = TABLES.get(key);
	if (!table || key === 'collection') return null;
	const found = await all<Row & { _row: number }>(
		db,
		`SELECT ${table.name}.*${table.also ? `, ${table.also}` : ''}, ${table.name}.rowid AS _row FROM ${table.from} AND ${table.name}.rowid > ?2 ORDER BY ${table.name}.rowid LIMIT ?3`,
		[collectionId, after, limit]
	);
	const last = found.at(-1)?._row ?? null;
	const rows = found.map(({ _row, ...row }) => {
		for (const column of table.leaveOut ?? []) delete row[column];
		return row as Row;
	});
	return { rows, next: found.length === limit ? last : null };
}

/** The whole copy in one piece, for the nightly job and for older copies of the terminal tool. */
export async function wholeCopy(db: D1Database, collectionId: string, address: string): Promise<Copy> {
	const copy = await copyHeader(db, collectionId, address);
	for (const { key } of COPY_TABLES) {
		if (key === 'collection') continue;
		const list: Row[] = [];
		for (let after: number | null = -1; after !== null; ) {
			const page: { rows: Row[]; next: number | null } = (await copyPage(db, collectionId, key, after))!;
			list.push(...page.rows);
			after = page.next;
		}
		copy[key] = list;
	}
	return copy;
}

const ITEM_COLUMNS = `item.id, item.accession, item.title, item.title_as_found, item.kind, item.summary, item.description, item.creator, item.publisher,
	item.date_text, item.date_sort, item.language, item.place, item.source, item.source_url, item.rights, item.rights_holder, item.rights_note, item.credit_line,
	item.content_note, item.local_id, item.series, item.alt_text, item.file_access, item.height_mm, item.width_mm`;

/**
 * What any visitor can see, and nothing else, as a copy that can be put on any
 * web host. Every list here asks the same question the page it comes from asks,
 * with nobody signed in. tests/e2e/copies.test.mjs looks for leaks.
 */
export async function publicCopy(db: D1Database, collectionId: string, address: string): Promise<Copy> {
	const { accounts: _accounts, team: _team, ...header } = await copyHeader(db, collectionId, address);
	const c = header.collection;
	const collection: Row = Object.fromEntries(['id', 'slug', 'title', 'summary', 'statement', 'language_note', 'answers_to', 'collects', 'declines', 'decides'].map((key) => [key, c[key] ?? '']));
	const record = recordClause(ANONYMOUS, 'item');
	const open = openFileClause(true);
	const visible = `item.collection_id = ? AND ${record.sql}`;
	const from = [collectionId, ...record.params];
	const person = personClause(ANONYMOUS);
	const entity = (alias: string) => entityClause(ANONYMOUS, alias);
	const list = async (name: 'exhibit' | 'story' | 'gathering' | 'tour' | 'place', feature: 'exhibits' | 'stories' | 'gatherings' | 'places', columns: string) => {
		const access = entity(name);
		return all<Row>(db, `SELECT ${columns} FROM ${name} WHERE ${name}.collection_id = ? AND ${name}.status = 'published' AND ${access.sql} AND ${featureOn(name, feature)} ORDER BY ${name}.created_at`, [collectionId, ...access.params]);
	};

	const [items, subjects, fields, itemFields, voices, people, names, findings, exhibits, stories, gatherings, tours, places] = await Promise.all([
		all<Row>(db, `SELECT ${ITEM_COLUMNS} FROM item WHERE ${visible} ORDER BY item.accession`, from),
		all<Row>(db, `SELECT item_subject.* FROM item_subject JOIN item ON item.id = item_subject.item_id WHERE ${visible}`, from),
		all<Row>(db, 'SELECT id, key, standard, label, shown, sort FROM field WHERE collection_id = ? AND shown = 1 ORDER BY sort', [collectionId]),
		all<Row>(
			db,
			`SELECT item_field.* FROM item_field JOIN field ON field.id = item_field.field_id JOIN item ON item.id = item_field.item_id
			 WHERE ${visible} AND field.shown = 1 AND field.collection_id = item.collection_id`,
			from
		),
		all<Row>(
			db,
			`SELECT voice.id, voice.item_id, voice.author, voice.relation, voice.body FROM voice JOIN item ON item.id = voice.item_id
			 WHERE ${visible} AND voice.status = 'published' AND voice.access = 'public'`,
			from
		),
		all<Row>(db, `SELECT person.id, person.name, person.born, person.died, person.summary, person.uri FROM person WHERE person.collection_id = ? AND ${person.sql}`, [collectionId, ...person.params]),
		all<Row>(
			db,
			`SELECT person_name.id, person_name.person_id, person_name.name FROM person_name JOIN person ON person.id = person_name.person_id WHERE person.collection_id = ? AND ${person.sql}`,
			[collectionId, ...person.params]
		),
		all<Row>(db, `SELECT id, statement, certainty, note FROM finding WHERE collection_id = ? AND status = 'published' AND ${featureOn('finding', 'findings')}`, [collectionId]),
		list('exhibit', 'exhibits', 'exhibit.id, exhibit.slug, exhibit.title, exhibit.subtitle, exhibit.summary, exhibit.credits, exhibit.look, exhibit.room, exhibit.room_size, exhibit.cover_item_id, exhibit.access, exhibit.status, exhibit.published_at'),
		list('story', 'stories', 'story.id, story.slug, story.title, story.summary, story.cover_item_id'),
		list('gathering', 'gatherings', 'gathering.id, gathering.slug, gathering.title, gathering.kind, gathering.date_text, gathering.date_sort, gathering.place, gathering.series, gathering.people_count, gathering.summary, gathering.body, gathering.cover_item_id'),
		list('tour', 'places', 'tour.id, tour.slug, tour.title, tour.summary, tour.length_note, tour.care_note, tour.travel, tour.credits'),
		list('place', 'places', 'place.id, place.name, place.summary, place.lat, place.lng, place.precision')
	]);
	const shownItems = new Set(items.map((item) => item.id));
	const shownPlaces = new Set(places.map((place) => place.id));
	const ids = (rows: Row[]) => JSON.stringify(rows.map((row) => row.id));
	const among = (table: string, column: string, rows: Row[]) =>
		all<Row>(db, `SELECT * FROM ${table} WHERE ${column} IN (SELECT value FROM json_each(?)) ORDER BY rowid`, [ids(rows)]);

	const [files, passages, cues, interviews, mentions, evidence, blocks, storyBlocks, stops, itemPlaces, links, guide, notes] = await Promise.all([
		publicFiles(db, items.map((item) => String(item.id)), true),
		// The words on a page are the page, so they follow the file. Words only software has read wait for a person here.
		all<Row>(
			db,
			`SELECT passage.id, passage.item_id, passage.file_id, passage.page, passage.body, passage.source FROM passage JOIN file ON file.id = passage.file_id JOIN item ON item.id = passage.item_id
			 WHERE item.collection_id = ? AND ${open.sql} AND NOT (passage.source = 'machine' AND file.text_checked_at IS NULL)`,
			[collectionId, ...open.params]
		),
		all<Row>(
			db,
			`SELECT cue.id, cue.item_id, cue.file_id, cue.start_ms, cue.end_ms, cue.restricted,
				CASE WHEN cue.restricted = 0 THEN cue.speaker ELSE '' END AS speaker, CASE WHEN cue.restricted = 0 THEN cue.body ELSE '' END AS body
			 FROM cue JOIN file ON file.id = cue.file_id JOIN item ON item.id = cue.item_id
			 WHERE item.collection_id = ? AND ${open.sql} AND (cue.restricted = 1 OR ${shownCue('cue')}) AND ${checkedCue('cue')}`,
			[collectionId, ...open.params]
		),
		all<Row>(
			db,
			`SELECT interview.item_id, interview.narrator, interview.interviewer, interview.recorded_on, interview.recorded_where FROM interview JOIN item ON item.id = interview.item_id WHERE ${visible}`,
			from
		),
		all<Row>(db, `SELECT mention.id, mention.person_id, mention.item_id, mention.reading FROM mention JOIN item ON item.id = mention.item_id WHERE ${visible}`, from),
		all<Row>(
			db,
			`SELECT evidence.id, evidence.finding_id, evidence.item_id, evidence.support,
				CASE WHEN EXISTS (SELECT 1 FROM file WHERE file.item_id = item.id AND ${open.sql}) THEN evidence.quote END AS quote
			 FROM evidence JOIN item ON item.id = evidence.item_id WHERE ${visible}`,
			[...open.params, ...from]
		),
		among('exhibit_block', 'exhibit_id', exhibits),
		among('story_block', 'story_id', stories),
		among('tour_stop', 'tour_id', tours),
		all<Row>(db, 'SELECT item_place.* FROM item_place JOIN place ON place.id = item_place.place_id WHERE place.collection_id = ?', [collectionId]),
		all<Row>(db, 'SELECT item_link.id, item_link.item_id, item_link.other_id, item_link.kind FROM item_link JOIN item ON item.id = item_link.item_id WHERE item.collection_id = ?', [collectionId]),
		loadGuide(db, collectionId),
		guideContents(db, ANONYMOUS, collectionId)
	]);
	const heard = noteClause(ANONYMOUS);
	const [pictures, broughtTo, said] = await Promise.all([
		among('tour_picture', 'stop_id', stops),
		all<Row>(db, 'SELECT gathering_id, item_id, sort FROM gathering_item WHERE gathering_id IN (SELECT value FROM json_each(?)) ORDER BY sort', [ids(gatherings)]),
		// Who does what, and by when, are the group's own business. See inGroup() in access.ts.
		all<Row>(
			db,
			`SELECT gathering_note.id, gathering_note.gathering_id, gathering_note.kind, gathering_note.body, gathering_note.topic, gathering_note.said_by, gathering_note.settled_at, gathering_note.outcome, gathering_note.sort
			 FROM gathering_note JOIN gathering ON gathering.id = gathering_note.gathering_id WHERE gathering_id IN (SELECT value FROM json_each(?)) AND ${heard.sql} ORDER BY gathering_note.sort, gathering_note.created_at`,
			[ids(gatherings), ...heard.params]
		)
	]);
	const ways = await Promise.all(tours.map(async (tour) => ({ tour_id: tour.id as string, ...(await routeFor(db, String(tour.id))) })));
	// A tour's list also holds the collection's, so each map is kept once.
	const laid = new Map<string, Row>();
	for (const tourId of [null, ...tours.map((tour) => String(tour.id))]) {
		for (const { id, accession, title, date, corners, opacity } of await oldMapsFor(db, ELSEWHERE, { collectionId, tourId })) {
			if (!laid.has(id)) laid.set(id, { id, tour_id: tourId, accession, title, date, corners: JSON.stringify(corners), opacity });
		}
	}
	const streets = await Promise.all(tours.map(async (tour) => ({ tour_id: tour.id as string, map: await streetsFor(db, collectionId, String(tour.id)) })));
	const entries = await among('exhibit_entry', 'block_id', blocks);

	const entriesOf = new Map(blocks.map((block) => [String(block.id), [] as { item_id: string | null }[]]));
	for (const entry of entries) entriesOf.get(String(entry.block_id))?.push({ item_id: entry.item_id as string | null });
	const kept = new Set([
		...(await keptQuotes(db, exhibitQuotes(blocks as unknown as ExhibitBlockRow[], entriesOf))).keys(),
		...(await keptQuotes(db, storyQuotes(storyBlocks as unknown as BlockRow[]))).keys()
	]);
	const opened = new Set([...files.keys()]);
	// A quote is the item's own words, so it needs the item's files to be open.
	const quotable = (block: Row, itemId: unknown) => !kept.has(String(block.id)) && (!itemId || opened.has(String(itemId)));
	const seen = (row: Row) => (!row.item_id || shownItems.has(row.item_id)) && (!row.place_id || shownPlaces.has(row.place_id));
	// As on the exhibit's page: a label goes when everything it is about has gone. See exhibitFor.
	const stays = (block: Row): boolean => {
		if (block.kind === 'text') return Boolean(block.title || block.body);
		if (block.kind === 'quote') return quotable(block, entriesOf.get(String(block.id))?.[0]?.item_id);
		const left = entries.filter((entry) => entry.block_id === block.id && seen(entry));
		return block.kind === 'recording' ? left.some((entry) => opened.has(String(entry.item_id))) : left.length > 0;
	};
	const inOrder = blocks.toSorted((a, b) => String(a.exhibit_id).localeCompare(String(b.exhibit_id)) || Number(a.sort) - Number(b.sort));
	const shownBlocks = inOrder.filter((block, at) => {
		if (block.kind !== 'section') return stays(block);
		const end = inOrder.findIndex((one, n) => n > at && (one.kind === 'section' || one.exhibit_id !== block.exhibit_id));
		const inside = inOrder.slice(at + 1, end < 0 ? undefined : end);
		return Boolean(block.body) || inside.length === 0 || inside.some(stays);
	});
	const shownBlockIds = new Set(shownBlocks.map((block) => block.id));
	const shownPeople = new Set(people.map((one) => one.id));
	const shownFindings = new Set(findings.map((one) => one.id));

	const fileRows: Row[] = [];
	const webCopies: Row[] = [];
	for (const [itemId, open] of files) {
		open.forEach((file, sort) => {
			fileRows.push({ id: file.id, item_id: itemId, sha256: file.sha256, name: file.name, role: file.thumb ? 'thumb' : 'original', pages: file.pages, sort, mime: file.mime, size: file.size, width: file.width, height: file.height });
			if (file.web && file.web.sha256 !== file.sha256) webCopies.push({ file_id: file.id, sha256: file.web.sha256, mime: file.web.mime, size: file.web.size, width: file.web.width, height: file.web.height });
		});
	}
	const shownStops = stops.filter((stop) => shownPlaces.has(stop.place_id));
	const shownStopIds = new Set(shownStops.map((stop) => stop.id));
	const shownFileIds = new Set(fileRows.map((file) => file.id));
	// Item numbers typed into a stop's sources. The page leaves out a line that names a closed item, and so does this.
	const numbers = numbersIn(shownStops.map((stop) => stop.sources).join('\n'));
	const openNumbers = new Set(items.map((item) => item.accession));
	const closedNumbers = new Set(numbers.filter((number) => !openNumbers.has(number)));
	const guideWords = guide?.status === 'published' ? guide : null;

	return {
		...header,
		scope: 'public',
		team: [],
		collection,
		items: items.map((item) => (opened.has(String(item.id)) ? item : { ...item, alt_text: '' })),
		subjects,
		fields,
		item_fields: itemFields,
		voices,
		files: fileRows,
		web_copies: webCopies,
		passages,
		cues,
		interviews,
		people,
		names,
		mentions: mentions.filter((row) => shownPeople.has(row.person_id)),
		findings,
		evidence: await hushWords(db, evidence.filter((row) => shownFindings.has(row.finding_id)) as (Row & { item_id: string })[], ['quote']),
		places: places.map(({ lat, lng, precision, ...place }) => {
			const point = shownPoint(precision as 'exact', lat as number | null, lng as number | null);
			return { ...place, lat: point?.lat ?? null, lng: point?.lng ?? null };
		}),
		item_places: itemPlaces.filter((row) => row.place_id && seen(row)).map(({ item_id, place_id }) => ({ item_id, place_id })),
		exhibits: exhibits.map((row) => (row.cover_item_id && !shownItems.has(row.cover_item_id) ? { ...row, cover_item_id: null } : row)),
		exhibit_blocks: shownBlocks,
		exhibit_entries: entries.filter((row) => shownBlockIds.has(row.block_id) && seen(row)),
		stories: stories.map((row) => (row.cover_item_id && !shownItems.has(row.cover_item_id) ? { ...row, cover_item_id: null } : row)),
		story_blocks: storyBlocks.filter((block) => seen(block) && (block.kind !== 'quote' || quotable(block, block.item_id))),
		gatherings: gatherings.map((row) => (row.cover_item_id && !shownItems.has(row.cover_item_id) ? { ...row, cover_item_id: null } : row)),
		gathering_items: broughtTo.filter(seen),
		gathering_notes: said,
		tours,
		tour_stops: shownStops.map((stop) => ({
			...stop,
			...(stop.item_id && !shownItems.has(stop.item_id) ? { item_id: null, at: null } : {}),
			...(stop.voice_item_id && !opened.has(String(stop.voice_item_id)) ? { voice_item_id: null, voice_start_s: null, voice_end_s: null } : {}),
			sources: sourceLines(String(stop.sources), new Map(), closedNumbers).join('\n')
		})),
		tour_pictures: pictures.filter((row) => shownStopIds.has(row.stop_id) && opened.has(String(row.item_id))),
		file_views: (await among('file_view', 'file_id', fileRows)).filter((row) => shownFileIds.has(row.file_id)),
		street_maps: streets.flatMap(({ tour_id, map }) => (map ? [{ tour_id, body: JSON.stringify(map) }] : [])),
		tour_routes: ways.flatMap(({ tour_id, route, legs }) => (route ? [{ tour_id, route: JSON.stringify(route), legs: JSON.stringify(legs) }] : [])),
		old_maps: [...laid.values()],
		links: links.filter((row) => shownItems.has(row.item_id) && shownItems.has(row.other_id)),
		guides: guideWords ? [Object.fromEntries([...GUIDE_PARTS.map((part) => part.key), 'creator_kind'].map((key) => [key, guideWords[key] ?? '']))] : [],
		series_notes: guideWords ? notes.series.filter((one) => one.description || one.dates || one.extent || one.always_named).map(({ items: _items, ...one }) => ({ ...one })) : []
	};
}
