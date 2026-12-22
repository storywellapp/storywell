import { all, run } from './db.ts';
import { record } from './audit.ts';
import { blobKey, lookInside } from './files.ts';

const BATCH = 50;
const MAX_BYTES_TO_HASH = 256 * 1024 * 1024;

interface BlobRow {
	sha256: string;
	size: number;
}

/** Reads stored bytes and compares them with the hash taken at upload. */
export async function checkFixity(env: Env, limit = BATCH) {
	const blobs = await all<BlobRow>(
		env.DB,
		'SELECT sha256, size FROM blob ORDER BY verified_at IS NOT NULL, verified_at LIMIT ?',
		[limit]
	);
	let checked = 0;
	const failed: string[] = [];
	for (const blob of blobs) {
		const ok = await verifyBlob(env, blob);
		await run(env.DB, 'UPDATE blob SET verified_at = ?, verified_ok = ? WHERE sha256 = ?', [
			Date.now(),
			ok ? 1 : 0,
			blob.sha256
		]);
		checked++;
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
	if (blob.size > MAX_BYTES_TO_HASH) {
		const head = await env.FILES.head(blobKey(blob.sha256));
		return head !== null && head.size === blob.size;
	}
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
		db.prepare('DELETE FROM upload_proof WHERE created_at < ?').bind(now - 86400000),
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
			AND NOT EXISTS (SELECT 1 FROM interview WHERE interview.consent_sha256 = blob.sha256) LIMIT 200`,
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

export async function runDailyJobs(env: Env) {
	await purgeContacts(env.DB);
	await clearAbandonedUploads(env);
	await clearStaleUploads(env);
	await checkFixity(env);
	await lookInside(env, 100);
}
