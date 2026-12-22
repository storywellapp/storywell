// What the test files share. Each file makes its own people, because each file
// runs in its own process.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { Person } from './client.mjs';

const extra = process.env.WRANGLER_ARGS?.split(' ').filter(Boolean) ?? [];
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** The sample collection from scripts/seed-demo.mjs. */
export const HARBOR = 'democollection000001';
export const FAMILIES = 'democircle0000000001';

export function sql(command) {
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
