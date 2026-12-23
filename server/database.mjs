// Gives the app the same database interface it has on Cloudflare (D1), on top of
// the SQLite that comes with Node. Both are SQLite underneath, so the archive is
// one ordinary database file that any SQLite program can open.

import { DatabaseSync } from 'node:sqlite';

function toSqlite(value) {
	if (value === undefined) throw new TypeError('A value for the database is missing.');
	if (typeof value === 'boolean') return value ? 1n : 0n;
	// Whole numbers stay whole. SQLite would otherwise store 5 as 5.0 in some places.
	if (typeof value === 'number') return Number.isSafeInteger(value) ? BigInt(value) : value;
	if (value instanceof ArrayBuffer) return new Uint8Array(value);
	return value;
}

const writes = /^\s*(?:insert|update|delete|replace)\b/i;

export function openDatabase(path) {
	const sqlite = new DatabaseSync(path);
	sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
	const prepared = new Map();
	const compile = (sql) => {
		let statement = prepared.get(sql);
		if (!statement) {
			if (prepared.size >= 500) prepared.delete(prepared.keys().next().value);
			prepared.set(sql, (statement = sqlite.prepare(sql)));
		}
		return statement;
	};
	const changed = compile('SELECT changes() AS changes, last_insert_rowid() AS id');

	class Statement {
		constructor(sql, params = []) {
			this.sql = sql;
			this.params = params;
		}
		bind(...params) {
			return new Statement(this.sql, params.map(toSqlite));
		}
		execute() {
			// SQLite keeps `?1` for a value used twice. Node wants those by name.
			const numbered = /\?\d/.test(this.sql);
			const values = numbered ? [Object.fromEntries(this.params.map((value, index) => [`?${index + 1}`, value]))] : this.params;
			const results = compile(this.sql).all(...values).map((row) => ({ ...row }));
			const { changes, id } = writes.test(this.sql) ? changed.get() : { changes: 0, id: 0 };
			return { success: true, results, meta: { changes: Number(changes), last_row_id: Number(id), changed_db: Number(changes) > 0 } };
		}
		async all() {
			return this.execute();
		}
		async run() {
			return this.execute();
		}
		async first(column) {
			const row = this.execute().results[0] ?? null;
			return row && column !== undefined ? row[column] : row;
		}
		async raw() {
			return this.execute().results.map((row) => Object.values(row));
		}
	}

	return {
		sqlite,
		prepare: (sql) => new Statement(sql),
		/** All of them, or none of them. */
		async batch(statements) {
			sqlite.exec('BEGIN IMMEDIATE');
			try {
				const out = statements.map((statement) => statement.execute());
				sqlite.exec('COMMIT');
				return out;
			} catch (error) {
				sqlite.exec('ROLLBACK');
				throw error;
			}
		},
		async exec(sql) {
			sqlite.exec(sql);
			return { count: 1, duration: 0 };
		},
		/** A whole, consistent copy of the database, taken while the archive is in use. */
		snapshot(to) {
			sqlite.prepare('VACUUM INTO ?').run(to);
		},
		close: () => sqlite.close()
	};
}
