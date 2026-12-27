// What the sample collections share: the agreement each one starts with, and how
// they are written into an archive and taken out again.

import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { DEFAULT_AGREEMENT } from '../../src/lib/shared/agreement.ts';

const text = (value) => `'${String(value).replaceAll("'", "''")}'`;
const keyOf = (hash) => `blobs/${hash.slice(0, 2)}/${hash}`;

/** The deposit agreement that a collection made in the app starts with. Without one, nobody can give it anything. */
export function agreementFor(collection, now) {
	const hash = (data) => createHash('sha256').update(data).digest('hex');
	return `INSERT INTO agreement (id, collection_id, version, body, body_hash, created_at) VALUES (${text(`agre${hash(collection).slice(0, 14)}`)}, ${text(collection)}, 1, ${text(DEFAULT_AGREEMENT)}, ${text(hash(DEFAULT_AGREEMENT))}, ${now});`;
}

/** Everything in a collection goes with it, except the lines for searching. The history of the archive is untouched. */
export const removalOf = (collection) => [
	`DELETE FROM search WHERE item_id IN (SELECT id FROM item WHERE collection_id = ${text(collection)});`,
	`DELETE FROM collection WHERE id = ${text(collection)};`
];

/**
 * Writes a sample into the archive on this computer, or takes it out when `sql`
 * is only its removal. The rows go in together, so a mistake changes nothing.
 * Files that the collection had and that nothing uses any more go too. In a
 * published archive its own nightly work clears those away after a week.
 */
export async function writeHere(archive, collection, sql, blobs) {
	const { DB, FILES } = archive;
	const files = `SELECT file.id, file.sha256 FROM file JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1`;
	const had = await DB.prepare(
		`SELECT sha256 FROM (${files})
		 UNION SELECT access_copy.sha256 FROM access_copy JOIN (${files}) AS mine ON mine.id = access_copy.file_id
		 UNION SELECT rendition.sha256 FROM rendition JOIN (${files}) AS mine ON mine.id = rendition.file_id
		 UNION SELECT consent_sha256 FROM interview JOIN item ON item.id = interview.item_id WHERE item.collection_id = ?1 AND consent_sha256 IS NOT NULL
		 UNION SELECT letter_sha256 FROM permission WHERE collection_id = ?1 AND letter_sha256 IS NOT NULL`
	)
		.bind(collection)
		.all();
	await DB.batch(sql.map((statement) => DB.prepare(statement)));
	for (const blob of blobs) await FILES.put(keyOf(blob.hash), readFileSync(blob.path), { httpMetadata: { contentType: blob.mime } });
	// The same picture may be in somebody's own collection, or have just been sent for one.
	const unused = await DB.prepare(
		`DELETE FROM blob WHERE sha256 IN (SELECT value FROM json_each(?))
			AND NOT EXISTS (SELECT 1 FROM file WHERE file.sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM access_copy WHERE access_copy.sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM rendition WHERE rendition.sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM interview WHERE interview.consent_sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM permission WHERE permission.letter_sha256 = blob.sha256)
			AND NOT EXISTS (SELECT 1 FROM upload_proof WHERE upload_proof.sha256 = blob.sha256)
		 RETURNING sha256`
	)
		.bind(JSON.stringify(had.results.map((row) => row.sha256)))
		.all();
	for (const { sha256 } of unused.results) await FILES.delete(keyOf(sha256));
}

const run = promisify(execFile);

/**
 * Sends a sample to an archive on Cloudflare: four files at a time, and each one
 * again if the connection drops. Files go first, so no record ever points at a
 * picture that is not there yet.
 */
export async function writeOnline({ bucket, options, file, blobs }) {
	if (!bucket) throw new Error('Set R2_BUCKET to your bucket name to add this to a published archive.');
	const waiting = [...blobs];
	const send = async () => {
		for (let blob = waiting.shift(); blob; blob = waiting.shift()) {
			const put = ['wrangler', 'r2', 'object', 'put', `${bucket}/blobs/${blob.hash.slice(0, 2)}/${blob.hash}`, '--file', blob.path, '--content-type', blob.mime, '--remote', ...options];
			for (let time = 1; ; time++) {
				try {
					await run('npx', put);
					break;
				} catch (problem) {
					if (time === 4) throw new Error(`A file could not be sent, four times over. Nothing in the archive was changed. Try again later.\n${problem.stderr ?? problem.message}`);
					await wait(time * 2000);
				}
			}
		}
	};
	await Promise.all([send(), send(), send(), send()]);
	execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--file', file, ...options], { stdio: ['ignore', 'ignore', 'inherit'] });
}
