// What the test files share. Each file makes its own people, because each file
// runs in its own process.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Person } from './client.mjs';

const extra = process.env.WRANGLER_ARGS?.split(' ').filter(Boolean) ?? [];
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** The sample collection from scripts/seed-demo.mjs. */
export const HARBOR = 'democollection000001';
export const FAMILIES = 'democircle0000000001';

/** The test server's own database file. Opening it directly is far quicker than starting wrangler for each question. */
function databaseFile() {
	if (process.env.STORYWELL_DATA) return `${process.env.STORYWELL_DATA}/archive.db`;
	const folder = `${extra[extra.indexOf('--persist-to') + 1]}/v3/d1/miniflare-D1DatabaseObject`;
	if (!extra.includes('--persist-to') || !existsSync(folder)) return null;
	const found = readdirSync(folder).filter((name) => /^[0-9a-f]{64}\.sqlite$/.test(name));
	return found.length === 1 ? `${folder}/${found[0]}` : null;
}

export function sql(command) {
	const file = databaseFile();
	if (file) {
		const db = new DatabaseSync(file, { timeout: 10000 });
		try {
			if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(command)) return db.prepare(command).all().map((row) => ({ ...row }));
			// Runs every statement. prepare() would run the first and ignore the rest without a word.
			db.exec(command);
			return [];
		} finally {
			db.close();
		}
	}
	const output = execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', command, ...extra], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	});
	return JSON.parse(output)[0].results;
}

/** A new signed-in person with the given roles, for example { roles: [{ collectionId: HARBOR, role: 'steward' }] }. */
export async function member(name, grants) {
	const token = `test-${name.replace(/\W/g, '')}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
	const hash = sha256(token);
	sql(`INSERT INTO invite (token_hash, id, kind, grants, created_at, expires_at) VALUES ('${hash}', '${hash.slice(0, 20)}', 'join', '${JSON.stringify(grants)}', 0, ${Date.now() + 86400000})`);
	// sql() blocks, so give fetch a moment to notice connections the server closed meanwhile.
	await new Promise((resolve) => setTimeout(resolve, 20));
	const person = new Person(name);
	const joined = await person.join(token);
	if (joined.status !== 200) throw new Error(`${name} could not join: ${JSON.stringify(joined.data)}`);
	return person;
}

export const steward = (name, collectionId = HARBOR) => member(name, { roles: [{ collectionId, role: 'steward' }] });
