import { error, type RequestEvent } from '@sveltejs/kit';
import { canContribute, isSteward, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { requireMember } from './guards.ts';
import { answerMachine, closeKept, dropCopies, dropMachineDraft, keepStretches, loadInterview, lockedByNarrator, readTerms, stretchesToKeep, withStretches, type CueRow, type InterviewRow, type NarratorTerms } from './interviews.ts';
import { reindexItem, type ItemRow } from './items.ts';
import { reopenItem } from './review.ts';
import { hear, SPEECH_MODEL, SpeechError } from './speech.ts';
import { covers, linesFrom, mergeRanges, overlaps, wavLength, type Range } from '../shared/draft.ts';

/** Writing, drafting and checking the transcript of one recording. */

export interface RecordingRow {
	id: string;
	item_id: string;
	text_source: string;
	text_checked_at: number | null;
	text_drafted_ms: number | null;
	text_checked_ms: number | null;
	duration_ms: number | null;
}

export interface Work {
	viewer: Viewer;
	item: ItemRow;
	interview: InterviewRow;
	file: RecordingRow;
	steward: boolean;
}

const RECORDING = 'id, item_id, text_source, text_checked_at, text_drafted_ms, text_checked_ms, duration_ms';

/** The recording a signed-in person may work on, or a 404. */
export async function loadWork(event: RequestEvent, fileId: string): Promise<Work> {
	const viewer = requireMember(event);
	const db = event.locals.db;
	const file = await one<RecordingRow>(db, `SELECT ${RECORDING} FROM file WHERE id = ? AND role = 'original'`, [fileId]);
	const item = file && (await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [file.item_id]));
	const interview = item && (await loadInterview(db, item.id));
	if (!file || !item || !interview) error(404, 'We could not find that.');
	const steward = isSteward(viewer, item.collection_id);
	const own = item.status === 'draft' && item.created_by === viewer.memberId && canContribute(viewer, item.collection_id);
	if (!steward && !own) error(404, 'We could not find that.');
	return { viewer, item, interview, file, steward };
}

const isDraft = (file: RecordingRow) => file.text_source === 'machine' && file.text_checked_at === null;

/** A published interview with new words goes back for review, like any item. */
export const reopen = reopenItem;

// ---------------------------------------------------------------- drafting

export type DraftState = 'off' | 'not_asked' | 'refused' | 'withdrawn' | 'missing' | 'steward_only' | 'ready';

/** Whether software may write a draft now. All three switches are read here. */
export async function draftState(db: D1Database, env: Env, item: ItemRow, terms: NarratorTerms, steward: boolean): Promise<DraftState> {
	const collection = await one<{ machine_transcripts: number }>(db, 'SELECT machine_transcripts FROM collection WHERE id = ?', [item.collection_id]);
	if (collection?.machine_transcripts !== 1) return 'off';
	if (item.status === 'withdrawn') return 'withdrawn';
	// A deposited recording also needs the yes its depositor gave or did not give.
	if (item.deposit_id && item.ai_allowed !== 1) return 'refused';
	if (terms.machine_transcript === false) return 'refused';
	if (terms.machine_transcript !== true) return 'not_asked';
	if (!steward) return 'steward_only';
	if (!env.AI) return 'missing';
	return 'ready';
}

const REFUSED: Record<Exclude<DraftState, 'ready'>, string> = {
	off: 'This collection does not use software to draft transcripts. A steward can turn it on in Settings.',
	not_asked: 'The narrator has not said yes to a draft written by software, so nothing was sent.',
	refused: 'The narrator said no to a draft written by software, so nothing was sent.',
	withdrawn: 'This interview was withdrawn.',
	steward_only: 'Only stewards can ask for a draft.',
	missing: 'This installation is not connected to speech recognition.'
};

async function mustBeReady(db: D1Database, env: Env, work: Work) {
	const state = await draftState(db, env, work.item, readTerms(work.interview.terms), work.steward);
	if (state !== 'ready') error(403, REFUSED[state]);
}

/** Everything that must stay out of a draft: the narrator's stretches and any private line. */
async function privateStretches(db: D1Database, fileId: string, terms: NarratorTerms): Promise<Range[]> {
	const lines = await all<{ start_ms: number; end_ms: number }>(db, 'SELECT start_ms, end_ms FROM cue WHERE file_id = ? AND restricted = 1', [fileId]);
	return mergeRanges([...(terms.private_ranges ?? []), ...lines.map((line) => [line.start_ms, line.end_ms] as Range)]);
}

export interface DraftProgress {
	drafted_ms: number;
	skip: Range[];
}

/** Begins a draft, or picks up one that stopped. `again` throws an unchecked draft away first. */
export async function startDraft(db: D1Database, env: Env, work: Work, again: boolean): Promise<DraftProgress> {
	await mustBeReady(db, env, work);
	const { file, item, viewer, interview } = work;
	const resume = isDraft(file) && file.text_drafted_ms !== null && !again;
	if (!resume) {
		if (isDraft(file)) await dropMachineDraft(db, item.id, file.id);
		else if (await one(db, "SELECT 1 FROM cue WHERE file_id = ? AND body <> '' LIMIT 1", [file.id])) {
			error(409, 'This recording already has a transcript, so nothing was sent.');
		}
		await run(
			db,
			`UPDATE file SET text_source = 'machine', text_state = 'transcribed', text_drafted_ms = 0,
				text_checked_ms = NULL, text_checked_at = NULL, text_checked_by = NULL WHERE id = ?`,
			[file.id]
		);
		await record(db, {
			actor: viewer,
			action: 'interview.software_draft_started',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { accession: item.accession, model: SPEECH_MODEL }
		});
	}
	return { drafted_ms: resume ? file.text_drafted_ms! : 0, skip: await privateStretches(db, file.id, readTerms(interview.terms)) };
}

/** Hears one piece and adds its lines. Safe to send again: the same piece is never added twice. */
export async function draftPiece(db: D1Database, env: Env, work: Work, start_ms: number, end_ms: number, wav: ArrayBuffer) {
	await mustBeReady(db, env, work);
	const { file, item, interview } = work;
	if (!isDraft(file) || file.text_drafted_ms === null) error(409, 'There is no draft under way for this recording.');
	if (!Number.isInteger(start_ms) || !Number.isInteger(end_ms) || start_ms < 0 || end_ms <= start_ms || end_ms - start_ms > 61000) error(400, 'That piece is not the right length.');
	const length = wavLength(wav);
	// The sound has to be as long as it says it is, or its times mean nothing.
	if (length === null || Math.abs(length - (end_ms - start_ms)) > 20) error(400, 'That piece of sound could not be read.');
	if (start_ms < file.text_drafted_ms) error(409, 'That piece has already been written down.');
	const terms = readTerms(interview.terms);
	if (overlaps(await privateStretches(db, file.id, terms), start_ms, end_ms)) error(403, 'Part of that is private, so it was not sent.');

	const language = /^[a-z]{2}$/i.test(item.language.trim()) ? item.language.trim().toLowerCase() : null;
	let lines;
	try {
		lines = linesFrom(await hear(env, wav, language), start_ms, end_ms);
	} catch (problem) {
		if (!(problem instanceof SpeechError)) throw problem;
		if (problem.problem === 'missing') error(501, REFUSED.missing);
		if (problem.problem === 'used_up') error(429, 'Cloudflare’s free amount for today is used up. The draft is kept as far as it got. Carry on tomorrow, or move the account to Cloudflare’s paid plan.');
		error(503, 'Speech recognition did not answer.');
	}

	// A narrator or steward may have said no while the sound was being heard, so
	// every switch is read again in the same step that writes the words down. So are
	// the narrator's private stretches, by cue_kept_when_added in migrations/0005.
	const still = `EXISTS (SELECT 1 FROM file JOIN item ON item.id = file.item_id JOIN collection ON collection.id = item.collection_id
			JOIN interview ON interview.item_id = item.id
		WHERE file.id = ? AND file.text_source = 'machine' AND file.text_checked_at IS NULL AND file.text_drafted_ms = ?
			AND collection.machine_transcripts = 1 AND item.status <> 'withdrawn' AND json_extract(interview.terms, '$.machine_transcript') = 1)`;
	const added = lines.map((line) => ({ id: newId(), ...line }));
	const results = await db.batch([
		...added.map((line) =>
			stmt(
				db,
				`INSERT INTO cue (id, item_id, file_id, start_ms, end_ms, speaker, body, restricted)
				 SELECT ?, ?, ?, ?, ?, ?, ?, 0 WHERE ${still}`,
				[line.id, item.id, file.id, line.start_ms, line.end_ms, line.speaker, line.body, file.id, file.text_drafted_ms]
			)
		),
		stmt(db, `UPDATE file SET text_drafted_ms = ? WHERE id = ? AND ${still}`, [end_ms, file.id, file.id, file.text_drafted_ms])
	]);
	if ((results[results.length - 1].meta?.changes ?? 0) === 0) {
		await mustBeReady(db, env, { ...work, item: (await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [item.id])) ?? item, interview: (await loadInterview(db, item.id)) ?? interview });
		error(409, 'Someone else is working on this draft.');
	}
	const saved = await all<CueRow>(
		db,
		'SELECT id, file_id, start_ms, end_ms, speaker, body, restricted FROM cue WHERE id IN (SELECT value FROM json_each(?)) ORDER BY start_ms, end_ms',
		[JSON.stringify(added.map((line) => line.id))]
	);
	return { drafted_ms: end_ms, lines: saved };
}

export async function finishDraft(db: D1Database, work: Work, duration_ms: number) {
	const { file, item, viewer } = work;
	if (!isDraft(file) || file.text_drafted_ms === null) error(409, 'There is no draft under way for this recording.');
	const length = file.duration_ms ?? duration_ms;
	await run(db, 'UPDATE file SET text_drafted_ms = MAX(text_drafted_ms, ?), duration_ms = COALESCE(duration_ms, ?) WHERE id = ?', [length, length, file.id]);
	const count = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM cue WHERE file_id = ? AND restricted = 0', [file.id]);
	await record(db, {
		actor: viewer,
		action: 'interview.software_draft_finished',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, model: SPEECH_MODEL, lines: count?.n ?? 0, minutes: Math.round(length / 60000) }
	});
}

export async function discardDraft(db: D1Database, work: Work) {
	const { file, item, viewer } = work;
	if (!isDraft(file)) error(409, 'There is no unchecked draft to delete.');
	const removed = await dropMachineDraft(db, item.id, file.id);
	await record(db, {
		actor: viewer,
		action: 'interview.software_draft_deleted',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, lines: removed }
	});
}

export const passOnAnswer = (db: D1Database, work: Work, yes: boolean, note: string) =>
	answerMachine(db, { ...work.interview, collection_id: work.item.collection_id }, yes, 'desk', work.viewer, note);

// ---------------------------------------------------------------- checking

export interface LineEdit {
	id: string;
	start_ms: number;
	end_ms: number;
	speaker: string;
	body: string;
	restricted: boolean;
	/** True the first time a line is sent, so an old line is never mistaken for a new one. */
	added?: boolean;
}

export interface Changes {
	/** What the page was opened with. If the draft was deleted since, nothing is saved. */
	source: string;
	lines: LineEdit[];
	removed: string[];
	checked_ms?: number | null;
}

const clampTime = (value: unknown) => Math.min(360000000, Math.max(0, Math.round(Number(value) || 0)));

export function readChanges(body: unknown): Changes {
	const input = (body ?? {}) as Partial<Record<keyof Changes, unknown>>;
	const lines = Array.isArray(input.lines) ? input.lines.slice(0, 400) : [];
	return {
		source: String(input.source ?? ''),
		lines: lines
			.filter((line) => typeof line?.id === 'string' && /^[a-z0-9]{8,40}$/i.test(line.id))
			.map((line) => {
				const start_ms = clampTime(line.start_ms);
				return {
					id: line.id as string,
					start_ms,
					end_ms: Math.max(start_ms + 1, clampTime(line.end_ms)),
					speaker: String(line.speaker ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
					body: String(line.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 4000),
					restricted: line.restricted === true,
					added: line.added === true
				};
			}),
		removed: (Array.isArray(input.removed) ? input.removed : []).filter((id) => typeof id === 'string').slice(0, 400) as string[],
		checked_ms: input.checked_ms === undefined || input.checked_ms === null ? null : clampTime(input.checked_ms)
	};
}

/**
 * Saves edits from the checking screen. Making something private takes effect at
 * once. New words, or opening something that was private, on a published interview
 * send it back for review.
 */
export async function saveLines(db: D1Database, work: Work, changes: Changes) {
	const { file, item, viewer } = work;
	if (changes.source !== file.text_source) error(409, 'This transcript was replaced or deleted since you opened it. Load the page again to see it as it is now.');
	const allowed = readTerms((await loadInterview(db, item.id))?.terms);
	const before = await all<CueRow>(db, 'SELECT id, file_id, start_ms, end_ms, speaker, body, restricted FROM cue WHERE file_id = ?', [file.id]);
	const now = new Map(before.map((line) => [line.id, line]));
	const planned = new Map<string, Pick<CueRow, 'id' | 'start_ms' | 'end_ms' | 'body'>>(now);
	for (const id of changes.removed) planned.delete(id);
	for (const line of changes.lines) planned.set(line.id, line);
	const more = stretchesToKeep(allowed, before, [...planned.values()]);
	const terms = withStretches(allowed, more);
	const statements = keepStretches(db, item.id, more);
	let words = false;
	let marks = 0;

	for (const id of changes.removed) {
		if (!now.delete(id)) continue;
		words = true;
		statements.push(stmt(db, 'DELETE FROM cue WHERE id = ? AND file_id = ?', [id, file.id]));
	}
	for (const line of changes.lines) {
		const old = now.get(line.id);
		if (!old && !line.added) error(409, 'Someone else changed this transcript. Load the page again to see it as it is now.');
		const next: CueRow = { ...line, file_id: file.id, restricted: line.restricted || lockedByNarrator(terms, line) ? 1 : 0 };
		if (old) {
			if (old.body !== next.body || old.speaker !== next.speaker || old.start_ms !== next.start_ms || old.end_ms !== next.end_ms) words = true;
			else if (old.restricted === next.restricted) continue;
			if (old.restricted !== next.restricted) marks++;
			statements.push(
				stmt(db, 'UPDATE cue SET start_ms = ?, end_ms = ?, speaker = ?, body = ?, restricted = ? WHERE id = ? AND file_id = ?', [
					next.start_ms,
					next.end_ms,
					next.speaker,
					next.body,
					next.restricted,
					next.id,
					file.id
				])
			);
		} else {
			words = true;
			if (next.restricted) marks++;
			statements.push(
				stmt(db, 'INSERT INTO cue (id, item_id, file_id, start_ms, end_ms, speaker, body, restricted) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING', [
					next.id,
					item.id,
					file.id,
					next.start_ms,
					next.end_ms,
					next.speaker,
					next.body,
					next.restricted
				])
			);
		}
		now.set(line.id, next);
	}
	// A line nobody touched can lie in a stretch that is private only now.
	for (const line of now.values()) {
		if (line.restricted || !lockedByNarrator(terms, line)) continue;
		marks++;
		now.set(line.id, { ...line, restricted: 1 });
		statements.push(stmt(db, 'UPDATE cue SET restricted = 1 WHERE id = ? AND file_id = ?', [line.id, file.id]));
	}

	const closedRanges = (lines: Iterable<CueRow>): Range[] => [...lines].filter((line) => line.restricted).map((line) => [line.start_ms, line.end_ms]);
	const was = closedRanges(before);
	const is = closedRanges(now.values());
	const opened = !covers(is, was);
	const closed = !covers(was, is);

	if (changes.checked_ms !== null && changes.checked_ms !== undefined) {
		statements.push(stmt(db, 'UPDATE file SET text_checked_ms = MAX(COALESCE(text_checked_ms, 0), ?) WHERE id = ?', [changes.checked_ms, file.id]));
	}
	if (words) {
		statements.push(
			stmt(db, "UPDATE file SET text_state = 'transcribed', text_source = CASE WHEN text_source = '' THEN 'typed' ELSE text_source END WHERE id = ?", [file.id])
		);
	}
	// A draft nobody has checked is not on show, so changing it changes nothing public.
	const movedToReview = (words && !isDraft(file)) || opened ? await reopen(db, item, viewer.memberId) : false;
	for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));

	const copyRemoved = closed ? await dropCopies(db, item.id) : false;
	if (closed || opened || (words && item.status === 'published')) await reindexItem(db, item.id);

	if (marks || opened || closed) {
		await record(db, {
			actor: viewer,
			action: 'interview.private_lines_changed',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { changed: marks, copy_removed: copyRemoved }
		});
	}
	// Edits save every few seconds. The history keeps one entry for each sitting, and
	// the search index catches up then, on checking and on publishing.
	if (words) {
		const recent = await one(
			db,
			"SELECT 1 FROM event WHERE action = 'interview.transcript_edited' AND target_id = ? AND actor_id = ? AND at > ? LIMIT 1",
			[item.id, viewer.memberId, Date.now() - 30 * 60000]
		);
		if (!recent) {
			await record(db, {
				actor: viewer,
				action: 'interview.transcript_edited',
				targetType: 'item',
				targetId: item.id,
				collectionId: item.collection_id,
				detail: { accession: item.accession }
			});
			await reindexItem(db, item.id);
		}
	}
	return {
		source: words && file.text_source === '' ? 'typed' : file.text_source,
		locked: [...now.values()].filter((line) => lockedByNarrator(terms, line)).map((line) => line.id),
		movedToReview,
		copyRemoved
	};
}

/** A steward says they have checked the words against the recording. */
export async function checkTranscript(db: D1Database, work: Work, checked: boolean) {
	const { file, item, viewer, steward } = work;
	if (!steward) error(403, 'Only a steward can say that a transcript has been checked.');
	const lines = await one<{ n: number; last: number }>(db, "SELECT COUNT(*) AS n, COALESCE(MAX(end_ms), 0) AS last FROM cue WHERE file_id = ? AND body <> ''", [file.id]);
	if (checked && !lines?.n) error(400, 'There are no words to check yet.');
	const listened = file.text_checked_ms ?? 0;
	// Words that were waiting for this are new to visitors, so a published interview goes back for review before they show.
	const movedToReview = checked && isDraft(file) ? await reopen(db, item, viewer.memberId) : false;
	const [closed] = await db.batch([
		closeKept(db, file.id),
		stmt(db, 'UPDATE file SET text_checked_at = ?, text_checked_by = ? WHERE id = ?', [checked ? Date.now() : null, checked ? viewer.memberId : null, file.id])
	]);
	if (closed.results.length) await dropCopies(db, item.id);
	await reindexItem(db, item.id);
	await record(db, {
		actor: viewer,
		action: checked ? 'interview.transcript_checked' : 'interview.transcript_needs_checking',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, lines: lines?.n ?? 0, ...(checked ? { heard_seconds: Math.round(listened / 1000), of_seconds: Math.round((file.duration_ms ?? lines?.last ?? 0) / 1000) } : {}) }
	});
	return { movedToReview };
}

/** The browser reads a recording's length, because the server never opens the sound. */
export async function keepLength(db: D1Database, work: Work, duration_ms: number) {
	if (work.file.duration_ms === null && Number.isFinite(duration_ms) && duration_ms > 0) {
		await run(db, 'UPDATE file SET duration_ms = ? WHERE id = ?', [clampTime(duration_ms), work.file.id]);
	}
}
