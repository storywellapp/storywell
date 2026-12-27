import { error, type RequestEvent } from '@sveltejs/kit';
import { canContribute, isSteward, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, run, stmt } from './db.ts';
import { blobKey, checkLocation, hasProof, isSha256 } from './files.ts';
import { requireMember } from './guards.ts';
import { dropUnused, reindexItem, sendBackForReview, type IncomingFile, type ItemRow } from './items.ts';
import { findLocation, LOCATION, type Location } from '../shared/photo.ts';

/**
 * Work on scans, photographs and other files once they are in the archive: their
 * web-size copies, the place a phone wrote into them, their order, and their words.
 */

export interface ScanRow {
	id: string;
	item_id: string;
	sha256: string;
	name: string;
	mime: string;
	size: number;
	pages: number | null;
	sort: number;
	text_state: string;
	text_source: string;
	text_checked_at: number | null;
	width: number | null;
	height: number | null;
	location: Location | null;
	original_open: number;
	web_width: number | null;
	web_height: number | null;
	web_size: number | null;
	/** Visitors get a copy that a steward made: a recording without its private parts, or a picture with faces covered. */
	public_copy: number;
	copy_size: number | null;
	copy_mime: string | null;
	/** The owner allows visitors a small copy of a picture and no more. */
	small_only: number;
}

const SCAN_COLUMNS = `file.id, file.item_id, file.sha256, file.name, blob.mime, blob.size, file.pages, file.sort, file.text_state,
	file.text_source, file.text_checked_at, file.width, file.height, file.location, file.original_open,
	rendition.width AS web_width, rendition.height AS web_height, web_blob.size AS web_size,
	EXISTS (SELECT 1 FROM access_copy WHERE access_copy.file_id = file.id) AS public_copy, item.small_only,
	(SELECT shown.size FROM access_copy JOIN blob shown ON shown.sha256 = access_copy.sha256 WHERE access_copy.file_id = file.id) AS copy_size,
	(SELECT shown.mime FROM access_copy JOIN blob shown ON shown.sha256 = access_copy.sha256 WHERE access_copy.file_id = file.id) AS copy_mime`;
const SCAN_TABLES = `file JOIN blob ON blob.sha256 = file.sha256 JOIN item ON item.id = file.item_id
	LEFT JOIN rendition ON rendition.file_id = file.id LEFT JOIN blob web_blob ON web_blob.sha256 = rendition.sha256`;

export const isPicture = (mime: string) => mime.startsWith('image/') && mime !== 'image/svg+xml';

/** The files of one item, in order. Callers check access before asking. */
export function loadScans(db: D1Database, itemId: string): Promise<ScanRow[]> {
	return all<ScanRow>(
		db,
		`SELECT ${SCAN_COLUMNS} FROM ${SCAN_TABLES} WHERE file.item_id = ? AND file.role = 'original' ORDER BY file.sort, file.created_at`,
		[itemId]
	);
}

/** Fills in the answer for files nobody has looked inside yet. */
export async function checkLocations<Row extends Pick<ScanRow, 'sha256' | 'size' | 'location'>>(env: Env, files: Row[]) {
	for (const file of files) file.location ??= await checkLocation(env.DB, env.FILES, file.sha256, file.size);
	return files;
}

/** The place it was made stays with the stewards, and so does a picture whose owner allows only a small copy. Visitors get the web copy, or nothing. */
export const originalIsHeld = (file: Pick<ScanRow, 'location' | 'original_open' | 'public_copy' | 'small_only' | 'mime'>) =>
	!file.public_copy && ((file.small_only === 1 && isPicture(file.mime)) || (!file.original_open && file.location !== null && file.location !== LOCATION.none));

/** Published files that visitors would open, if they did not carry a place or might not. Nothing stands in for them. */
const KEPT_BACK = `file.role = 'original' AND ((file.location IN (1, 2, 3) AND file.original_open = 0) OR (item.small_only = 1 AND blob.mime LIKE 'image/%')) AND rendition.file_id IS NULL
	AND NOT EXISTS (SELECT 1 FROM access_copy WHERE access_copy.file_id = file.id) AND item.status = 'published' AND item.file_access IN ('public', 'circle')`;

export function listKeptBack(db: D1Database, collectionId: string): Promise<ListedScan[]> {
	return all<ListedScan>(
		db,
		`SELECT ${SCAN_COLUMNS}, item.accession, item.title, item.status, 0 AS read FROM ${SCAN_TABLES}
		 WHERE item.collection_id = ? AND ${KEPT_BACK} ORDER BY item.accession, file.sort LIMIT 500`,
		[collectionId]
	);
}

export async function countKeptBack(db: D1Database, collectionId: string): Promise<number> {
	return (await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${SCAN_TABLES} WHERE item.collection_id = ? AND ${KEPT_BACK}`, [collectionId]))?.n ?? 0;
}

/**
 * A picture needs a web copy if it is large, if browsers cannot show it, or if
 * the original is held back.
 */
const NEEDS_WEB_COPY = `file.role = 'original' AND blob.mime LIKE 'image/%' AND blob.mime != 'image/svg+xml' AND rendition.file_id IS NULL
	AND (file.width IS NULL OR MAX(file.width, file.height) > 2000 OR (file.location IN (1, 2, 3) AND file.original_open = 0) OR item.small_only = 1
		OR blob.mime NOT IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'))`;

export interface ListedScan extends ScanRow {
	accession: string;
	title: string;
	status: string;
	/** Pages that already have words. */
	read: number;
}

export function listWithoutWebCopy(db: D1Database, collectionId: string): Promise<ListedScan[]> {
	return all<ListedScan>(
		db,
		`SELECT ${SCAN_COLUMNS}, item.accession, item.title, item.status, 0 AS read FROM ${SCAN_TABLES}
		 WHERE item.collection_id = ? AND item.status != 'withdrawn' AND ${NEEDS_WEB_COPY}
		 ORDER BY item.accession, file.sort LIMIT 500`,
		[collectionId]
	);
}

export async function countWithoutWebCopy(db: D1Database, collectionId: string): Promise<number> {
	const row = await one<{ n: number }>(
		db,
		`SELECT COUNT(*) AS n FROM ${SCAN_TABLES} WHERE item.collection_id = ? AND item.status != 'withdrawn' AND ${NEEDS_WEB_COPY}`,
		[collectionId]
	);
	return row?.n ?? 0;
}

/** A depositor who said no to text search is not asked twice. */
const SEARCH_ALLOWED = `(item.deposit_id IS NULL OR (SELECT json_extract(deposit.terms, '$.allow_search') FROM deposit WHERE deposit.id = item.deposit_id) = 1)`;

/** Pictures of people, places and things. Their words, if any, can still be typed from the item itself. */
const SELDOM_WORDS = `('photograph', 'print', 'contact-sheet', 'artwork', 'object', 'textile')`;

/** Scans with pages whose words nobody has typed and no software has read. */
export function listUnread(db: D1Database, collectionId: string): Promise<(ListedScan & { kind: string })[]> {
	return all<ListedScan & { kind: string }>(
		db,
		`SELECT ${SCAN_COLUMNS}, item.accession, item.title, item.status, item.kind,
			(SELECT COUNT(DISTINCT page) FROM passage WHERE passage.file_id = file.id) AS read
		 FROM ${SCAN_TABLES}
		 WHERE item.collection_id = ? AND item.status != 'withdrawn' AND file.role = 'original' AND ${SEARCH_ALLOWED}
			AND ((blob.mime = 'application/pdf' AND file.text_state = 'needs_ocr')
				OR (blob.mime LIKE 'image/%' AND blob.mime != 'image/svg+xml' AND item.kind NOT IN ${SELDOM_WORDS} AND file.text_source = ''
					AND NOT EXISTS (SELECT 1 FROM passage WHERE passage.file_id = file.id)))
		 ORDER BY item.accession, file.sort LIMIT 500`,
		[collectionId]
	);
}

/** Pages read by software that nobody has compared with the original yet. */
export function listUnchecked(db: D1Database, collectionId: string) {
	return all<{ id: string; accession: string; title: string; status: string; pages: number }>(
		db,
		`SELECT item.id, item.accession, item.title, item.status, COUNT(passage.id) AS pages
		 FROM passage JOIN file ON file.id = passage.file_id JOIN item ON item.id = file.item_id
		 WHERE item.collection_id = ? AND item.status != 'withdrawn' AND passage.source = 'machine' AND file.text_checked_at IS NULL
		 GROUP BY item.id ORDER BY item.accession LIMIT 500`,
		[collectionId]
	);
}

/** Stewards look after every file. Contributors look after their own drafts. */
export async function requireFile(event: RequestEvent, fileId: string) {
	const viewer = requireMember(event);
	const db = event.locals.db;
	const row = await one<{ item_id: string }>(db, "SELECT item_id FROM file WHERE id = ? AND role = 'original'", [fileId]);
	const item = row && (await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [row.item_id]));
	if (!item) error(404, 'We could not find that.');
	const steward = isSteward(viewer, item.collection_id);
	const own = item.status === 'draft' && item.created_by === viewer.memberId && canContribute(viewer, item.collection_id);
	if (!steward && !own) error(404, 'We could not find that.');
	const file = (await loadScans(db, item.id)).find((scan) => scan.id === fileId)!;
	return { viewer, item, steward, file };
}

/** Looks inside something that has been sent, before anything is made of it. */
export async function locationOf(env: Env, sha256: string): Promise<Location> {
	const object = await env.FILES.head(blobKey(sha256));
	if (!object) return LOCATION.unsure;
	return findLocation(async (offset, length) => {
		const part = await env.FILES.get(blobKey(sha256), { range: { offset, length: Math.min(length, object.size - offset) } });
		return part ? new Uint8Array(await part.arrayBuffer()) : new Uint8Array(0);
	}, object.size);
}

/** A web copy is made to carry nothing but the picture. One that does is refused. */
export async function requireCleanWebCopy(env: Env, sha256: string) {
	const object = await env.FILES.head(blobKey(sha256));
	if (!object) error(400, 'That picture has not arrived yet.');
	if (!object.httpMetadata?.contentType || !/^image\/(webp|jpeg)$/.test(object.httpMetadata.contentType)) {
		error(400, 'A web copy must be a JPEG or WebP picture.');
	}
	if ((await locationOf(env, sha256)) !== LOCATION.none) error(422, 'That copy still carries the place where it was taken.');
}

export interface IncomingWebCopy extends Pick<IncomingFile, 'width' | 'height' | 'web' | 'thumbSha256'> {
	/** The steward picked this copy by hand, so it was not drawn from the original here. */
	chosen?: boolean;
}

/** Records the size of a picture and, if it needed one, its web copy. */
export async function saveWebCopy(env: Env, viewer: Viewer, item: ItemRow, file: ScanRow, input: IncomingWebCopy) {
	const db = env.DB;
	for (const sha of [input.web?.sha256, input.thumbSha256]) {
		if (sha && (!isSha256(sha) || !(await hasProof(db, sha, `member:${viewer.memberId}`)))) error(400, 'That picture has not arrived yet.');
	}
	const size = (value: unknown) => (Number.isInteger(value) && (value as number) > 0 ? (value as number) : null);
	if (input.web) {
		if (!size(input.web.width) || !size(input.web.height)) error(400, 'That picture has no size.');
		await requireCleanWebCopy(env, input.web.sha256);
	}
	const statements = [];
	if (!input.chosen && size(input.width) && size(input.height)) {
		statements.push(stmt(db, 'UPDATE file SET width = ?, height = ? WHERE id = ?', [input.width!, input.height!, file.id]));
	}
	const resized = statements.length;
	if (input.web) {
		statements.push(
			stmt(
				db,
				`INSERT INTO rendition (file_id, sha256, width, height, created_at) VALUES (?, ?, ?, ?, ?)
				 ON CONFLICT (file_id) DO UPDATE SET sha256 = excluded.sha256, width = excluded.width, height = excluded.height, created_at = excluded.created_at`,
				[file.id, input.web.sha256, input.web.width, input.web.height, Date.now()]
			)
		);
	}
	if (input.thumbSha256 && !item.thumb_file_id) {
		const thumbId = newId();
		statements.push(
			stmt(db, "INSERT INTO file (id, item_id, sha256, name, role, sort, created_at) VALUES (?, ?, ?, 'thumbnail.webp', 'thumb', 999, ?)", [
				thumbId,
				item.id,
				input.thumbSha256,
				Date.now()
			]),
			stmt(db, 'UPDATE item SET thumb_file_id = ? WHERE id = ?', [thumbId, item.id])
		);
	}
	// Nothing here can tell whether a copy shows the same picture as the original. A second person can.
	const movedToReview = statements.length > resized && (await sendBackForReview(db, item, viewer));
	if (statements.length) await db.batch(statements);
	if (input.web) {
		await record(db, {
			actor: viewer,
			action: input.chosen ? 'item.web_copy_added' : 'item.web_copy_made',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { accession: item.accession, original: file.sha256, sha256: input.web.sha256 }
		});
	}
	return { movedToReview };
}

/**
 * A copy with solid boxes over faces, for a picture whose original stays with the
 * stewards. The copy visitors had before showed the faces, so it goes, and so does
 * the small one.
 */
export async function saveCovered(env: Env, viewer: Viewer, item: ItemRow, file: ScanRow, input: { sha256?: unknown; thumbSha256?: unknown }) {
	const db = env.DB;
	const [sha, small] = [String(input.sha256 ?? ''), String(input.thumbSha256 ?? '')];
	for (const one of [sha, small]) if (!isSha256(one) || !(await hasProof(db, one, `member:${viewer.memberId}`))) error(400, 'That picture has not arrived yet.');
	if (sha === file.sha256) error(400, 'That is the original picture.');
	await requireCleanWebCopy(env, sha);
	const movedToReview = await sendBackForReview(db, item, viewer);
	const now = Date.now();
	const thumbId = newId();
	await db.batch([
		stmt(
			db,
			`INSERT INTO access_copy (file_id, sha256, name, created_by, created_at) VALUES (?, ?, 'covered.jpg', ?, ?)
			 ON CONFLICT(file_id) DO UPDATE SET sha256 = excluded.sha256, name = excluded.name, created_by = excluded.created_by, created_at = excluded.created_at`,
			[file.id, sha, viewer.memberId, now]
		),
		stmt(db, 'DELETE FROM rendition WHERE file_id = ?', [file.id]),
		stmt(db, 'UPDATE item SET thumb_file_id = NULL WHERE id = ?', [item.id]),
		stmt(db, "DELETE FROM file WHERE item_id = ? AND role = 'thumb'", [item.id]),
		stmt(db, "INSERT INTO file (id, item_id, sha256, name, role, sort, created_at) VALUES (?, ?, ?, 'thumbnail.webp', 'thumb', 999, ?)", [thumbId, item.id, small, now]),
		stmt(db, 'UPDATE item SET thumb_file_id = ?, updated_at = ? WHERE id = ?', [thumbId, now, item.id])
	]);
	await record(db, { actor: viewer, action: 'item.covered', targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail: { accession: item.accession, original: file.sha256, sha256: sha } });
	return { movedToReview };
}

export async function removeCovered(env: Env, viewer: Viewer, item: ItemRow, file: ScanRow) {
	const movedToReview = await sendBackForReview(env.DB, item, viewer);
	await run(env.DB, 'DELETE FROM access_copy WHERE file_id = ?', [file.id]);
	await record(env.DB, { actor: viewer, action: 'item.uncovered', targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail: { accession: item.accession, original: file.sha256 } });
	return { movedToReview };
}

/**
 * The covered copy becomes the only one. An archive cannot be made to hand over
 * what it does not have. It cannot be undone, so in a collection with two
 * stewards the one who drew the covers is not the one who does this.
 */
export async function keepOnlyCovered(env: Env, viewer: Viewer, item: ItemRow, file: ScanRow): Promise<string | null> {
	const db = env.DB;
	const [copy, collection] = await Promise.all([
		one<{ sha256: string; created_by: string | null }>(db, 'SELECT sha256, created_by FROM access_copy WHERE file_id = ?', [file.id]),
		one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id])
	]);
	if (!copy) return 'Cover the faces first.';
	if (collection?.second_review === 1 && copy.created_by === viewer.memberId) return 'You drew the covers, so a second steward needs to do this.';
	const name = `${file.name.replace(/\.[^.]+$/, '') || 'picture'}.jpg`;
	await db.batch([
		// Its measurements and the place inside it belonged to the picture that goes.
		stmt(db, 'UPDATE file SET sha256 = ?, name = ?, width = NULL, height = NULL, location = 0, original_open = 0 WHERE id = ? AND sha256 = ?', [copy.sha256, name, file.id, file.sha256]),
		stmt(db, 'DELETE FROM access_copy WHERE file_id = ?', [file.id]),
		stmt(db, 'DELETE FROM rendition WHERE file_id = ?', [file.id]),
		stmt(db, 'UPDATE item SET updated_at = ? WHERE id = ?', [Date.now(), item.id])
	]);
	await dropUnused(env, [file.sha256]);
	await record(db, { actor: viewer, action: 'item.original_deleted', targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail: { accession: item.accession, original: file.sha256, sha256: copy.sha256 } });
	return null;
}

/** The still picture of a scanned object, and which side of it is the front. Both change what visitors see, so both follow the item's review. */
export async function saveStill(env: Env, viewer: Viewer, item: ItemRow, file: ScanRow, input: { facing?: unknown; sha256?: unknown }) {
	const db = env.DB;
	const facing = Number(input.facing);
	const sha = String(input.sha256 ?? '');
	if (!Number.isFinite(facing) || !isSha256(sha) || !(await hasProof(db, sha, `member:${viewer.memberId}`))) error(400, 'That picture has not arrived yet.');
	if (!(await one(db, "SELECT 1 FROM file_view WHERE file_id = ? AND kind = 'model'", [file.id]))) error(400, 'That file is not a 3D scan.');
	await requireCleanWebCopy(env, sha);
	const movedToReview = await sendBackForReview(db, item, viewer);
	const id = newId();
	await db.batch([
		stmt(db, 'UPDATE file_view SET facing = ? WHERE file_id = ?', [((facing % 360) + 360) % 360, file.id]),
		stmt(db, "INSERT INTO file (id, item_id, sha256, name, role, sort, created_at) VALUES (?, ?, ?, 'thumbnail.webp', 'thumb', 999, ?)", [id, item.id, sha, Date.now()]),
		stmt(db, 'UPDATE item SET thumb_file_id = ? WHERE id = ?', [id, item.id])
	]);
	await record(db, { actor: viewer, action: 'item.still_chosen', targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail: { accession: item.accession, original: file.sha256, sha256: sha } });
	return { movedToReview };
}

/** Lets visitors have an original that carries a location, or takes that back. */
export async function setOriginalOpen(db: D1Database, viewer: Viewer, item: ItemRow, file: ScanRow, open: boolean) {
	const movedToReview = open && (await sendBackForReview(db, item, viewer));
	await run(db, 'UPDATE file SET original_open = ? WHERE id = ?', [open ? 1 : 0, file.id]);
	await record(db, {
		actor: viewer,
		action: open ? 'item.original_opened' : 'item.original_held',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, file: file.name }
	});
	return movedToReview;
}

/** Moves one scan a place earlier or later among the pages of its item. */
export async function moveScan(db: D1Database, viewer: Viewer, item: ItemRow, fileId: string, step: -1 | 1) {
	const files = await loadScans(db, item.id);
	const from = files.findIndex((file) => file.id === fileId);
	const to = from + step;
	if (from === -1 || to < 0 || to >= files.length) return false;
	[files[from], files[to]] = [files[to], files[from]];
	const movedToReview = await sendBackForReview(db, item, viewer);
	await db.batch(files.map((file, index) => stmt(db, 'UPDATE file SET sort = ? WHERE id = ?', [index, file.id])));
	await reindexItem(db, item.id);
	await record(db, {
		actor: viewer,
		action: 'item.pages_reordered',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession, file: files[to].name, page: to + 1 }
	});
	return movedToReview;
}

export interface Words {
	/** Typed by a person, or read by software. */
	source: 'typed' | 'machine';
	pages: { page: number; body: string }[];
	/** Every page of this file has now been read. */
	finished?: boolean;
}

export type WordsResult = { ok: true; saved: number; movedToReview: boolean } | { ok: false; reason: string };

/**
 * Keeps the words of one or more pages. Software never replaces what a person
 * typed, and a page a person has corrected counts as theirs.
 */
export async function saveWords(db: D1Database, viewer: Viewer, item: ItemRow, fileId: string, input: Words): Promise<WordsResult> {
	if (item.deposit_id) {
		const deposit = await one<{ terms: string }>(db, 'SELECT terms FROM deposit WHERE id = ?', [item.deposit_id]);
		if (!(JSON.parse(deposit?.terms ?? '{}') as Record<string, boolean>).allow_search) {
			return { ok: false, reason: 'The person who gave this did not agree to make its text searchable.' };
		}
	}
	const machine = input.source === 'machine';
	const kept = machine
		? new Set(
				(await all<{ page: number }>(db, "SELECT page FROM passage WHERE file_id = ? AND source != 'machine'", [fileId])).map((row) => row.page)
			)
		: new Set<number>();
	const pages = input.pages
		.slice(0, 500)
		.map(({ page, body }) => ({ page: Math.min(100000, Math.max(1, Math.floor(Number(page)) || 1)), body: String(body ?? '').trim().slice(0, 50000) }))
		.filter(({ page }) => !kept.has(page));

	// A steward's own correction does not undo a check. Anyone else's asks for a new one.
	const asksForNewCheck = pages.length > 0 && (machine || !isSteward(viewer, item.collection_id));

	const statements = pages.flatMap(({ page, body }) => [
		stmt(db, 'DELETE FROM passage WHERE file_id = ? AND page = ?', [fileId, page]),
		...(body
			? [stmt(db, 'INSERT INTO passage (id, item_id, file_id, page, body, source) VALUES (?, ?, ?, ?, ?, ?)', [newId(), item.id, fileId, page, body, input.source])]
			: [])
	]);
	statements.push(
		stmt(
			db,
			`UPDATE file SET
				text_source = CASE WHEN EXISTS (SELECT 1 FROM passage WHERE passage.file_id = file.id AND passage.source = 'machine') THEN 'machine'
					WHEN EXISTS (SELECT 1 FROM passage WHERE passage.file_id = file.id AND passage.source = 'typed') THEN 'typed' ELSE ? END,
				text_state = CASE
					WHEN ? = 1 AND text_state != 'transcribed' THEN 'extracted'
					WHEN text_state = 'needs_ocr' AND (SELECT COUNT(DISTINCT page) FROM passage WHERE passage.file_id = file.id) < COALESCE(pages, 1) THEN 'needs_ocr'
					WHEN ? = 'typed' THEN 'transcribed'
					WHEN text_state = 'needs_ocr' THEN 'extracted'
					ELSE text_state END,
				text_checked_at = CASE WHEN ? = 1 THEN NULL ELSE text_checked_at END,
				text_checked_by = CASE WHEN ? = 1 THEN NULL ELSE text_checked_by END
			 WHERE id = ?`,
			[
				input.source,
				machine && input.finished ? 1 : 0,
				input.source,
				asksForNewCheck ? 1 : 0,
				asksForNewCheck ? 1 : 0,
				fileId
			]
		)
	);
	const movedToReview = pages.some((page) => page.body) || (pages.length && !machine) ? await sendBackForReview(db, item, viewer) : false;
	for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
	if (pages.length) await reindexItem(db, item.id);

	const action = machine ? 'item.words_read' : 'item.transcribed';
	const detail = { accession: item.accession, page: pages[0]?.page ?? 1, ...(pages.length > 1 ? { pages: pages.length } : {}) };
	// Saving as you type would fill the history with the same line.
	const last = await one<{ actor_id: string | null; action: string; detail: string; at: number }>(
		db,
		"SELECT actor_id, action, detail, at FROM event WHERE target_type = 'item' AND target_id = ? ORDER BY seq DESC LIMIT 1",
		[item.id]
	);
	const repeated =
		last !== null && last.action === action && last.actor_id === viewer.memberId && last.detail === JSON.stringify(detail) && Date.now() - last.at < 600000;
	if (pages.length && !repeated) {
		await record(db, { actor: viewer, action, targetType: 'item', targetId: item.id, collectionId: item.collection_id, detail });
	}
	return { ok: true, saved: pages.length, movedToReview };
}

/** A steward has compared the words with the original. */
export async function markWordsChecked(db: D1Database, viewer: Viewer, item: ItemRow, fileId: string) {
	await run(db, 'UPDATE file SET text_checked_at = ?, text_checked_by = ? WHERE id = ? AND item_id = ?', [Date.now(), viewer.memberId, fileId, item.id]);
	await record(db, {
		actor: viewer,
		action: 'item.words_checked',
		targetType: 'item',
		targetId: item.id,
		collectionId: item.collection_id,
		detail: { accession: item.accession }
	});
}
