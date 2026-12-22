// The rules for handing an archive over, checked against the real tables.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { handover, transferOwnership } from '../src/lib/server/owner.ts';
import { splitStatements } from '../src/lib/shared/sql.ts';

/** Just enough of D1: a batch is one transaction, as it is there. */
function d1(db: DatabaseSync) {
	const prepare = (sql: string, params: never[] = []) => ({
		bind: (...values: never[]) => prepare(sql, values),
		all: async () => ({ results: db.prepare(sql).all(...params) }),
		first: async () => db.prepare(sql).get(...params) ?? null,
		run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...params).changes) } })
	});
	const batch = async (statements: ReturnType<typeof prepare>[]) => {
		db.exec('BEGIN');
		const results = [];
		for (const statement of statements) results.push(await statement.run());
		db.exec('COMMIT');
		return results;
	};
	return { prepare, batch } as unknown as D1Database;
}

function archive() {
	const db = new DatabaseSync(':memory:');
	const folder = new URL('../migrations/', import.meta.url);
	for (const name of readdirSync(folder).sort()) {
		for (const statement of splitStatements(readFileSync(new URL(name, folder), 'utf8'))) db.exec(statement);
	}
	db.exec(`
		INSERT INTO collection (id, slug, prefix, title, listed, created_at) VALUES ('mine', 'mine', 'A', 'Mine', 1, 0), ('theirs', 'theirs', 'B', 'Kept quiet', 0, 0), ('empty', 'empty', 'C', 'Empty', 1, 0);
		INSERT INTO circle (id, collection_id, name, created_at) VALUES ('family', 'theirs', 'Family', 0);
		INSERT INTO member (id, name, is_owner, created_at) VALUES ('olive', 'Olive', 1, 0);
		INSERT INTO member (id, name, created_at, disabled_at) VALUES
			('stew', 'Stew', 0, NULL), ('far', 'Far', 0, NULL), ('cal', 'Cal', 0, NULL), ('farcal', 'Farcal', 0, NULL),
			('kin', 'Kin', 0, NULL), ('left', 'Left', 0, NULL), ('off', 'Off', 0, 1), ('nokey', 'Nokey', 0, NULL);
		INSERT INTO passkey (id, member_id, public_key, created_at) SELECT 'key-' || id, id, x'00', 0 FROM member WHERE id != 'nokey';
		INSERT INTO collection_role (collection_id, member_id, role, added_at) VALUES
			('mine', 'olive', 'steward', 0), ('mine', 'stew', 'steward', 0), ('mine', 'cal', 'contributor', 0), ('mine', 'off', 'steward', 0), ('mine', 'nokey', 'steward', 0),
			('theirs', 'far', 'steward', 0), ('theirs', 'farcal', 'contributor', 0);
		INSERT INTO circle_member (circle_id, member_id, added_at) VALUES ('family', 'kin', 0);
	`);
	const invite = db.prepare('INSERT INTO invite (token_hash, id, kind, collection_id, member_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)');
	const later = Date.now() + 86400000;
	for (const [id, kind, collection, member, by] of [
		['as-owner', 'join', 'empty', null, 'olive'],
		['as-steward', 'join', 'mine', null, 'olive'],
		['by-far', 'join', 'theirs', null, 'far'],
		['into-stew', 'recover', 'mine', 'stew', 'olive'],
		['stew-own', 'recover', null, 'stew', 'stew'],
		['into-cal', 'recover', 'mine', 'cal', 'stew']
	]) invite.run(id, id, kind, collection, member, by, later);
	return { db, d1: d1(db) };
}

const owners = (db: DatabaseSync) => db.prepare('SELECT id FROM member WHERE is_owner = 1').all().map((row) => row.id);
const invites = (db: DatabaseSync) => db.prepare('SELECT id FROM invite ORDER BY id').all().map((row) => row.id);

test('owner: only a steward, or a contributor the owner already knows, can be chosen', async () => {
	const { d1 } = archive();
	const { candidates, stewardOf, invites } = await handover(d1, 'olive');
	assert.deepEqual(candidates.map((person) => [person.id, person.role, person.place]), [
		['cal', 'contributor', 'Mine'],
		['far', 'steward', null],
		['stew', 'steward', 'Mine']
	]);
	assert.deepEqual(stewardOf, ['Mine']);
	assert.equal(invites, 1);
});

test('owner: a refused hand-over changes nothing', async () => {
	for (const to of ['olive', 'kin', 'left', 'off', 'nokey', 'farcal', 'nobody', '']) {
		const { db, d1 } = archive();
		const before = invites(db);
		assert.equal(await transferOwnership(d1, { memberId: 'olive' }, to), null, to);
		assert.deepEqual(owners(db), ['olive'], to);
		assert.deepEqual(invites(db), before, to);
	}
	const { db, d1 } = archive();
	assert.equal(await transferOwnership(d1, { memberId: 'stew' }, 'far'), null, 'only the owner can');
	assert.equal(await transferOwnership(d1, { memberId: null }, 'far'), null);
	assert.deepEqual(owners(db), ['olive']);
});

test('owner: handing over moves ownership and nothing else', async () => {
	const { db, d1 } = archive();
	const roles = () => db.prepare('SELECT * FROM collection_role ORDER BY collection_id, member_id').all();
	const before = roles();
	assert.deepEqual(await transferOwnership(d1, { memberId: 'olive' }, 'stew'), { name: 'Stew', invitesEnded: 1 });
	assert.deepEqual(owners(db), ['stew']);
	assert.deepEqual(roles(), before);
	assert.deepEqual(invites(db), ['as-steward', 'by-far', 'into-cal', 'stew-own']);
});

test('owner: a second hand-over from the same person finds nothing to give', async () => {
	const { db, d1 } = archive();
	await transferOwnership(d1, { memberId: 'olive' }, 'far');
	const left = invites(db);
	assert.equal(await transferOwnership(d1, { memberId: 'olive' }, 'stew'), null);
	assert.deepEqual(owners(db), ['far']);
	assert.deepEqual(invites(db), left);
});
