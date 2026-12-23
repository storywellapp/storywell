import { checkedCue } from './cues.ts';
import { all } from './db.ts';
import { lockedByNarrator, readTerms, type NarratorTerms } from './interviews.ts';
import { repeatsKept } from '../shared/kept-words.ts';

/** Quotes from interviews, in stories and exhibits, checked each time they are shown. */
export interface AskedQuote {
	id: string;
	itemId: string;
	body: string;
	/** Where it begins in the recording, in seconds, if somebody said. */
	start: number | null;
}

export type WhyKept = 'moment' | 'unchecked' | 'words';

/** What a steward reads in the Desk about a quote visitors do not get. */
const WHY: Record<WhyKept, string> = {
	moment: 'Visitors do not see this quote, because it begins in a part of the recording that is kept private.',
	unchecked: 'Visitors do not see this quote yet, because nobody has checked that part of the transcript against the recording.',
	words: 'Visitors do not see this quote, because it repeats words from a part of the interview that is kept private.'
};

export async function narratorTerms(db: D1Database, itemIds: string[]): Promise<Map<string, NarratorTerms>> {
	const rows = await all<{ item_id: string; terms: string }>(db, 'SELECT item_id, terms FROM interview WHERE item_id IN (SELECT value FROM json_each(?))', [
		JSON.stringify(itemIds)
	]);
	return new Map(rows.map((row) => [row.item_id, readTerms(row.terms)]));
}

/**
 * Which quotes repeat something kept back, and why: they begin at a private
 * moment or in a draft transcript nobody has checked, or they carry words of a
 * private line. A line can become private long after somebody quoted it, so this
 * is asked every time.
 */
export async function keptQuotes(db: D1Database, quotes: AskedQuote[]): Promise<Map<string, WhyKept>> {
	const out = new Map<string, WhyKept>();
	if (!quotes.length) return out;
	const ids = [...new Set(quotes.map((quote) => quote.itemId))];
	const [cues, terms] = await Promise.all([
		all<{ item_id: string; start_ms: number; end_ms: number; body: string; restricted: number; checked: number }>(
			db,
			`SELECT item_id, start_ms, end_ms, body, restricted, ${checkedCue()} AS checked FROM cue
			 WHERE item_id IN (SELECT value FROM json_each(?)) ORDER BY item_id, file_id, start_ms, id`,
			[JSON.stringify(ids)]
		),
		narratorTerms(db, ids)
	]);
	for (const itemId of ids) {
		const limits = terms.get(itemId) ?? {};
		const lines = cues
			.filter((cue) => cue.item_id === itemId)
			.map((cue) => ({ ...cue, text: cue.body, state: cue.restricted || lockedByNarrator(limits, cue) ? ('kept' as const) : cue.checked ? ('open' as const) : ('unread' as const) }));
		const repeats = repeatsKept(lines);
		for (const quote of quotes.filter((quote) => quote.itemId === itemId)) {
			const moment = quote.start === null ? null : { start_ms: quote.start * 1000, end_ms: quote.start * 1000 + 1000 };
			const there = moment ? lines.filter((line) => line.start_ms < moment.end_ms && line.end_ms > moment.start_ms) : [];
			if (there.some((line) => line.state === 'kept') || (moment && lockedByNarrator(limits, moment))) out.set(quote.id, 'moment');
			else if (repeats(quote.body)) out.set(quote.id, 'words');
			else if (there.some((line) => line.state === 'unread')) out.set(quote.id, 'unchecked');
		}
	}
	return out;
}

/** Empties the words in these columns that a narrator or a steward has closed since somebody copied them out. */
export async function hushWords<Row extends { item_id: string }>(db: D1Database, rows: Row[], columns: (keyof Row & string)[]): Promise<Row[]> {
	const asked = rows.flatMap((row, n) => columns.flatMap((column) => (row[column] ? [{ id: `${n} ${column}`, itemId: row.item_id, body: String(row[column]), start: null }] : [])));
	const kept = await keptQuotes(db, asked);
	return rows.map((row, n) => ({ ...row, ...Object.fromEntries(columns.filter((column) => kept.has(`${n} ${column}`)).map((column) => [column, null])) }));
}

/** The same answer for the Desk: the first words of each quote left out, and the reason. */
export async function quoteNotes(db: D1Database, quotes: AskedQuote[]): Promise<{ name: string; note: string }[]> {
	const kept = await keptQuotes(db, quotes);
	return quotes.flatMap(({ id, body }) => {
		const why = kept.get(id);
		return why ? [{ name: `“${body.length > 70 ? `${body.slice(0, 70).trimEnd()}…` : body}”`, note: WHY[why] }] : [];
	});
}
