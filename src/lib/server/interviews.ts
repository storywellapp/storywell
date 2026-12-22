import type { Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, randomToken, run, sha256Hex, stmt } from './db.ts';
import { attachFiles, createItem, reindexItem, withdrawItem, type IncomingFile, type ItemRow } from './items.ts';
import { dateSort } from '../shared/dates.ts';
import type { Cue } from '../shared/transcript.ts';

// Anything that shows transcript lines to a visitor uses one of these.
export { checkedCue, loadPublicCues, shownCue } from './cues.ts';

export type ReviewStatus = 'not_sent' | 'sent' | 'approved' | 'changes' | 'waived' | 'withdrawn';
export type ConsentMethod = '' | 'recorded' | 'signed' | 'link';

export interface InterviewRow {
	item_id: string;
	narrator: string;
	interviewer: string;
	recorded_on: string;
	recorded_where: string;
	consent_method: ConsentMethod;
	consent_at: number | null;
	consent_note: string;
	consent_sha256: string | null;
	terms: string;
	review_token_hash: string | null;
	review_link_by: string | null;
	review_link_at: number | null;
	review_status: ReviewStatus;
	review_note: string;
	reviewed_at: number | null;
	narrator_contact: string | null;
	purge_contact_at: number | null;
	created_at: number;
}

/**
 * What the narrator allowed. These are limits: stewards may keep an interview
 * narrower than this, never wider.
 */
export interface NarratorTerms {
	listen?: 'public' | 'stewards';
	search?: boolean;
	sealed_until?: number | null;
	/** Stretches of the recording, in milliseconds, that never leave the Desk. */
	private_ranges?: [number, number][];
	/**
	 * Whether software may write a first draft of the transcript. Only true means
	 * yes: a missing answer is a no. A no given by the narrator is theirs to change.
	 */
	machine_transcript?: boolean;
	machine_from?: 'desk' | 'narrator';
	machine_at?: number;
	/**
	 * What the narrator had allowed when stewards replaced their link. A
	 * replaced link can narrow these, never loosen them, because whoever made
	 * the link has seen it.
	 */
	floor?: Omit<NarratorTerms, 'floor'>;
}

/** Whichever of two sets of terms is narrower, point by point. */
function merge(a: NarratorTerms, b: NarratorTerms | undefined): Omit<NarratorTerms, 'floor'> {
	const machine = a.machine_transcript === false || b?.machine_transcript === false ? false : (a.machine_transcript ?? b?.machine_transcript);
	return { ...mergeSharing(a, b), ...(machine === undefined ? {} : { machine_transcript: machine }) };
}

function mergeSharing(a: NarratorTerms, b: NarratorTerms | undefined): Omit<NarratorTerms, 'floor'> {
	if (!b) return { listen: a.listen, search: a.search, sealed_until: a.sealed_until ?? null, private_ranges: a.private_ranges ?? [] };
	return {
		listen: a.listen === 'stewards' || b.listen === 'stewards' ? 'stewards' : (a.listen ?? b.listen),
		search: a.search === false || b.search === false ? false : (a.search ?? b.search),
		sealed_until: Math.max(a.sealed_until ?? 0, b.sealed_until ?? 0) || null,
		private_ranges: [...(b.private_ranges ?? []), ...(a.private_ranges ?? [])]
	};
}

/** A new approval, held to any floor a replaced link left behind. */
export function narrowest(next: NarratorTerms, floor: NarratorTerms['floor']): NarratorTerms {
	return floor ? { ...merge(next, floor), floor } : next;
}

/** The answer about software, carried over when the narrator saves their other choices. */
function machineAnswer(terms: NarratorTerms): NarratorTerms {
	const { machine_transcript, machine_from, machine_at } = terms;
	return machine_transcript === undefined ? {} : { machine_transcript, machine_from, machine_at };
}

export interface CueRow extends Cue {
	id: string;
	file_id: string;
	restricted: number;
}

export const REVIEW_LABEL: Record<ReviewStatus, string> = {
	not_sent: 'Not yet sent to the narrator',
	sent: 'Waiting for the narrator',
	approved: 'Approved by the narrator',
	changes: 'The narrator asked for changes',
	waived: 'Reviewed another way',
	withdrawn: 'Withdrawn by the narrator'
};

export const CONSENT_LABEL: Record<ConsentMethod, string> = {
	'': 'Not recorded',
	recorded: 'Given on the recording',
	signed: 'Signed form',
	link: 'Through the review link'
};

export function readTerms(value: string | null | undefined): NarratorTerms {
	try {
		const parsed = JSON.parse(value || '{}');
		return typeof parsed === 'object' && parsed ? parsed : {};
	} catch {
		return {};
	}
}

export const narratorAllows = (status: ReviewStatus) => status === 'approved' || status === 'waived';

export function lockedByNarrator(terms: NarratorTerms, cue: { start_ms: number; end_ms: number }): boolean {
	return (terms.private_ranges ?? []).some(([from, to]) => cue.start_ms < to && cue.end_ms > from);
}

export async function loadInterview(db: D1Database, itemId: string) {
	return one<InterviewRow>(db, 'SELECT * FROM interview WHERE item_id = ?', [itemId]);
}

export async function loadCues(db: D1Database, itemId: string) {
	return all<CueRow>(
		db,
		'SELECT id, file_id, start_ms, end_ms, speaker, body, restricted FROM cue WHERE item_id = ? ORDER BY start_ms, id',
		[itemId]
	);
}

export interface NewInterview {
	collectionId: string;
	narrator: string;
	interviewer: string;
	recorded_on: string;
	recorded_where: string;
	consent_method: ConsentMethod;
	consent_note: string;
	consent_sha256: string | null;
	summary: string;
	file: IncomingFile;
	/** The narrator's answer about software, if they were asked. */
	machine_transcript?: boolean;
	duration_ms?: number | null;
}

export async function createInterview(db: D1Database, viewer: Viewer, input: NewInterview) {
	const { id, accession } = await createItem(db, {
		collectionId: input.collectionId,
		createdBy: viewer.memberId,
		fields: {
			title: `Interview with ${input.narrator}`,
			kind: 'oral-history',
			creator: [input.narrator, input.interviewer && `interviewed by ${input.interviewer}`].filter(Boolean).join(', '),
			summary: input.summary,
			date_text: input.recorded_on,
			date_sort: dateSort(input.recorded_on),
			place: input.recorded_where
		}
	});
	await attachFiles(db, id, [input.file]);
	const now = Date.now();
	if (input.duration_ms) await run(db, "UPDATE file SET duration_ms = ? WHERE item_id = ? AND role = 'original'", [input.duration_ms, id]);
	const terms: NarratorTerms = input.machine_transcript === undefined ? {} : { machine_transcript: input.machine_transcript, machine_from: 'desk', machine_at: now };
	await run(
		db,
		`INSERT INTO interview (item_id, narrator, interviewer, recorded_on, recorded_where, consent_method, consent_at, consent_note, consent_sha256, terms, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		[
			id,
			input.narrator,
			input.interviewer,
			input.recorded_on,
			input.recorded_where,
			input.consent_method,
			input.consent_method && input.consent_method !== 'link' ? now : null,
			input.consent_note,
			input.consent_sha256,
			JSON.stringify(terms),
			now
		]
	);
	await record(db, {
		actor: viewer,
		action: 'interview.created',
		targetType: 'item',
		targetId: id,
		collectionId: input.collectionId,
		detail: { accession, sha256: input.file.sha256, consent: input.consent_method, ...(input.machine_transcript === undefined ? {} : { software_draft: input.machine_transcript ? 'yes' : 'no' }) }
	});
	return { id, accession };
}

/** A new link replaces any old one. The narrator keeps the link to change their mind later. */
export async function makeReviewLink(db: D1Database, viewer: Viewer, item: ItemRow, interview: InterviewRow) {
	const token = randomToken(32);
	const terms = readTerms(interview.terms);
	// Once a narrator has approved, a replacement link may only narrow what they allowed.
	// The same goes for a narrator's no to software, approved or not.
	const saidNo = terms.machine_transcript === false && terms.machine_from === 'narrator';
	const kept =
		interview.review_token_hash && (interview.review_status === 'approved' || saidNo) ? JSON.stringify({ ...terms, floor: merge(terms, terms.floor) }) : interview.terms;
	await run(
		db,
		`UPDATE interview SET review_token_hash = ?, review_link_by = ?, review_link_at = ?, terms = ?,
			review_status = CASE WHEN review_status IN ('not_sent', 'changes') THEN 'sent' ELSE review_status END WHERE item_id = ?`,
		[await sha256Hex(token), viewer.memberId, Date.now(), kept, interview.item_id]
	);
	await record(db, {
		actor: viewer,
		action: interview.review_token_hash ? 'interview.review_link_replaced' : 'interview.review_link_made',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id
	});
	return token;
}

/** A public copy may hold words that have just become private, so it goes until a new one is made. */
export async function dropCopies(db: D1Database, itemId: string): Promise<boolean> {
	const result = await run(db, 'DELETE FROM access_copy WHERE file_id IN (SELECT id FROM file WHERE item_id = ?)', [itemId]);
	return (result.meta?.changes ?? 0) > 0;
}

export async function findByReviewToken(db: D1Database, token: string) {
	if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return null;
	return one<InterviewRow & { collection_id: string; status: string; accession: string; title: string }>(
		db,
		`SELECT interview.*, item.collection_id, item.status, item.accession, item.title
		 FROM interview JOIN item ON item.id = interview.item_id WHERE interview.review_token_hash = ?`,
		[await sha256Hex(token)]
	);
}

/** Puts the narrator's limits into effect: private stretches, listening, sealing, search. */
export async function applyTerms(db: D1Database, itemId: string, terms: NarratorTerms) {
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [itemId]);
	if (!item) return;
	const cues = await loadCues(db, itemId);
	const closing = cues.filter((cue) => lockedByNarrator(terms, cue) && !cue.restricted);
	const statements = closing.map((cue) => stmt(db, 'UPDATE cue SET restricted = 1 WHERE id = ?', [cue.id]));
	if (terms.listen === 'stewards' && (item.file_access === 'public' || item.file_access === 'circle')) {
		statements.push(stmt(db, "UPDATE item SET file_access = 'stewards' WHERE id = ?", [itemId]));
	}
	if (terms.sealed_until && (!item.sealed_until || item.sealed_until < terms.sealed_until)) {
		statements.push(stmt(db, 'UPDATE item SET sealed_until = ? WHERE id = ?', [terms.sealed_until, itemId]));
	}
	for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
	if (closing.length) await dropCopies(db, itemId);
	await reindexItem(db, itemId);
}

export type NarratorDecision =
	| { kind: 'approve'; terms: NarratorTerms; contact: string }
	| { kind: 'changes'; note: string; contact: string }
	| { kind: 'withdraw' };

export async function narratorDecides(
	db: D1Database,
	interview: InterviewRow & { collection_id: string },
	decision: NarratorDecision
) {
	const now = Date.now();
	const actor = { memberId: null, name: interview.narrator };
	// The history says which link was used, since whoever made a link has seen it.
	const detail = { via: 'review link', link_made_by: interview.review_link_by, link_made_at: interview.review_link_at };
	const purge = now + 30 * 86400000;
	if (decision.kind === 'withdraw') {
		const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [interview.item_id]);
		if (item && item.status !== 'withdrawn') {
			await withdrawItem(db, { memberId: null, name: interview.narrator, isOwner: false, steward: [], contributor: [], circles: [] }, item, 'Withdrawn at the narrator’s request.');
		}
		await dropMachineDraft(db, interview.item_id);
		await run(db, "UPDATE interview SET review_status = 'withdrawn', reviewed_at = ?, purge_contact_at = ? WHERE item_id = ?", [
			now,
			purge,
			interview.item_id
		]);
	} else if (decision.kind === 'changes') {
		await run(
			db,
			"UPDATE interview SET review_status = 'changes', review_note = ?, narrator_contact = ?, reviewed_at = ?, purge_contact_at = ? WHERE item_id = ?",
			[decision.note, decision.contact || null, now, purge, interview.item_id]
		);
	} else {
		const current = readTerms(interview.terms);
		const terms = { ...narrowest(decision.terms, current.floor), ...machineAnswer(current) };
		await run(
			db,
			`UPDATE interview SET review_status = 'approved', terms = ?, review_note = '', narrator_contact = ?, reviewed_at = ?, purge_contact_at = ?,
				consent_method = CASE WHEN consent_method = '' THEN 'link' ELSE consent_method END,
				consent_at = COALESCE(consent_at, ?) WHERE item_id = ?`,
			[JSON.stringify(terms), decision.contact || null, now, purge, now, interview.item_id]
		);
		await applyTerms(db, interview.item_id, terms);
	}
	await record(db, {
		actor,
		action: `interview.narrator_${decision.kind === 'approve' ? 'approved' : decision.kind === 'changes' ? 'asked_for_changes' : 'withdrew'}`,
		targetType: 'item',
		targetId: interview.item_id,
		collectionId: interview.collection_id,
		detail
	});
}

export type MachineAnswer = { ok: true; removed: number } | { ok: false; reason: string };

/**
 * Keeps an answer to "may software write a first draft?". Stewards can pass on
 * what a narrator told them, and can always say no. They cannot turn a no that
 * came from the narrator into a yes. A no deletes any draft nobody has checked.
 */
export async function answerMachine(
	db: D1Database,
	interview: InterviewRow & { collection_id: string },
	yes: boolean,
	from: 'desk' | 'narrator',
	actor: Pick<Viewer, 'memberId' | 'name'>,
	note = ''
): Promise<MachineAnswer> {
	const terms = readTerms(interview.terms);
	if (yes && from === 'desk' && terms.machine_transcript === false && terms.machine_from === 'narrator') {
		return { ok: false, reason: 'The narrator said no on their own page, so only they can change it.' };
	}
	if (yes && terms.floor?.machine_transcript === false) {
		return { ok: false, reason: 'The answer given through an earlier link was no. A newer link can keep that answer, and cannot change it to yes.' };
	}
	// A steward repeating a narrator's no leaves it as the narrator's.
	const keep = !yes && terms.machine_transcript === false && terms.machine_from === 'narrator';
	const next: NarratorTerms = keep ? terms : { ...terms, machine_transcript: yes, machine_from: from, machine_at: Date.now() };
	await run(db, 'UPDATE interview SET terms = ? WHERE item_id = ?', [JSON.stringify(next), interview.item_id]);
	const removed = yes ? 0 : await dropMachineDraft(db, interview.item_id);
	await record(db, {
		actor,
		action: yes ? 'interview.software_draft_allowed' : 'interview.software_draft_refused',
		targetType: 'item',
		targetId: interview.item_id,
		collectionId: interview.collection_id,
		detail: { answered: from === 'narrator' ? 'on the review page' : 'told to a steward', ...(note ? { note } : {}), ...(removed ? { draft_lines_deleted: removed } : {}) }
	});
	return { ok: true, removed };
}

/**
 * Deletes every word written by software that nobody has checked. A line marked
 * private keeps its place and loses its words, because the mark is also what
 * stops visitors hearing that part of the recording.
 */
export async function dropMachineDraft(db: D1Database, itemId: string, fileId: string | null = null): Promise<number> {
	const drafts = `(SELECT id FROM file WHERE item_id = ? AND text_source = 'machine' AND text_checked_at IS NULL AND (? IS NULL OR id = ?))`;
	const which = [itemId, fileId, fileId];
	const [gone] = await db.batch([
		stmt(db, `DELETE FROM cue WHERE restricted = 0 AND file_id IN ${drafts} RETURNING id`, which),
		stmt(db, `UPDATE cue SET body = '', speaker = '' WHERE file_id IN ${drafts}`, which),
		stmt(
			db,
			`UPDATE file SET text_source = '', text_drafted_ms = NULL, text_checked_ms = NULL,
				text_state = CASE WHEN EXISTS (SELECT 1 FROM cue WHERE cue.file_id = file.id AND cue.body <> '') THEN text_state ELSE 'none' END
			 WHERE id IN ${drafts}`,
			which
		)
	]);
	await reindexItem(db, itemId);
	return gone.results.length;
}

/**
 * Replaces a recording's transcript. Lines inside a stretch the narrator kept
 * private stay private, however the new transcript divides them. Text put in
 * place of an unchecked software draft still counts as unchecked, so pasting a
 * draft back in is not a way around checking it.
 */
export async function replaceTranscript(db: D1Database, itemId: string, fileId: string, cues: Cue[], privateIndexes: Set<number>, bySoftware = false) {
	const interview = await loadInterview(db, itemId);
	const terms = readTerms(interview?.terms);
	const statements = [stmt(db, 'DELETE FROM cue WHERE file_id = ?', [fileId])];
	cues.forEach((cue, index) => {
		const restricted = privateIndexes.has(index) || lockedByNarrator(terms, cue) ? 1 : 0;
		statements.push(
			stmt(db, 'INSERT INTO cue (id, item_id, file_id, start_ms, end_ms, speaker, body, restricted) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
				newId(),
				itemId,
				fileId,
				cue.start_ms,
				cue.end_ms,
				cue.speaker,
				cue.body,
				restricted
			])
		);
	});
	for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
	await run(
		db,
		`UPDATE file SET text_state = 'transcribed', text_drafted_ms = NULL, text_checked_ms = NULL, text_checked_at = NULL, text_checked_by = NULL,
			text_source = CASE WHEN ? = 1 OR (text_source = 'machine' AND text_checked_at IS NULL) THEN 'machine' ELSE 'typed' END WHERE id = ?`,
		[bySoftware ? 1 : 0, fileId]
	);
	await reindexItem(db, itemId);
}

export async function setPrivateCues(db: D1Database, itemId: string, privateIds: Set<string>) {
	const interview = await loadInterview(db, itemId);
	const terms = readTerms(interview?.terms);
	const cues = await loadCues(db, itemId);
	const changes = cues
		.map((cue) => ({ cue, restricted: privateIds.has(cue.id) || lockedByNarrator(terms, cue) ? 1 : 0 }))
		.filter(({ cue, restricted }) => cue.restricted !== restricted);
	const statements = changes.map(({ cue, restricted }) => stmt(db, 'UPDATE cue SET restricted = ? WHERE id = ?', [restricted, cue.id]));
	for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
	const closed = changes.some(({ restricted }) => restricted === 1);
	const copyRemoved = closed ? await dropCopies(db, itemId) : false;
	await reindexItem(db, itemId);
	return { changed: changes.length, opened: changes.some(({ restricted }) => restricted === 0), copyRemoved };
}
