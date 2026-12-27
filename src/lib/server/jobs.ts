import { dateSort } from '../shared/dates.ts';
import { sendAlerts } from './alerts.ts';
import { all, run } from './db.ts';
import { record } from './audit.ts';
import { clearLostMaps } from './basemap.ts';
import { blobKey, lookInside } from './files.ts';
import { readSome, readUnsealed } from './meaning.ts';
import { settleKeys } from './safe-key.ts';
import { sendAllHomes } from './second-home.ts';

const MB = 1024 * 1024;
const MINUTE = 60 * 1000;

interface BlobRow {
	sha256: string;
	size: number;
}

/**
 * Reads stored files from end to end and compares them with the fingerprints
 * taken when they arrived, the longest unread first. Each is marked as tried
 * before it is read, so that one the server cannot get through does not keep the
 * others waiting, and does not count as checked.
 */
export async function checkFixity(env: Env, budget: { files: number; bytes: number; largest: number } = { files: 50, bytes: 6 * 1024 * MB, largest: Infinity }) {
	const blobs = await all<BlobRow>(
		env.DB,
		'SELECT sha256, size FROM blob WHERE size <= ? ORDER BY COALESCE(tried_at, verified_at) IS NOT NULL, COALESCE(tried_at, verified_at) LIMIT ?',
		[Math.min(budget.largest, Number.MAX_SAFE_INTEGER), budget.files]
	);
	let checked = 0;
	let bytes = 0;
	const failed: string[] = [];
	for (const blob of blobs) {
		if (checked && bytes + blob.size > budget.bytes) break;
		await run(env.DB, 'UPDATE blob SET tried_at = ? WHERE sha256 = ?', [Date.now(), blob.sha256]);
		const ok = await verifyBlob(env, blob);
		await run(env.DB, 'UPDATE blob SET verified_at = ?, verified_ok = ? WHERE sha256 = ?', [
			Date.now(),
			ok ? 1 : 0,
			blob.sha256
		]);
		checked++;
		bytes += blob.size;
		if (!ok) failed.push(blob.sha256);
	}
	for (const sha256 of failed) {
		// Each collection that holds the damaged file sees it in its own history.
		const holders = await all<{ collection_id: string }>(
			env.DB,
			`SELECT DISTINCT item.collection_id FROM file JOIN item ON item.id = file.item_id
			 WHERE file.sha256 = ?1 OR file.id IN (SELECT file_id FROM rendition WHERE sha256 = ?1 UNION SELECT file_id FROM access_copy WHERE sha256 = ?1)`,
			[sha256]
		);
		for (const { collection_id } of holders) {
			await record(env.DB, { action: 'fixity.failed', collectionId: collection_id, detail: { sha256 } });
		}
	}
	return { checked, failed: failed.length };
}

async function verifyBlob(env: Env, blob: BlobRow): Promise<boolean> {
	const object = await env.FILES.get(blobKey(blob.sha256));
	if (!object) return false;
	const digest = new (crypto as unknown as { DigestStream: typeof DigestStream }).DigestStream('SHA-256');
	await object.body.pipeTo(digest);
	const hash = [...new Uint8Array(await digest.digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
	return hash === blob.sha256;
}

/** Contact details are kept only as long as they are needed. */
export async function purgeContacts(db: D1Database) {
	const now = Date.now();
	await db.batch([
		db.prepare('UPDATE request SET contact = NULL, purge_contact_at = NULL WHERE purge_contact_at < ?').bind(now),
		db.prepare('UPDATE deposit SET depositor_contact = NULL, purge_contact_at = NULL WHERE purge_contact_at < ?').bind(now),
		db.prepare('UPDATE interview SET narrator_contact = NULL, purge_contact_at = NULL WHERE purge_contact_at < ?').bind(now),
		// A copy that is being brought in may take days to arrive.
		db
			.prepare("DELETE FROM upload_proof WHERE created_at < ? AND owner NOT IN (SELECT 'restore:' || id FROM restore WHERE finished_at IS NULL AND started_at > ?)")
			.bind(now - 86400000, now - 30 * 86400000),
		db.prepare('DELETE FROM challenge WHERE expires_at < ?').bind(now),
		db.prepare('DELETE FROM session WHERE expires_at < ?').bind(now),
		db.prepare('DELETE FROM invite WHERE expires_at < ? AND used_at IS NULL').bind(now - 30 * 86400000)
	]);
}

/** Removes uploads that were never attached to an item. */
export async function clearAbandonedUploads(env: Env) {
	const cutoff = Date.now() - 7 * 86400000;
	const blobs = await all<{ sha256: string }>(
		env.DB,
		`SELECT sha256 FROM blob WHERE created_at < ?
			AND NOT EXISTS (SELECT 1 FROM file WHERE file.sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM access_copy WHERE access_copy.sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM rendition WHERE rendition.sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM interview WHERE interview.consent_sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM permission WHERE permission.letter_sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM upload_proof WHERE upload_proof.sha256 = blob.sha256) LIMIT 200`,
		[cutoff]
	);
	for (const { sha256 } of blobs) {
		await env.FILES.delete(blobKey(sha256));
		await run(env.DB, 'DELETE FROM blob WHERE sha256 = ?', [sha256]);
	}
}

/** Abandoned large uploads. R2 discards their parts by itself after a week. */
export async function clearStaleUploads(env: Env) {
	const cutoff = Date.now() - 2 * 86400000;
	const stale = await all<{ upload_id: string; object_key: string }>(
		env.DB,
		'SELECT upload_id, object_key FROM pending_upload WHERE created_at < ? LIMIT 200',
		[cutoff]
	);
	for (const upload of stale) {
		await env.FILES.resumeMultipartUpload(upload.object_key, upload.upload_id).abort().catch(() => {});
		await env.FILES.delete(upload.object_key);
		await run(env.DB, 'DELETE FROM pending_upload WHERE upload_id = ?', [upload.upload_id]);
	}
}

/**
 * Gives a place in time to items that had none. Storywell learns to read more
 * ways of writing a date, and what was saved before should gain from it too.
 */
export async function settleDates(db: D1Database): Promise<number> {
	const items = await all<{ id: string; date_text: string }>(db, "SELECT id, date_text FROM item WHERE date_sort IS NULL AND date_text GLOB '*[0-9][0-9]*'");
	const found = items.map((item) => ({ id: item.id, sort: dateSort(item.date_text) })).filter((item) => item.sort !== null);
	for (let from = 0; from < found.length; from += 500) {
		await run(db, "UPDATE item SET date_sort = new.value ->> 'sort' FROM json_each(?) AS new WHERE item.id = new.value ->> 'id' AND item.date_sort IS NULL", [JSON.stringify(found.slice(from, from + 500))]);
	}
	return found.length;
}

/**
 * Runs every hour. The daily work is done once, early in the morning, and in the
 * other hours only email alerts are sent, and a second home that is still being
 * filled goes on. One part
 * that fails does not stop the rest, and reading files comes last because it is
 * the longest.
 */
export async function runJobs(env: Env, daily: boolean) {
	const each = async (work: () => Promise<unknown>) => {
		try {
			await work();
		} catch (problem) {
			console.error(problem);
		}
	};
	// First, because somebody may be waiting for an answer, and it takes no time.
	await each(() => sendAlerts(env, { daily }));
	if (daily) {
		await each(() => purgeContacts(env.DB));
		await each(() => settleKeys(env.DB));
		await each(() => clearAbandonedUploads(env));
		await each(() => clearStaleUploads(env));
		await each(() => clearLostMaps(env));
		await each(() => settleDates(env.DB));
	}
	if (daily) await each(() => readUnsealed(env.DB));
	// A free plan at Cloudflare allows 50 questions to the database in one go. A computer of one's own has time.
	await each(() => readSome(env, env.MEANING ? { steps: Infinity, until: Date.now() + 8 * MINUTE } : { steps: 5 }));
	await each(() => sendAllHomes(env, { files: 2000, bytes: 50 * 1024 * MB, until: Date.now() + 9 * MINUTE }, !daily));
	if (daily) {
		await each(() => lookInside(env, 100));
		await each(() => checkFixity(env));
	}
}
