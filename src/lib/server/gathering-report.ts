import { ANONYMOUS, entityClause, noteClause, recordClause, type Viewer } from './access.ts';
import { all } from './db.ts';
import { csvCell } from './catalog.ts';
import { inner, type GatheringRow } from './gatherings.ts';
import { gatheringLabel, NOTE_KINDS, noteWords, tally } from '../shared/gatherings.ts';

export interface Asked {
	/** Who will read it: 'open' for anyone, the id of a circle, or 'stewards'. It decides what is in it. */
	reader: string;
	from?: number;
	to?: number;
	series?: string;
}

export interface ReportGathering extends Pick<GatheringRow, 'id' | 'slug' | 'title' | 'kind' | 'date_text' | 'date_sort' | 'place' | 'series' | 'people_count' | 'summary' | 'status'> {
	items: number;
	notes: { kind: string; body: string; topic: string; said_by: string; who: string; due_on: string; settled_at: number | null; outcome: string }[];
}

/**
 * What a group did in a stretch of time. For readers outside, it holds what a
 * stranger could find on the site and nothing more, however it is printed.
 */
export async function gatheringReport(db: D1Database, viewer: Viewer, collectionId: string, options: Asked) {
	const circles = await all<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [collectionId]);
	// A circle that is gone, or is another collection's, gets what a stranger gets.
	const reader = options.reader === 'stewards' || circles.some((circle) => circle.id === options.reader) ? options.reader : 'open';
	// One group's plans are not another group's business, so a report is for one circle.
	const as: Viewer = reader === 'stewards' ? viewer : { ...ANONYMOUS, circles: reader === 'open' ? [] : [reader] };
	const shown = recordClause(as, 'item');
	const seen = entityClause(as, 'gathering');
	const where: string[] = [];
	const params: (string | number)[] = [];
	const add = (sql: string, value: string | number | undefined) => value !== undefined && value !== '' && (where.push(`AND ${sql}`), params.push(value));
	add('gathering.series = ? COLLATE NOCASE', options.series);
	add('gathering.date_sort >= ?', options.from);
	add('gathering.date_sort <= ?', options.to);
	const status = reader === 'stewards' ? '' : "AND gathering.status = 'published'";
	const rows = await all<Omit<ReportGathering, 'notes'>>(
		db,
		`SELECT gathering.id, gathering.slug, gathering.title, gathering.kind, gathering.date_text, gathering.date_sort, gathering.place, gathering.series, gathering.people_count, gathering.summary, gathering.status,
			(SELECT COUNT(*) FROM gathering_item JOIN item ON item.id = gathering_item.item_id WHERE gathering_item.gathering_id = gathering.id AND item.status = 'published' AND ${shown.sql}) AS items
		 FROM gathering WHERE gathering.collection_id = ? ${status} AND ${seen.sql} ${where.join(' ')} ORDER BY gathering.date_sort IS NULL, gathering.date_sort, gathering.created_at LIMIT 1000`,
		[...shown.params, collectionId, ...seen.params, ...params]
	);
	const allowed = noteClause(as);
	// Who does what, and by when, is for that gathering's own group.
	const group = inner(as);
	const notes = await all<ReportGathering['notes'][number] & { gathering_id: string }>(
		db,
		`SELECT gathering_note.gathering_id, gathering_note.kind, gathering_note.body, gathering_note.topic, gathering_note.said_by, gathering_note.settled_at, gathering_note.outcome,
			CASE WHEN ${group.sql} THEN gathering_note.who ELSE '' END AS who, CASE WHEN ${group.sql} THEN gathering_note.due_on ELSE '' END AS due_on
		 FROM gathering_note JOIN gathering ON gathering.id = gathering_note.gathering_id
		 WHERE gathering_note.gathering_id IN (SELECT value FROM json_each(?)) AND gathering_note.status = 'kept' AND ${allowed.sql} ORDER BY gathering_note.sort, gathering_note.created_at LIMIT 10000`,
		[...group.params, ...group.params, JSON.stringify(rows.map((row) => row.id)), ...allowed.params]
	);
	const gatherings: ReportGathering[] = rows.map((row) => ({ ...row, notes: notes.filter((note) => note.gathering_id === row.id).map(({ gathering_id: _id, ...note }) => note) }));
	const counted = gatherings.filter((row) => row.people_count !== null);
	return {
		reader,
		readers: [{ key: 'open', title: 'Anyone, such as a funder. Only what is public.' }, ...circles.map((circle) => ({ key: circle.id, title: `${circle.name}. Their plans and next steps too.` })), { key: 'stewards', title: 'Stewards. Everything, drafts included.' }],
		gatherings,
		totals: {
			gatherings: gatherings.length,
			people: counted.reduce((sum, row) => sum + (row.people_count ?? 0), 0),
			counted: counted.length,
			items: gatherings.reduce((sum, row) => sum + row.items, 0),
			...tally(notes)
		}
	};
}

/** One line for each note, and one for a gathering without any. */
export function reportCsv(gatherings: ReportGathering[]): string {
	const head = ['Gathering', 'Kind', 'Date', 'Place', 'Part of', 'People', 'In one sentence', 'Pictures and recordings', 'Note', 'What was said', 'Topic', 'Said by', 'Who does it', 'By when', 'Settled', 'What came of it'];
	const lines = gatherings.flatMap((row) => {
		const about = [row.title, gatheringLabel(row.kind), row.date_text, row.place, row.series, row.people_count === null ? '' : String(row.people_count), row.summary, String(row.items)];
		if (!row.notes.length) return [[...about, '', '', '', '', '', '', '', '']];
		return NOTE_KINDS.flatMap((kind) => row.notes.filter((note) => note.kind === kind.key)).map((note) => [...about, noteWords(note.kind).title, note.body, note.topic, note.said_by, note.who, note.due_on, note.settled_at === null ? '' : 'Yes', note.outcome]);
	});
	return '\ufeff' + [head, ...lines].map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const dayNumber = (value: string | null): number | undefined => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Number(value.replaceAll('-', '')) : undefined);
/** What the address of the report asks for. Without a word about the reader, it is for strangers. */
export function askedFor(url: URL): Asked {
	return {
		reader: url.searchParams.get('for') ?? 'open',
		from: dayNumber(url.searchParams.get('from')),
		to: dayNumber(url.searchParams.get('to')),
		series: url.searchParams.get('part-of')?.trim() || undefined
	};
}
