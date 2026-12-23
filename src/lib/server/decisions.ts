import { error } from '@sveltejs/kit';
import type { Viewer } from './access.ts';
import { record } from './audit.ts';
import { shownCue } from './cues.ts';
import { all, run, stmt } from './db.ts';
import { publicFields } from './fields.ts';
import { decideCloudflare, decideOwn, HelpError, type Decided, type Trouble } from './helper-calls.ts';
import { counted, engineName, helpFor, mustBeAllowed, used, type Allowed, type Working } from './helpers.ts';
import type { ItemRow } from './items.ts';
import { loadScans } from './scans.ts';
import {
	askAboutColumn,
	askAboutPart,
	columnPlaces,
	COLUMNS_AT_ONCE,
	PARTS_AT_ONCE,
	readColumnAnswer,
	readOwnAddress,
	readPartAnswer,
	sentences,
	type AskedColumn,
	type ColumnAnswer,
	type Part,
	type Questions
} from '../shared/decisions.ts';
import type { OwnField } from '../shared/import.ts';
import { numberPages } from '../shared/pages.ts';
import { formatTime } from '../shared/transcript.ts';

/**
 * Software that picks an answer: where a column of a spreadsheet goes, and which
 * sentences may give away something private. The rules about what may be sent are
 * the ones in helpers.ts. Nothing it answers is stored, and nothing it answers
 * changes a record or who may see it. A person does both.
 */

type Decider = (ask: Questions) => Promise<Decided>;
const deciderFor = (env: Env, { help, engine }: Allowed): Decider => (engine === 'own' ? (ask) => decideOwn(help.own, ask) : (ask) => decideCloudflare(env, ask));

/** One at a time on a computer of their own, where questions side by side can change each other's answers. */
async function each<T, R>(items: T[], { engine }: Allowed, work: (item: T) => Promise<R>): Promise<R[]> {
	const width = engine === 'own' ? 1 : 6;
	const out: R[] = [];
	for (let at = 0; at < items.length; at += width) out.push(...(await Promise.all(items.slice(at, at + width).map(work))));
	return out;
}

// ------------------------------------------------------------------ columns

/** Where some columns of a spreadsheet might go. Null for one it gave no usable answer about. */
export async function suggestPlaces(env: Env, viewer: Viewer, collectionId: string, asked: AskedColumn[]): Promise<(ColumnAnswer | null)[]> {
	const db = env.DB;
	const help = await helpFor(db, env, collectionId);
	const allowed = { help, engine: help.decide, name: engineName(help, help.decide) };
	if (!allowed.engine) error(403, 'Help from software is off for this. A steward can turn it on in Settings.');
	if (!asked.length || asked.length > COLUMNS_AT_ONCE) error(400, `Ask about up to ${COLUMNS_AT_ONCE} columns at once.`);
	const own = await all<OwnField>(db, 'SELECT id, label, shown, standard FROM field WHERE collection_id = ? ORDER BY sort, label', [collectionId]);
	const places = columnPlaces(own);
	const decide = deciderFor(env, allowed);
	const answers = await counted(db, collectionId, allowed, 1, () => each(asked, allowed, (column) => decide(askAboutColumn(column, places))));
	await record(db, {
		actor: viewer,
		action: 'collection.software_matched_columns',
		targetType: 'collection',
		targetId: collectionId,
		collectionId,
		detail: { by: allowed.name, model: answers[0].model, columns: asked.length, values_sent: asked.some((column) => column.samples.length > 0) }
	});
	return answers.map((answer) => readColumnAnswer(answer.answers, places));
}

// ---------------------------------------------------------- private details

const FIELDS: [keyof ItemRow, string][] = [
	['title', 'Title'],
	['title_as_found', 'Title as found'],
	['summary', 'One-line summary'],
	['description', 'Description'],
	['alt_text', 'What the picture shows'],
	['content_note', 'Note before viewing'],
	['source', 'Source'],
	['rights_note', 'Notes on rights']
];

/** Everything in words that visitors would read, sentence by sentence. Private lines and unchecked drafts are left out, as they are for visitors. */
export async function partsOf(db: D1Database, item: ItemRow): Promise<Part[]> {
	const [facts, files, words, cues] = await Promise.all([
		publicFields(db, item.id),
		loadScans(db, item.id),
		all<{ file_id: string; page: number; body: string }>(db, 'SELECT file_id, page, body FROM passage WHERE item_id = ?', [item.id]),
		all<{ file_id: string; start_ms: number; body: string }>(db, `SELECT cue.file_id, cue.start_ms, cue.body FROM cue WHERE cue.item_id = ? AND ${shownCue('cue')} ORDER BY cue.file_id, cue.start_ms, cue.id`, [item.id])
	]);
	const texts = [
		...FIELDS.map(([key, where]) => ({ where, body: String(item[key] ?? '') })),
		...facts.map(({ label, value }) => ({ where: label, body: value })),
		...numberPages(files).flatMap(({ number, fileId, page }) => words.filter((row) => row.file_id === fileId && row.page === page).map(({ body }) => ({ where: `Page ${number}`, body })))
	];
	// A sentence often runs over several transcript lines, so lines are joined until one ends.
	let open: { file: string; where: string; body: string } | null = null;
	for (const cue of cues) {
		if (open && open.file === cue.file_id) open.body += ` ${cue.body}`;
		else {
			if (open) texts.push(open);
			open = { file: cue.file_id, where: `Transcript at ${formatTime(cue.start_ms)}`, body: cue.body };
		}
		if (/[.!?…。！？]["”’')\]]*\s*$/.test(open.body) || open.body.length > 300) {
			texts.push(open);
			open = null;
		}
	}
	if (open) texts.push(open);
	return texts.flatMap(({ where, body }) => sentences(body).map((sentence) => ({ where, body: sentence })));
}

export interface Marked extends Part {
	kinds: string[];
}
export interface Looked {
	marked: Marked[];
	/** How many sentences have been looked at, out of how many. */
	done: number;
	total: number;
	/** Changes when the words do, so that a long look never mixes two versions. */
	version: string;
}

/** Looks at the next few sentences of an item. The browser asks again until `done` reaches `total`. */
export async function lookForPrivate(working: Working, sure: string, from: number, version: string): Promise<Looked> {
	const { env, item } = working;
	const allowed = await mustBeAllowed(working, 'decide', sure, 'server');
	const parts = await partsOf(env.DB, item);
	if (!parts.length) error(400, 'There are no words to look through yet.');
	const now = `${parts.length}.${parts.reduce((sum, part, index) => (sum * 31 + part.body.length * (index + 1)) % 1_000_000_007, 7)}`;
	if (from > 0 && version !== now) error(409, 'The words changed in the meantime. Look again.');
	const next = parts.slice(from, from + PARTS_AT_ONCE);
	const decide = deciderFor(env, allowed);
	const marked = await counted(env.DB, item.collection_id, allowed, 1, async () => {
		const answers = await each(next, allowed, async (part) => {
			const { model, answers } = await decide(askAboutPart(part.body));
			const kinds = readPartAnswer(answers);
			// An answer that cannot be read is never taken for a harmless sentence.
			if (!kinds) throw new HelpError('strange');
			return { model, kinds };
		});
		if (from === 0) await used(working, 'item.software_looked_for_private_details', { by: allowed.name, model: answers[0]?.model ?? '' });
		return next.flatMap((part, index) => (answers[index].kinds.length ? [{ ...part, kinds: answers[index].kinds }] : []));
	});
	return { marked, done: from + next.length, total: parts.length, version: now };
}

// -------------------------------------------------------------- own computer

const TRIED: Partial<Record<Trouble, string>> = {
	busy: 'Nothing answered at that address. Check that the program is running. The first time, it has to finish its download before it answers.',
	address: 'That address sent the request somewhere else. Check it.',
	model: 'Something answered at that address, but it cannot do this. Start the program with the command above.',
	room: 'The program was started with too little room. Use the whole command above.'
};

/** Tries it first, with two made-up questions, the longest one among them. */
export async function saveOwn(env: Env, viewer: Viewer, collectionId: string, typed: string): Promise<string | null> {
	if (env.SELF_HOSTED !== '1') return 'This works only when the archive itself runs on a computer of your own.';
	const read = readOwnAddress(typed);
	if ('problem' in read) return read.problem;
	const { address } = read;
	try {
		const places = columnPlaces([]);
		const column = await decideOwn(address, askAboutColumn({ heading: 'Name of the artist', samples: ['Mary Example'] }, places));
		const part = await decideOwn(address, askAboutPart('For copies call Mary Example at 555-0100 after six.'));
		if (!readColumnAnswer(column.answers, places) || !readPartAnswer(part.answers)?.includes('contact')) return 'The program answered, but it missed a phone number in a made-up sentence. Start it with the command above, which names a model we have tried.';
	} catch (problem) {
		if (!(problem instanceof HelpError)) throw problem;
		return TRIED[problem.trouble] ?? 'The program did not give a useful answer. Start it with the command above.';
	}
	await run(env.DB, 'INSERT INTO helper (collection_id, decide_address) VALUES (?, ?) ON CONFLICT (collection_id) DO UPDATE SET decide_address = excluded.decide_address', [collectionId, address]);
	await record(env.DB, { actor: viewer, action: 'collection.software_address_saved', targetType: 'collection', targetId: collectionId, collectionId, detail: { address } });
	return null;
}

/** Whatever used it is off again. */
export async function forgetOwn(db: D1Database, viewer: Viewer, collectionId: string) {
	await db.batch([
		stmt(db, "UPDATE helper SET decide_by = '', decide_on_review = 0 WHERE collection_id = ? AND decide_by = 'own'", [collectionId]),
		stmt(db, "UPDATE helper SET decide_address = '' WHERE collection_id = ?", [collectionId])
	]);
	await record(db, { actor: viewer, action: 'collection.software_address_removed', targetType: 'collection', targetId: collectionId, collectionId });
}
