// A stand-in for the database, using the SQLite that comes with Node, so rules
// that live in SQL can be tested without starting the whole app.

import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function database() {
	const sqlite = new DatabaseSync(':memory:');
	const folder = new URL('../../migrations/', import.meta.url);
	for (const name of readdirSync(folder).sort()) sqlite.exec(readFileSync(new URL(name, folder), 'utf8'));
	sqlite.exec('PRAGMA foreign_keys = ON');
	const counts = { queries: 0 };
	const prepare = (sql, params = []) => ({
		bind: (...values) => prepare(sql, values),
		all: async () => {
			counts.queries++;
			const results = sqlite.prepare(sql).all(...params);
			return { results, meta: { changes: Number(sqlite.prepare('SELECT changes() AS n').get().n) } };
		},
		first: async () => (counts.queries++, sqlite.prepare(sql).get(...params) ?? null),
		run: async () => (counts.queries++, { meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } })
	});
	const db = {
		prepare,
		batch: async (statements) => {
			// D1 refuses an empty list, and SQLite would not mind.
			if (!statements.length) throw new Error('D1_ERROR: No SQL statements detected.');
			const out = [];
			for (const statement of statements) out.push(await statement.all());
			return out;
		}
	};
	/** Adds a row, filling in what the table insists on. */
	const add = (table, row) => {
		const needed = sqlite.prepare(`SELECT name, type FROM pragma_table_info('${table}') WHERE "notnull" = 1 AND dflt_value IS NULL AND pk = 0`).all();
		const full = { ...Object.fromEntries(needed.map(({ name, type }) => [name, type === 'INTEGER' ? 1 : ''])), ...row };
		const names = Object.keys(full);
		sqlite.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...Object.values(full));
	};
	return { db, add, sqlite, counts };
}
