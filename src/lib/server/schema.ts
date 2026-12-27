import init from '../../../migrations/0001_init.sql?raw';
import second from '../../../migrations/0002_guides_interviews_stories_places.sql?raw';
import third from '../../../migrations/0003_exhibits_embeds_import.sql?raw';
import fourth from '../../../migrations/0004_review_revisions.sql?raw';
import fifth from '../../../migrations/0005_kept_private.sql?raw';
import sixth from '../../../migrations/0006_places_in_files.sql?raw';
import seventh from '../../../migrations/0007_safekeeping.sql?raw';
import eighth from '../../../migrations/0008_catalog.sql?raw';
import ninth from '../../../migrations/0009_helpers.sql?raw';
import tenth from '../../../migrations/0010_tours.sql?raw';
import eleventh from '../../../migrations/0011_rooms.sql?raw';
import twelfth from '../../../migrations/0012_map.sql?raw';
import thirteenth from '../../../migrations/0013_decisions.sql?raw';
import fourteenth from '../../../migrations/0014_meaning.sql?raw';
import fifteenth from '../../../migrations/0015_alerts.sql?raw';
import sixteenth from '../../../migrations/0016_languages.sql?raw';
import seventeenth from '../../../migrations/0017_typed_places.sql?raw';
import eighteenth from '../../../migrations/0018_translations.sql?raw';
import nineteenth from '../../../migrations/0019_rights_and_gatherings.sql?raw';
import { splitStatements } from '../shared/sql.ts';

/**
 * The app keeps its own database up to date, so installing and upgrading never
 * involve a database command. Add new files to this list; never edit old ones.
 */
const MIGRATIONS = [
	{ version: 1, sql: init },
	{ version: 2, sql: second },
	{ version: 3, sql: third },
	{ version: 4, sql: fourth },
	{ version: 5, sql: fifth },
	{ version: 6, sql: sixth },
	{ version: 7, sql: seventh },
	{ version: 8, sql: eighth },
	{ version: 9, sql: ninth },
	{ version: 10, sql: tenth },
	{ version: 11, sql: eleventh },
	{ version: 12, sql: twelfth },
	{ version: 13, sql: thirteenth },
	{ version: 14, sql: fourteenth },
	{ version: 15, sql: fifteenth },
	{ version: 16, sql: sixteenth },
	{ version: 17, sql: seventeenth },
	{ version: 18, sql: eighteenth },
	{ version: 19, sql: nineteenth }
];

const LATEST = MIGRATIONS[MIGRATIONS.length - 1].version;

let ready: Promise<void> | null = null;

async function currentVersion(db: D1Database): Promise<number> {
	await db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
	const row = await db.prepare('SELECT MAX(version) AS version FROM schema_version').first<{ version: number | null }>();
	return row?.version ?? 0;
}

async function migrate(db: D1Database) {
	const version = await currentVersion(db);
	if (version >= LATEST) return;
	for (const migration of MIGRATIONS.filter((m) => m.version > version)) {
		// A batch is one transaction, so a migration lands whole or not at all.
		// If two copies of the app race, one batch fails on the version row.
		const statements = splitStatements(migration.sql).map((sql) => db.prepare(sql));
		statements.push(
			db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').bind(migration.version, Date.now())
		);
		try {
			await db.batch(statements);
		} catch (error) {
			if ((await currentVersion(db)) < migration.version) throw error;
		}
	}
}

export function ensureSchema(db: D1Database): Promise<void> {
	ready ??= migrate(db).catch((error) => {
		ready = null;
		throw error;
	});
	return ready;
}
