// Opens the database and the file storage of an archive on this computer: the
// folder of a self-hosted one (STORYWELL_DATA), or the one `npm run dev` uses.

import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitStatements } from '../../src/lib/shared/sql.ts';

/** The app updates its own database on its first request. This does the same for one nobody has opened yet. */
async function bringUpToDate(db) {
	await db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
	const version = (await db.prepare('SELECT MAX(version) AS version FROM schema_version').first())?.version ?? 0;
	const migrations = new URL('../../migrations/', import.meta.url);
	for (const name of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
		// 0007_safekeeping.sql is version 7, whichever others there are.
		const number = Number.parseInt(name, 10);
		if (number <= version) continue;
		const statements = splitStatements(readFileSync(new URL(name, migrations), 'utf8')).map((text) => db.prepare(text));
		statements.push(db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').bind(number, Date.now()));
		await db.batch(statements);
	}
}

export async function openArchive(options = []) {
	const option = (name, fallback) => (options.includes(name) ? options[options.indexOf(name) + 1] : fallback);
	const folder = process.env.STORYWELL_DATA;
	let archive;
	if (folder) {
		const { openDatabase } = await import('../../server/database.mjs');
		const { openStorage } = await import('../../server/storage.mjs');
		mkdirSync(join(folder, 'files'), { recursive: true });
		const DB = openDatabase(join(folder, 'archive.db'));
		archive = { DB, FILES: openStorage(join(folder, 'files')), dispose: async () => DB.close() };
	} else {
		const { getPlatformProxy } = await import('wrangler');
		const proxy = await getPlatformProxy({
			configPath: option('--config', 'wrangler.jsonc'),
			persist: { path: options.includes('--persist-to') ? `${option('--persist-to')}/v3` : '.wrangler/state/v3' },
			// The speech service has no local copy, and loading a sample does not need it.
			remoteBindings: false
		});
		archive = { DB: proxy.env.DB, FILES: proxy.env.FILES, dispose: () => proxy.dispose() };
	}
	await bringUpToDate(archive.DB);
	return archive;
}
