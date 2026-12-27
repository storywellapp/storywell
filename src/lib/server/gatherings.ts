import { error, type RequestEvent } from '@sveltejs/kit';
import { phrase } from '../i18n/say.ts';
import { canSeeEntity, entityClause, inGroup, isSteward, noteClause, type Access, type Viewer } from './access.ts';
import { record, recordMany } from './audit.ts';
import { slugify } from './collections.ts';
import { all, newId, one, run, sha256Hex, stmt } from './db.ts';
import { exhibitItems } from './exhibits.ts';
import { featureOn, requireFeature } from './features.ts';
import { requireMember } from './guards.ts';
import { deleteItemForGood, submitItem, type ChecklistAnswers, type ItemRow } from './items.ts';
import { waitReason } from './limits.ts';
import { secondReviewOn } from './review.ts';
import type { ExhibitItem } from '../exhibit/types.ts';
import { WIDTH, type NoteAudience, type NoteKind, type Widest } from '../shared/gatherings.ts';

export interface GatheringRow {
	id: string;
	collection_id: string;
	slug: string;
	title: string;
	kind: string;
	date_text: string;
	date_sort: number | null;
	place: string;
	series: string;
	people_count: number | null;
	summary: string;
	body: string;
	cover_item_id: string | null;
	access: Access;
	/** The group. Kept when the page is public, for the notes that are still for the group alone. */
	circle_id: string | null;
	wait_until: number | null;
	status: 'draft' | 'review' | 'published';
	submitted_by: string | null;
	created_by: string | null;
	created_at: number;
	updated_at: number;
	published_at: number | null;
	revision: number;
}

export interface NoteRow {
	id: string;
	gathering_id: string;
	kind: NoteKind;
	body: string;
	topic: string;
	said_by: string;
	access: NoteAudience;
	status: 'waiting' | 'review' | 'kept';
	submitted_by: string | null;
	who: string;
	due_on: string;
	settled_at: number | null;
	outcome: string;
	contribution_id: string | null;
	sort: number;
	created_at: number;
	updated_at: number;
}

/** What a page may show of a note. Who does it and by when are empty for anyone outside the group. */
export type ShownNote = Pick<NoteRow, 'id' | 'kind' | 'body' | 'topic' | 'said_by' | 'who' | 'due_on' | 'settled_at' | 'outcome'>;

export async function loadGathering(event: RequestEvent) {
	const viewer = requireMember(event);
	const gathering = await one<GatheringRow>(event.locals.db, 'SELECT * FROM gathering WHERE id = ?', [event.params.id!]);
	if (!gathering || !isSteward(viewer, gathering.collection_id)) error(404, 'We could not find that.');
	await requireFeature(event.locals.db, gathering.collection_id, 'gatherings');
	return { viewer, gathering };
}

export async function gatheringSlug(db: D1Database, collectionId: string, title: string, except = ''): Promise<string> {
	const base = slugify(title) || 'gathering';
	let slug = base;
	for (let n = 2; await one(db, 'SELECT 1 FROM gathering WHERE collection_id = ? AND slug = ? AND id != ?', [collectionId, slug, except]); n++) slug = `${base}-${n}`;
	return slug;
}

export const waitBlocks = (gathering: Pick<GatheringRow, 'access' | 'title' | 'wait_until'>): string | null => (gathering.access === 'public' ? waitReason(gathering) : null);

// ---------------------------------------------------------------------------
// What a reader sees

export interface ListedGathering {
	slug: string;
	collection: string;
	title: string;
	kind: string;
	date_text: string;
	date_sort: number | null;
	place: string;
	series: string;
	summary: string;
	status: string;
	/** Said on the page, so that a member of the group knows that it is not public. */
	access: Access;
	picture: string | null;
}

export async function listGatherings(db: D1Database, viewer: Viewer, collections: { id: string; slug: string }[], options: { series?: string; limit?: number; drafts?: boolean } = {}): Promise<ListedGathering[]> {
	if (!collections.length) return [];
	const seen = entityClause(viewer, 'gathering');
	const rows = await all<GatheringRow & { first: string | null }>(
		db,
		`SELECT gathering.*, (SELECT gathering_item.item_id FROM gathering_item JOIN item ON item.id = gathering_item.item_id
				WHERE gathering_item.gathering_id = gathering.id AND item.thumb_file_id IS NOT NULL AND item.status = 'published' ORDER BY gathering_item.sort LIMIT 1) AS first
		 FROM gathering WHERE gathering.collection_id IN (SELECT value FROM json_each(?)) AND ${seen.sql} ${options.drafts ? '' : "AND gathering.status = 'published'"}
			${options.series === undefined ? '' : 'AND gathering.series = ? COLLATE NOCASE'}
		 ORDER BY gathering.date_sort IS NULL, gathering.date_sort DESC, gathering.created_at DESC LIMIT ?`,
		[JSON.stringify(collections.map((collection) => collection.id)), ...seen.params, ...(options.series === undefined ? [] : [options.series]), options.limit ?? 500]
	);
	const pictures = await exhibitItems(db, viewer, rows.flatMap((row) => row.cover_item_id ?? row.first ?? []));
	return rows.map((row) => {
		const item = pictures.get(row.cover_item_id ?? row.first ?? '');
		return {
			slug: row.slug,
			collection: collections.find((collection) => collection.id === row.collection_id)!.slug,
			title: row.title,
			kind: row.kind,
			date_text: row.date_text,
			date_sort: row.date_sort,
			place: row.place,
			series: row.series,
			summary: row.summary,
			status: row.status,
			access: row.access,
			picture: item?.image && !item.content_note ? item.image.id : null
		};
	});
}

const SHOWN = `gathering_note.id, gathering_note.kind, gathering_note.body, gathering_note.topic, gathering_note.said_by, gathering_note.settled_at, gathering_note.outcome`;
/** Who does something and by when stay inside the group. */
export const inner = (viewer: Viewer) => ({
	sql: `(gathering.collection_id IN (SELECT value FROM json_each(?)) OR gathering.circle_id IN (SELECT value FROM json_each(?)))`,
	params: [JSON.stringify(viewer.steward), JSON.stringify(viewer.circles)]
});

export function notesOf(db: D1Database, viewer: Viewer, gatheringId: string): Promise<ShownNote[]> {
	const seen = noteClause(viewer);
	const group = inner(viewer);
	return all<ShownNote>(
		db,
		`SELECT ${SHOWN}, CASE WHEN ${group.sql} THEN gathering_note.who ELSE '' END AS who, CASE WHEN ${group.sql} THEN gathering_note.due_on ELSE '' END AS due_on
		 FROM gathering_note JOIN gathering ON gathering.id = gathering_note.gathering_id
		 WHERE gathering_note.gathering_id = ? AND gathering_note.status = 'kept' AND ${seen.sql} ORDER BY gathering_note.sort, gathering_note.created_at LIMIT 1000`,
		[...group.params, ...group.params, gatheringId, ...seen.params]
	);
}

export async function gatheringPage(db: D1Database, viewer: Viewer, collectionId: string, slug: string) {
	const gathering = await one<GatheringRow>(db, 'SELECT * FROM gathering WHERE collection_id = ? AND slug = ?', [collectionId, slug]);
	if (!gathering || !canSeeEntity(viewer, gathering)) return null;
	const ids = await all<{ item_id: string }>(
		db,
		`SELECT gathering_item.item_id FROM gathering_item JOIN item ON item.id = gathering_item.item_id
		 WHERE gathering_item.gathering_id = ? AND item.status = 'published' ORDER BY gathering_item.sort, item.accession LIMIT 500`,
		[gathering.id]
	);
	const [items, notes, group] = await Promise.all([
		exhibitItems(db, viewer, ids.map((row) => row.item_id)),
		notesOf(db, viewer, gathering.id),
		gathering.circle_id && inGroup(viewer, gathering) ? one<{ name: string }>(db, 'SELECT name FROM circle WHERE id = ?', [gathering.circle_id]) : null
	]);
	const cover = gathering.cover_item_id ? ((await exhibitItems(db, viewer, [gathering.cover_item_id])).get(gathering.cover_item_id) ?? null) : null;
	return {
		gathering,
		items: ids.map(({ item_id }) => items.get(item_id)).filter((item): item is ExhibitItem => item !== undefined),
		notes,
		cover: cover?.image && !cover.content_note ? cover : null,
		/** The name of the group, for people in it. */
		group: group?.name ?? null
	};
}

export interface FoundNote extends ShownNote {
	gathering: string;
	slug: string;
	date_text: string;
	date_sort: number | null;
	series: string;
}

/** Everything learned, hoped and asked in a collection, newest first. */
export function learning(db: D1Database, viewer: Viewer, collectionId: string, options: { kind?: string; topic?: string; series?: string; from?: number; to?: number } = {}): Promise<FoundNote[]> {
	const seen = noteClause(viewer);
	const group = inner(viewer);
	const where: string[] = [];
	const params: (string | number)[] = [];
	const add = (sql: string, value: string | number | undefined) => value !== undefined && value !== '' && (where.push(sql), params.push(value));
	add('gathering_note.kind = ?', options.kind);
	add('gathering_note.topic = ? COLLATE NOCASE', options.topic);
	add('gathering.series = ? COLLATE NOCASE', options.series);
	add('gathering.date_sort >= ?', options.from);
	add('gathering.date_sort <= ?', options.to);
	return all<FoundNote>(
		db,
		`SELECT ${SHOWN}, CASE WHEN ${group.sql} THEN gathering_note.who ELSE '' END AS who, CASE WHEN ${group.sql} THEN gathering_note.due_on ELSE '' END AS due_on,
			gathering.title AS gathering, gathering.slug, gathering.date_text, gathering.date_sort, gathering.series
		 FROM gathering_note JOIN gathering ON gathering.id = gathering_note.gathering_id
		 WHERE gathering.collection_id = ? AND gathering.status = 'published' AND gathering_note.status = 'kept' AND ${seen.sql} ${where.map((one) => `AND ${one}`).join(' ')}
		 ORDER BY gathering.date_sort IS NULL, gathering.date_sort DESC, gathering.created_at DESC, gathering_note.sort, gathering_note.created_at LIMIT 3000`,
		[...group.params, ...group.params, collectionId, ...seen.params, ...params]
	);
}

// ---------------------------------------------------------------------------
// The page for taking part

export const LINK_DAYS = 14;
export const SHARED_FILE_LIMIT = 2 * 1024 * 1024 * 1024;
/** One link can bring in this much in total, so a leaked link cannot run up a bill. */
export const SHARED_LINK_LIMIT = 20 * 1024 * 1024 * 1024;
export const MOST_FILES = 20;

export interface GatheringLink {
	id: string;
	gathering_id: string;
	words: string;
	allow_files: number;
	max_uses: number;
	uses: number;
	bytes_received: number;
	ends_at: number;
	revoked_at: number | null;
	created_at: number;
}

export async function findGatheringLink(db: D1Database, token: string): Promise<(GatheringLink & { collection_id: string }) | null> {
	const link = await one<GatheringLink & { collection_id: string }>(
		db,
		`SELECT gathering_link.*, gathering.collection_id FROM gathering_link JOIN gathering ON gathering.id = gathering_link.gathering_id
		 WHERE gathering_link.token_hash = ? AND ${featureOn('gathering', 'gatherings')}`,
		[await sha256Hex(token)]
	);
	return !link || link.revoked_at || link.ends_at < Date.now() || link.uses >= link.max_uses ? null : link;
}

export async function requireGatheringLink(db: D1Database, token: string) {
	const link = await findGatheringLink(db, token);
	if (!link) error(410, phrase('This link has ended. Ask a steward for a new one.'));
	return link;
}

/**
 * Forty people at one meeting share one connection, so the usual limit for one
 * address would stop most of them. This one lets ten times as many through.
 */
export async function limitCrowd(event: RequestEvent, scope: string) {
	const limiter = event.locals.env.RL_STRICT;
	if (!limiter) return;
	const { success } = await limiter.limit({ key: `${scope}:${event.getClientAddress()}:${crypto.getRandomValues(new Uint8Array(1))[0] % 10}` });
	if (!success) error(429, phrase('Too many tries. Wait a minute and try again.'));
}

export interface ContributionRow {
	id: string;
	gathering_id: string;
	link_id: string | null;
	name: string;
	widest: Widest;
	shown_in: string;
	read_at: number | null;
	taken_back_at: number | null;
	created_at: number;
}

/** What nobody has dealt with yet. Put a WHERE after it with AND. */
export const UNREAD = `contribution JOIN gathering ON gathering.id = contribution.gathering_id
	WHERE contribution.read_at IS NULL AND contribution.taken_back_at IS NULL AND ${featureOn('gathering', 'gatherings')}`;

export async function loadContribution(db: D1Database, token: string): Promise<(ContributionRow & { title: string; collection_id: string }) | null> {
	return one(
		db,
		`SELECT contribution.*, gathering.title, gathering.collection_id FROM contribution JOIN gathering ON gathering.id = contribution.gathering_id WHERE contribution.receipt_hash = ?`,
		[await sha256Hex(token)]
	);
}

const itemsSent = (db: D1Database, contributionId: string) =>
	all<ItemRow>(db, 'SELECT item.* FROM item JOIN gathering_item ON gathering_item.item_id = item.id WHERE gathering_item.contribution_id = ? ORDER BY gathering_item.sort', [contributionId]);

/** The history cannot be changed later, so it never holds the name somebody gave with what they sent. */
export const SENDER = { memberId: null, name: 'Someone who was there' };

const AUDIENCE: Record<Widest, { record: Access; note: NoteAudience }> = {
	stewards: { record: 'stewards', note: 'stewards' },
	group: { record: 'circle', note: 'group' },
	open: { record: 'public', note: 'open' }
};

/**
 * One decision about everything a person sent: who may see it, and that somebody
 * has looked. Pictures and recordings then go the way of every other item, with
 * a second steward where the collection has one.
 */
export async function keepContribution(
	db: D1Database,
	viewer: Viewer,
	gathering: GatheringRow,
	contribution: ContributionRow,
	audience: Widest,
	answers: ChecklistAnswers | null
): Promise<{ ok: true; waiting: number } | { ok: false; reason: string }> {
	if (contribution.taken_back_at !== null) return { ok: false, reason: 'The person who sent this has taken it back.' };
	if (WIDTH[audience] > WIDTH[contribution.widest]) return { ok: false, reason: 'That is wider than the person who sent it allowed.' };
	if (audience === 'group' && !gathering.circle_id) return { ok: false, reason: 'This gathering has no group yet. Choose one under “Who sees this”.' };
	const wait = audience === 'open' ? waitReason(gathering) : null;
	if (wait) return { ok: false, reason: wait };
	const items = (await itemsSent(db, contribution.id)).filter((item) => item.status === 'draft');
	if (audience !== 'stewards' && !answers) return { ok: false, reason: 'Answer all four questions first.' };
	const second = await secondReviewOn(db, gathering.collection_id);
	const now = Date.now();
	const reach = AUDIENCE[audience];
	// Nobody outside sees a note on a draft, and one on a page that is up already waits for a second person.
	const noteStatus = second && audience !== 'stewards' && gathering.status === 'published' ? 'review' : 'kept';
	await db.batch([
		stmt(db, "UPDATE gathering_note SET access = ?, status = ?, submitted_by = ?, updated_at = ? WHERE contribution_id = ? AND status = 'waiting'", [reach.note, noteStatus, viewer.memberId, now, contribution.id]),
		stmt(db, 'UPDATE contribution SET read_at = ? WHERE id = ?', [now, contribution.id]),
		...items.flatMap((item) => [
			stmt(db, 'UPDATE item SET record_access = ?, file_access = ?, updated_at = ? WHERE id = ?', [reach.record, reach.record, now, item.id]),
			stmt(db, 'DELETE FROM item_circle WHERE item_id = ?', [item.id]),
			...(audience === 'group' ? [stmt(db, "INSERT INTO item_circle (item_id, circle_id, scope) SELECT ?, ?, value FROM json_each('[\"record\", \"file\"]')", [item.id, gathering.circle_id])] : [])
		])
	]);
	if (audience !== 'stewards') await changedBy(db, viewer, gathering);
	let waiting = noteStatus === 'review' ? 1 : 0;
	await record(db, {
		actor: viewer,
		action: 'gathering.kept',
		targetType: 'gathering',
		targetId: gathering.id,
		collectionId: gathering.collection_id,
		detail: { contribution: contribution.id, audience, allowed: contribution.widest, items: items.map((item) => item.accession) }
	});
	if (audience !== 'stewards')
		for (const item of items) {
			const result = await submitItem(db, viewer, { ...item, record_access: reach.record, file_access: reach.record }, second, answers!);
			if (!result.ok) return result;
			if (result.status === 'review') waiting++;
		}
	return { ok: true, waiting };
}

/**
 * Whoever sent something can take all of it back. What was never shown is
 * deleted. What was shown is hidden, and the stewards are asked to delete it,
 * because an exhibit or a story may have to be mended first. Hiding happens in one
 * step, all or nothing. If deleting stops halfway, the page offers the button again.
 */
export async function takeBackContribution(env: Env, contribution: ContributionRow & { collection_id: string; title: string }) {
	const db = env.DB;
	const items = await itemsSent(db, contribution.id);
	const viewer: Viewer = { ...SENDER, isOwner: false, steward: [], contributor: [], circles: [] };
	if (contribution.taken_back_at === null) {
		const now = Date.now();
		const shown = items.filter((item) => item.published_at !== null);
		const hiding = shown.filter((item) => item.status !== 'withdrawn');
		const list = JSON.stringify(hiding.map((item) => item.id));
		const changes = [
			stmt(db, "UPDATE contribution SET taken_back_at = ?, name = '' WHERE id = ?", [now, contribution.id]),
			stmt(db, 'DELETE FROM gathering_note WHERE contribution_id = ?', [contribution.id]),
			stmt(db, "UPDATE item SET status = 'withdrawn', withdrawn_at = ?, withdrawn_by = NULL, tombstone = 'Taken back by the person who sent it.', updated_at = ? WHERE id IN (SELECT value FROM json_each(?))", [now, now, list]),
			stmt(db, "UPDATE item SET creator = '' WHERE creator = ? AND creator <> '' AND id IN (SELECT item_id FROM gathering_item WHERE contribution_id = ?)", [contribution.name, contribution.id]),
			stmt(db, 'DELETE FROM search WHERE item_id IN (SELECT value FROM json_each(?))', [list]),
			...shown.map((item) =>
				stmt(db, "INSERT INTO request (id, collection_id, item_id, kind, body, about_me, created_at) VALUES (?, ?, ?, 'removal', ?, 1, ?)", [
					newId(),
					contribution.collection_id,
					item.id,
					'The person who sent this has taken it back. It is hidden already. Please delete it for good.',
					now
				])
			)
		];
		await recordMany(
			db,
			[
				...hiding.map((item) => ({ actor: viewer, action: 'item.withdrawn', targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail: { accession: item.accession } })),
				{ actor: viewer, action: 'gathering.taken_back', targetType: 'gathering', targetId: contribution.gathering_id, collectionId: contribution.collection_id, detail: { contribution: contribution.id, items: items.length } }
			],
			changes
		);
	}
	for (const item of items) if (item.published_at === null) await deleteItemForGood(env, viewer, item);
}

// ---------------------------------------------------------------------------
// The Desk

export interface NoteInput {
	kind: NoteKind;
	body: string;
	topic: string;
	said_by: string;
	access: NoteAudience;
	who: string;
	due_on: string;
	outcome: string;
	settled: boolean;
}

/**
 * Adds or changes a note. On a page that is up already, words for anyone but the
 * stewards wait for a second person. The page itself stays where it is.
 */
export async function saveNote(db: D1Database, viewer: Viewer, gathering: GatheringRow, input: NoteInput, id = ''): Promise<{ waiting: boolean } | { problem: string }> {
	const before = id ? await one<NoteRow & { widest: Widest | null }>(db, 'SELECT gathering_note.*, contribution.widest FROM gathering_note LEFT JOIN contribution ON contribution.id = gathering_note.contribution_id WHERE gathering_note.id = ? AND gathering_note.gathering_id = ?', [id, gathering.id]) : null;
	if (id && !before) return { problem: 'That note is gone. Reload the page.' };
	if (input.access === 'group' && !gathering.circle_id) return { problem: 'This gathering has no group yet. Choose one under “Who sees this”.' };
	if (before?.widest && WIDTH[input.access] > WIDTH[before.widest]) return { problem: 'That is wider than the person who sent it allowed.' };
	const now = Date.now();
	const settledAt = input.settled ? (before?.settled_at ?? now) : null;
	const same = before && before.status !== 'review' && before.body === input.body && before.outcome === input.outcome && before.said_by === input.said_by && before.topic === input.topic && WIDTH[input.access] <= WIDTH[before.access];
	const waiting = !same && input.access !== 'stewards' && gathering.status === 'published' && (await secondReviewOn(db, gathering.collection_id));
	const status = before?.status === 'waiting' ? 'waiting' : waiting ? 'review' : 'kept';
	const values = [input.kind, input.body, input.topic, input.said_by, input.access, status, viewer.memberId, input.who, input.due_on, settledAt, input.outcome, now];
	const noteId = id || newId();
	await run(
		db,
		before
			? `UPDATE gathering_note SET kind = ?, body = ?, topic = ?, said_by = ?, access = ?, status = ?, submitted_by = ?, who = ?, due_on = ?, settled_at = ?, outcome = ?, updated_at = ? WHERE id = ?`
			: `INSERT INTO gathering_note (kind, body, topic, said_by, access, status, submitted_by, who, due_on, settled_at, outcome, updated_at, id, gathering_id, created_by, created_at, sort)
			   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM gathering_note WHERE gathering_id = ?))`,
		before ? [...values, noteId] : [...values, noteId, gathering.id, viewer.memberId, now, gathering.id]
	);
	await changedBy(db, viewer, gathering);
	await record(db, { actor: viewer, action: before ? 'gathering.note_changed' : 'gathering.note_added', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { note: noteId, kind: input.kind, access: input.access, status } });
	return { waiting: status === 'review' };
}

/** Whoever adds to a page that waits for review cannot be the one who approves it. */
const changedBy = (db: D1Database, viewer: Viewer, gathering: Pick<GatheringRow, 'id'>) =>
	run(db, "UPDATE gathering SET submitted_by = ? WHERE id = ? AND status = 'review'", [viewer.memberId, gathering.id]);

/** `seen` is the moment of the last change as the page showed it, so words nobody read are never approved. */
export async function approveNote(db: D1Database, viewer: Viewer, gathering: GatheringRow, id: string, seen: number): Promise<string | null> {
	const row = await one<{ id: string }>(
		db,
		"UPDATE gathering_note SET status = 'kept' WHERE id = ? AND gathering_id = ? AND status = 'review' AND submitted_by IS NOT ? AND updated_at = ? RETURNING id",
		[id, gathering.id, viewer.memberId, seen]
	);
	if (!row) return 'This changed after you opened it, or you wrote it yourself. Read it again.';
	await record(db, { actor: viewer, action: 'gathering.note_approved', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { note: id } });
	return null;
}

/** Puts items that are in the archive already on the page, by number. */
export async function addItems(db: D1Database, viewer: Viewer, gathering: GatheringRow, numbers: string[]) {
	const wanted = [...new Set(numbers.map((number) => number.trim().toUpperCase()).filter(Boolean))].slice(0, 200);
	const found = await all<{ id: string; accession: string }>(db, "SELECT id, accession FROM item WHERE collection_id = ? AND status != 'withdrawn' AND upper(accession) IN (SELECT value FROM json_each(?))", [
		gathering.collection_id,
		JSON.stringify(wanted)
	]);
	if (found.length) {
		await recordMany(
			db,
			[{ actor: viewer, action: 'gathering.items_added', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { items: found.map((item) => item.accession) } }],
			[
				stmt(
					db,
					`INSERT INTO gathering_item (gathering_id, item_id, sort) SELECT ?1, value, key + (SELECT COALESCE(MAX(sort), 0) + 1 FROM gathering_item WHERE gathering_id = ?1) FROM json_each(?2) WHERE true ON CONFLICT DO NOTHING`,
					[gathering.id, JSON.stringify(found.map((item) => item.id))]
				)
			]
		);
		await changedBy(db, viewer, gathering);
	}
	return { added: found.length, missing: wanted.length - found.length };
}

/** Things people sent stay on the page they were sent to, because the limits they set hang on it. */
export async function removeItem(db: D1Database, viewer: Viewer, gathering: GatheringRow, itemId: string): Promise<string | null> {
	const row = await one<{ item_id: string }>(db, 'DELETE FROM gathering_item WHERE gathering_id = ? AND item_id = ? AND contribution_id IS NULL RETURNING item_id', [gathering.id, itemId]);
	if (!row) return 'Somebody sent this for the gathering, so it stays here with the limits they set. You can show it to stewards only, or delete the item.';
	await record(db, { actor: viewer, action: 'gathering.item_removed', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { item: itemId } });
	return null;
}

/** Deletes the page, its notes, and whatever people sent for it that nobody has published. */
export async function deleteGathering(env: Env, viewer: Viewer, gathering: GatheringRow): Promise<string | null> {
	const db = env.DB;
	if (gathering.status === 'published') return 'Take it down before deleting it.';
	const sent = await all<ItemRow>(db, 'SELECT item.* FROM item JOIN gathering_item ON gathering_item.item_id = item.id WHERE gathering_item.gathering_id = ? AND gathering_item.contribution_id IS NOT NULL', [gathering.id]);
	const up = sent.filter((item) => item.status === 'published' || item.status === 'review');
	if (up.length) return `People sent ${up.map((item) => item.accession).slice(0, 5).join(', ')} for this gathering. Take ${up.length === 1 ? 'it' : 'them'} down first.`;
	for (const item of sent) await deleteItemForGood(env, viewer, item);
	await run(db, 'DELETE FROM gathering WHERE id = ?', [gathering.id]);
	await record(db, { actor: viewer, action: 'gathering.deleted', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { title: gathering.title, items: sent.length } });
	return null;
}

/** What a steward does not want to keep is deleted, and the person who sent it still has their page. */
export async function declineContribution(env: Env, viewer: Viewer, gathering: GatheringRow, contribution: ContributionRow): Promise<string | null> {
	const db = env.DB;
	const items = await itemsSent(db, contribution.id);
	if (items.some((item) => item.published_at !== null)) return 'Something from this person has been published already. Look at each item instead.';
	await run(db, "DELETE FROM gathering_note WHERE contribution_id = ? AND status = 'waiting'", [contribution.id]);
	for (const item of items) await deleteItemForGood(env, viewer, item);
	await run(db, "UPDATE contribution SET read_at = ?, name = '' WHERE id = ?", [Date.now(), contribution.id]);
	await record(db, { actor: viewer, action: 'gathering.declined', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { contribution: contribution.id, items: items.length } });
	return null;
}

export async function removeNote(db: D1Database, viewer: Viewer, gathering: GatheringRow, id: string) {
	const row = await one<{ kind: string }>(db, 'DELETE FROM gathering_note WHERE id = ? AND gathering_id = ? RETURNING kind', [id, gathering.id]);
	if (row) await record(db, { actor: viewer, action: 'gathering.note_removed', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { note: id, kind: row.kind } });
}

/** Swaps an item with the one beside it. */
export async function moveItem(db: D1Database, viewer: Viewer, gathering: GatheringRow, itemId: string, step: -1 | 1) {
	const order = (await all<{ item_id: string }>(db, 'SELECT gathering_item.item_id FROM gathering_item JOIN item ON item.id = gathering_item.item_id WHERE gathering_item.gathering_id = ? ORDER BY gathering_item.sort, item.accession', [gathering.id])).map((row) => row.item_id);
	const at = order.indexOf(itemId);
	if (at === -1 || at + step < 0 || at + step >= order.length) return;
	[order[at], order[at + step]] = [order[at + step], order[at]];
	await run(db, 'UPDATE gathering_item SET sort = (SELECT key FROM json_each(?1) WHERE value = gathering_item.item_id) WHERE gathering_id = ?2', [JSON.stringify(order), gathering.id]);
	await changedBy(db, viewer, gathering);
}

/** The page of the Desk for one gathering, with everything on it whoever it is for. */
export async function gatheringDesk(db: D1Database, gathering: GatheringRow) {
	const [notes, items, contributions, links, circles, series, topics, events, collection, cover] = await Promise.all([
		all<NoteRow & { writer: string | null }>(
			db,
			`SELECT gathering_note.*, member.name AS writer FROM gathering_note LEFT JOIN member ON member.id = gathering_note.submitted_by
			 WHERE gathering_note.gathering_id = ? ORDER BY gathering_note.sort, gathering_note.created_at LIMIT 1000`,
			[gathering.id]
		),
		all<{ id: string; accession: string; title: string; kind: string; status: string; record_access: Access; thumb: string | null; contribution_id: string | null; mime: string | null }>(
			db,
			`SELECT item.id, item.accession, item.title, item.kind, item.status, item.record_access, item.thumb_file_id AS thumb, gathering_item.contribution_id,
				(SELECT blob.mime FROM file JOIN blob ON blob.sha256 = file.sha256 WHERE file.item_id = item.id AND file.role = 'original' ORDER BY file.sort LIMIT 1) AS mime
			 FROM gathering_item JOIN item ON item.id = gathering_item.item_id WHERE gathering_item.gathering_id = ? ORDER BY gathering_item.sort, item.accession LIMIT 1000`,
			[gathering.id]
		),
		all<ContributionRow>(db, 'SELECT * FROM contribution WHERE gathering_id = ? ORDER BY read_at IS NOT NULL, created_at LIMIT 1000', [gathering.id]),
		all<GatheringLink>(db, 'SELECT * FROM gathering_link WHERE gathering_id = ? ORDER BY created_at DESC LIMIT 20', [gathering.id]),
		all<{ id: string; name: string; members: number }>(db, 'SELECT circle.id, circle.name, (SELECT COUNT(*) FROM circle_member WHERE circle_member.circle_id = circle.id) AS members FROM circle WHERE circle.collection_id = ? ORDER BY circle.name', [gathering.collection_id]),
		all<{ series: string }>(db, "SELECT DISTINCT series FROM gathering WHERE collection_id = ? AND series != '' ORDER BY series LIMIT 200", [gathering.collection_id]),
		all<{ topic: string }>(db, "SELECT DISTINCT gathering_note.topic FROM gathering_note JOIN gathering ON gathering.id = gathering_note.gathering_id WHERE gathering.collection_id = ? AND gathering_note.topic != '' ORDER BY gathering_note.topic LIMIT 300", [gathering.collection_id]),
		all<{ seq: number; at: number; actor_name: string; action: string }>(db, "SELECT seq, at, actor_name, action FROM event WHERE target_type = 'gathering' AND target_id = ? ORDER BY seq DESC LIMIT 20", [gathering.id]),
		one<{ slug: string }>(db, 'SELECT slug FROM collection WHERE id = ?', [gathering.collection_id]),
		gathering.cover_item_id ? one<{ accession: string }>(db, 'SELECT accession FROM item WHERE id = ?', [gathering.cover_item_id]) : null
	]);
	const unread = new Set(contributions.filter((one) => one.read_at === null && one.taken_back_at === null).map((one) => one.id));
	const slim = ({ receipt_hash: _hash, ...rest }: ContributionRow & { receipt_hash?: string }) => rest;
	return {
		notes: notes.filter((note) => note.status !== 'waiting'),
		items: items.filter((item) => !item.contribution_id || !unread.has(item.contribution_id)),
		sent: contributions
			.filter((one) => unread.has(one.id))
			.map((one) => ({ ...slim(one), notes: notes.filter((note) => note.contribution_id === one.id), items: items.filter((item) => item.contribution_id === one.id) })),
		dealtWith: contributions.filter((one) => !unread.has(one.id)).map(slim),
		links: links.map(({ id, words, allow_files, uses, max_uses, ends_at, revoked_at }) => ({ id, words, allow_files, uses, max_uses, ends_at, open: !revoked_at && ends_at > Date.now() && uses < max_uses })),
		circles,
		series: series.map((row) => row.series),
		topics: topics.map((row) => row.topic),
		events,
		collectionSlug: collection?.slug ?? '',
		cover: cover?.accession ?? ''
	};
}
