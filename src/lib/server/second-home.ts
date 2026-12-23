import { makerIsSteward, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { closeBox, openBox } from './box.ts';
import { wholeCopy } from './copy.ts';
import { all, one, run, sha256Hex } from './db.ts';
import { blobKey } from './files.ts';
import { EnoughForNow, getObject, putObject, removeObject, StoreProblem, tryStore, type Store } from './s3.ts';
import { planFiles, planTexts, seal, type Sealed } from '../shared/copy/bag.ts';
import { readFonts } from '../shared/copy/look.ts';
import type { Copy } from '../shared/copy/tables.ts';
import { readEndpoint } from '../shared/storage.ts';

/**
 * A second home: the same folder a person gets from "Make a copy", kept up to
 * date every night in storage at another company, in an account the organization
 * holds itself. If Cloudflare, the installation or the person who set it up
 * disappears, the archive is there, readable, with nothing of ours needed.
 */
const DAY = 24 * 60 * 60 * 1000;
/** Files deleted for good in the archive leave the second home this much later. */
export const KEPT_DAYS = 30;
/** Every night a few files are read back from there, to know that they can be. */
const READ_BACK = 3;
const READ_BACK_LIMIT = 64 * 1024 * 1024;

export interface HomeRow {
	collection_id: string;
	company: string;
	endpoint: string;
	region: string;
	bucket: string;
	folder: string;
	key_id: string;
	secret_box: string;
	created_at: number;
	tried_at: number | null;
	whole_at: number | null;
	problem: string;
	files_total: number;
	files_done: number;
	catalog_mark: string;
}

/** What a page says when the person who set it up has gone. The account may have been their own. */
const STOPPED = 'The person who set this up is no longer a steward here, so nothing has been sent since they left. Open this page and say whether the account belongs to your organization.';

/** Everything a page may know about it. The secret is never among that. */
export const homeFor = (db: D1Database, collectionId: string) =>
	one<Omit<HomeRow, 'secret_box' | 'catalog_mark'> & { stopped: number }>(
		db,
		`SELECT collection_id, company, endpoint, region, bucket, folder, key_id, created_at, tried_at, whole_at, files_total, files_done,
			NOT ${makerIsSteward('second_home')} AS stopped, CASE WHEN ${makerIsSteward('second_home')} THEN problem ELSE '${STOPPED}' END AS problem
		 FROM second_home WHERE collection_id = ?`,
		[collectionId]
	);

export interface HomeInput {
	company: string;
	endpoint: string;
	region: string;
	bucket: string;
	folder: string;
	keyId: string;
	secret: string;
}

const purpose = (collectionId: string) => `second home of ${collectionId}`;

/** Tries it first. Nothing is kept unless a file could be written there and read back. */
export async function saveHome(env: Env, viewer: Viewer, collectionId: string, input: HomeInput): Promise<string | null> {
	const address = readEndpoint(input.endpoint, env.SELF_HOSTED === '1');
	if ('problem' in address) return address.problem;
	if (!/^[a-z0-9][a-z0-9.-]{1,62}$/i.test(input.bucket)) return 'That is not a bucket name. It has only letters, numbers, dots and dashes.';
	if (!input.keyId || !input.secret) return 'Fill in both parts of the key.';
	const folder = input.folder.replace(/[^a-z0-9/_ .-]/gi, '').replace(/^\/+|\/+$/g, '');
	if (await one(env.DB, 'SELECT 1 FROM second_home WHERE endpoint = ? AND bucket = ? AND folder = ? AND collection_id != ?', [address.endpoint, input.bucket, folder, collectionId])) {
		return 'Another collection here is already kept in that folder, and they would write over each other. Give this one a folder of its own.';
	}
	const store: Store = { endpoint: address.endpoint, region: input.region || 'us-east-1', bucket: input.bucket, keyId: input.keyId, secret: input.secret };
	try {
		await tryStore(store, folder ? `${folder}/` : '');
	} catch (problem) {
		if (problem instanceof StoreProblem) return problem.message;
		throw problem;
	}
	await env.DB.batch([
		env.DB.prepare('DELETE FROM second_home WHERE collection_id = ?').bind(collectionId),
		env.DB.prepare('DELETE FROM second_home_file WHERE collection_id = ?').bind(collectionId),
		env.DB.prepare(
			`INSERT INTO second_home (collection_id, company, endpoint, region, bucket, folder, key_id, secret_box, created_by, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
		).bind(collectionId, input.company, store.endpoint, store.region, store.bucket, folder, store.keyId, await closeBox(env, purpose(collectionId), store.secret), viewer.memberId, Date.now())
	]);
	await record(env.DB, { actor: viewer, action: 'second_home.set', collectionId, detail: { company: input.company, bucket: store.bucket } });
	return null;
}

/** A steward says that the account belongs to the organization. From now on it is theirs to answer for. */
export async function keepHome(db: D1Database, viewer: Viewer, collectionId: string) {
	await run(db, "UPDATE second_home SET created_by = ?, problem = '' WHERE collection_id = ?", [viewer.memberId, collectionId]);
	await record(db, { actor: viewer, action: 'second_home.kept', collectionId });
}

export async function forgetHome(db: D1Database, viewer: Viewer, collectionId: string) {
	await db.batch([
		db.prepare('DELETE FROM second_home WHERE collection_id = ?').bind(collectionId),
		db.prepare('DELETE FROM second_home_file WHERE collection_id = ?').bind(collectionId)
	]);
	await record(db, { actor: viewer, action: 'second_home.ended', collectionId });
}

export interface Budget {
	files: number;
	bytes: number;
	until: number;
}

export interface Sent {
	total: number;
	done: number;
	whole: boolean;
	problem: string;
}

/** Sends what is missing, as far as the budget goes, and carries on from there next time. */
export async function sendHome(env: Env, collectionId: string, budget: Budget): Promise<Sent | null> {
	const { DB: db } = env;
	const home = await one<HomeRow & { trusted: number }>(db, `SELECT second_home.*, ${makerIsSteward('second_home')} AS trusted FROM second_home WHERE collection_id = ?`, [collectionId]);
	if (!home) return null;
	await run(db, 'UPDATE second_home SET tried_at = ? WHERE collection_id = ?', [Date.now(), collectionId]);
	const top = home.folder ? `${home.folder}/` : '';
	let total = home.files_total;
	let done = home.files_done;
	const finish = async (whole: boolean, problem: string): Promise<Sent> => {
		await run(db, 'UPDATE second_home SET files_total = ?, files_done = ?, problem = ?, whole_at = CASE WHEN ? = 1 THEN ? ELSE whole_at END WHERE collection_id = ?', [
			total,
			done,
			problem,
			whole ? 1 : 0,
			Date.now(),
			collectionId
		]);
		if (problem && problem !== home.problem) await record(db, { action: 'second_home.failed', collectionId, detail: { problem } });
		return { total, done, whole, problem };
	};
	if (!home.trusted) return finish(false, STOPPED);
	try {
		const secret = await openBox(env, purpose(collectionId), home.secret_box);
		if (secret === null) throw new StoreProblem('The setup key of this installation has changed, so the storage key cannot be opened. Fill in the storage key again.');
		const store: Store = { endpoint: home.endpoint, region: home.region, bucket: home.bucket, keyId: home.key_id, secret };
		const address = env.PUBLIC_ORIGIN || (await one<{ value: string }>(db, "SELECT value FROM setting WHERE key = 'address'"))?.value || '';
		const copy = await wholeCopy(db, collectionId, address);
		const files = planFiles(copy);
		const there = new Map((await all<{ path: string; sha256: string }>(db, 'SELECT path, sha256 FROM second_home_file WHERE collection_id = ?', [collectionId])).map((row) => [row.path, row.sha256]));
		const missing = files.filter((file) => there.get(file.path) !== file.sha256);
		total = files.length;
		done = files.length - missing.length;

		let sent = 0;
		let bytes = 0;
		/** One file always goes, however large, or a long film would wait for ever. */
		const room = (size: number) => sent === 0 || (sent < budget.files && bytes + size <= budget.bytes && Date.now() < budget.until);
		const put = async (path: string, body: ReadableStream | string, about: { sha256: string; size: number; mime: string }) => {
			await putObject(store, top + path, body, about);
			await run(
				db,
				`INSERT INTO second_home_file (collection_id, path, sha256, size, stored_at) VALUES (?, ?, ?, ?, ?)
				 ON CONFLICT(collection_id, path) DO UPDATE SET sha256 = excluded.sha256, size = excluded.size, stored_at = excluded.stored_at, gone_at = NULL, read_at = NULL`,
				[collectionId, path, about.sha256, about.size, Date.now()]
			);
			sent++;
			bytes += about.size;
		};
		for (const file of missing) {
			const size = Number(file.size);
			if (!room(size)) return finish(false, '');
			const sha256 = String(file.sha256);
			const object = await env.FILES.get(blobKey(sha256));
			if (!object) throw new StoreProblem(`“${file.name}” is missing from the archive’s own storage. Look at the damaged files on this page.`);
			await put(file.path, object.body, { sha256, size, mime: String(file.mime) });
			done++;
		}

		// Then the catalog, the reading page and the lists of fingerprints, when they say something new.
		const wanted = new Set(files.map((file) => file.path));
		const { exported_at: _at, events: _events, ...facts } = copy;
		const mark = await sha256Hex(JSON.stringify(facts));
		if (mark !== home.catalog_mark) {
			const entries: Sealed[] = files.map((file) => ({ path: file.path, sha256: String(file.sha256), size: Number(file.size) }));
			const write = async (path: string, text: string) => {
				const about = { sha256: await sha256Hex(text), size: new TextEncoder().encode(text).length, mime: mimeOf(path) };
				wanted.add(path);
				if (there.get(path) !== about.sha256) {
					if (!room(about.size)) throw new EnoughForNow();
					await put(path, text, about);
				}
				return { path, sha256: about.sha256, size: about.size };
			};
			const texts = planTexts(copy, files, await readFonts(copy, (path) => env.ASSETS.fetch(new URL(path, 'https://this.archive'))));
			for (const one of texts) entries.push(await write(one.path, one.text));
			// The catalog as it stood in each month stays, in case a mistake is only noticed later.
			await write(monthly(copy), texts.find((one) => one.path.endsWith('/storywell-export.json'))!.text);
			for (const one of await seal(copy, entries, sha256Hex)) await write(one.path, one.text);
			await run(db, 'UPDATE second_home SET catalog_mark = ? WHERE collection_id = ?', [mark, collectionId]);
			await noteGone(db, collectionId, wanted);
		}
		await clearGone(db, store, top, collectionId, wanted);
		await readBack(db, store, top, collectionId);
		return finish(true, '');
	} catch (problem) {
		if (problem instanceof EnoughForNow) return finish(false, '');
		if (problem instanceof StoreProblem) return finish(false, problem.message);
		console.error(problem);
		return finish(false, 'Something went wrong on our side. It will be tried again tonight.');
	}
}

const MONTHLY = 'catalog by month/';
const monthly = (copy: Copy) => `${MONTHLY}${copy.exported_at.slice(0, 7)}.json`;

const mimeOf = (path: string) => {
	const types: Record<string, string> = { html: 'text/html; charset=utf-8', csv: 'text/csv; charset=utf-8', json: 'application/json', js: 'text/javascript; charset=utf-8', xml: 'application/xml' };
	return types[path.split('.').pop() ?? ''] ?? 'text/plain; charset=utf-8';
};

/** Notes when the archive stopped having a file, or has it again. */
async function noteGone(db: D1Database, collectionId: string, wanted: Set<string>) {
	const held = await all<{ path: string; gone_at: number | null }>(db, 'SELECT path, gone_at FROM second_home_file WHERE collection_id = ?', [collectionId]);
	const changed = held.filter((one) => !one.path.startsWith(MONTHLY) && wanted.has(one.path) === (one.gone_at !== null));
	for (let at = 0; at < changed.length; at += 500) {
		await run(db, 'UPDATE second_home_file SET gone_at = CASE WHEN gone_at IS NULL THEN ? END WHERE collection_id = ? AND path IN (SELECT value FROM json_each(?))', [
			Date.now(),
			collectionId,
			JSON.stringify(changed.slice(at, at + 500).map((one) => one.path))
		]);
	}
}

/** Removes the ones that have been gone long enough. Asked every night, also when nothing else has changed. */
async function clearGone(db: D1Database, store: Store, top: string, collectionId: string, wanted: Set<string>) {
	const due = await all<{ path: string }>(db, 'SELECT path FROM second_home_file WHERE collection_id = ? AND gone_at < ? LIMIT 200', [collectionId, Date.now() - KEPT_DAYS * DAY]);
	for (const { path } of due.filter((one) => !wanted.has(one.path))) {
		await removeObject(store, top + path);
		await run(db, 'DELETE FROM second_home_file WHERE collection_id = ? AND path = ?', [collectionId, path]);
	}
}

/** Reads a few files back. One that comes back wrong is forgotten, so it is sent again. */
async function readBack(db: D1Database, store: Store, top: string, collectionId: string) {
	const some = await all<{ path: string; sha256: string }>(
		db,
		'SELECT path, sha256 FROM second_home_file WHERE collection_id = ? AND gone_at IS NULL AND size <= ? ORDER BY read_at IS NOT NULL, read_at LIMIT ?',
		[collectionId, READ_BACK_LIMIT, READ_BACK]
	);
	for (const file of some) {
		const body = await getObject(store, top + file.path);
		const sound = body !== null && (await sha256Hex(await new Response(body).arrayBuffer())) === file.sha256;
		if (sound) await run(db, 'UPDATE second_home_file SET read_at = ? WHERE collection_id = ? AND path = ?', [Date.now(), collectionId, file.path]);
		else {
			await run(db, 'DELETE FROM second_home_file WHERE collection_id = ? AND path = ?', [collectionId, file.path]);
			// The catalog is only written when it has changed, unless one of its files is wrong.
			if (!file.path.startsWith('data/files/')) await run(db, "UPDATE second_home SET catalog_mark = '' WHERE collection_id = ?", [collectionId]);
			await record(db, { action: 'second_home.file_damaged', collectionId, detail: { path: file.path } });
		}
	}
}

/** Every collection that has one, the longest-waiting first. During the day only the ones still being filled. */
export async function sendAllHomes(env: Env, budget: Budget, unfinished: boolean) {
	const homes = await all<{ collection_id: string }>(
		env.DB,
		`SELECT collection_id FROM second_home WHERE ? = 0 OR (problem = '' AND (whole_at IS NULL OR files_done < files_total)) ORDER BY tried_at IS NOT NULL, tried_at`,
		[unfinished ? 1 : 0]
	);
	for (const { collection_id } of homes) {
		if (Date.now() > budget.until) return;
		await sendHome(env, collection_id, budget);
	}
}
