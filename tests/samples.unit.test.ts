import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { DEFAULT_AGREEMENT } from '../src/lib/shared/agreement.ts';

test('a sample can be put in, given things, and taken out again without a trace', async (t) => {
	const folder = mkdtempSync(join(tmpdir(), 'storywell-samples-'));
	process.env.STORYWELL_DATA = folder;
	t.after(() => {
		delete process.env.STORYWELL_DATA;
		rmSync(folder, { recursive: true, force: true });
	});
	// @ts-ignore: the scripts are plain JavaScript.
	const { openArchive } = await import('../scripts/lib/open-archive.mjs');
	const seed = (name: string, ...more: string[]) => execFileSync('node', ['--no-warnings', `scripts/seed-${name}.mjs`, ...more], { stdio: 'pipe' });
	const look = async () => {
		const archive = await openArchive();
		const count = async (sql: string) => (await archive.DB.prepare(sql).first()).n;
		const seen = {
			rows: await count("SELECT (SELECT COUNT(*) FROM item) + (SELECT COUNT(*) FROM file) + (SELECT COUNT(*) FROM search) + (SELECT COUNT(*) FROM place) + (SELECT COUNT(*) FROM tour_picture) + (SELECT COUNT(*) FROM exhibit_entry) + (SELECT COUNT(*) FROM agreement) AS n"),
			blobs: await count('SELECT COUNT(*) AS n FROM blob'),
			files: (await archive.FILES.list({})).objects.length,
			broken: (await archive.DB.prepare('PRAGMA foreign_key_check').all()).results.length
		};
		await archive.dispose();
		return seen;
	};

	// Somebody's own collection, with a picture that Sweet Auburn has too.
	const picture = readFileSync('scripts/fixtures/auburn/web/bethel-2020.jpg');
	const hash = createHash('sha256').update(picture).digest('hex');
	const archive = await openArchive();
	await archive.DB.batch(
		[
			"INSERT INTO collection (id, slug, prefix, title, created_at) VALUES ('own', 'our-family', 'OF', 'Our family', 1)",
			`INSERT INTO blob (sha256, size, mime, created_at) VALUES ('${hash}', ${picture.length}, 'image/jpeg', 1)`,
			"INSERT INTO item (id, collection_id, accession, title, created_at, updated_at) VALUES ('ours', 'own', 'OF-0001', 'Ours', 1, 1)",
			`INSERT INTO file (id, item_id, sha256, name, created_at) VALUES ('ourfile', 'ours', '${hash}', 'ours.jpg', 1)`
		].map((sql) => archive.DB.prepare(sql))
	);
	await archive.FILES.put(`blobs/${hash.slice(0, 2)}/${hash}`, picture);
	await archive.dispose();
	const before = await look();
	assert.deepEqual([before.blobs, before.files], [1, 1]);

	seed('chicago');
	const others = await look();
	seed('auburn');
	const full = await look();
	assert.ok(full.files > others.files);
	const again = await openArchive();
	const { results } = await again.DB.prepare('SELECT version, body, body_hash FROM agreement').all();
	await again.dispose();
	assert.equal(results.length, 2);
	for (const row of results) assert.deepEqual({ ...row }, { version: 1, body: DEFAULT_AGREEMENT, body_hash: createHash('sha256').update(DEFAULT_AGREEMENT).digest('hex') });

	seed('auburn');
	assert.deepEqual(await look(), full, 'a second time puts it in the place of the first');
	seed('auburn', '--remove');
	assert.deepEqual(await look(), others, 'only Sweet Auburn went, and the shared picture stayed');
	seed('auburn');
	assert.deepEqual(await look(), full);
	seed('auburn', '--remove');
	seed('chicago', '--remove');
	assert.deepEqual(await look(), before);
	assert.equal(before.broken, 0);
});
