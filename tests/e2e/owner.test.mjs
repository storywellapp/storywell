// Setting an archive up for someone else and handing it over. An archive can be
// claimed only once, so this file starts one of its own.

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import { after, test } from 'node:test';

const port = await new Promise((resolve) => {
	const probe = createServer().listen(0, '127.0.0.1', () => {
		const { port } = probe.address();
		probe.close(() => resolve(port));
	});
});
const scratch = mkdtempSync(join(tmpdir(), 'storywell-owner-'));
const args = ['--config', 'tests/wrangler.test.jsonc', '--persist-to', join(scratch, 'state')];
const server = spawn('npx', ['wrangler', 'dev', '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', '0', '--var', 'SETUP_KEY:local-setup-key', ...args], {
	stdio: 'ignore',
	detached: true
});
const stop = () => {
	try {
		process.kill(-server.pid);
	} catch {}
};
process.on('exit', stop);
after(() => {
	stop();
	rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const origin = `http://localhost:${port}`;
for (let attempt = 0; ; attempt++) {
	try {
		await fetch(origin, { redirect: 'manual' });
		break;
	} catch {
		if (attempt > 360) throw new Error('The second test server did not start within three minutes.');
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

// These read the address when they load, so they are loaded once it is known.
process.env.STORYWELL_URL = origin;
process.env.WRANGLER_ARGS = args.join(' ');
const { Person } = await import('../support/client.mjs');
const helpers = await import('../support/helpers.mjs');

const token = (link) => link.split('/').pop();
/** Runs a query, then gives fetch a moment to notice connections the server closed while it ran. */
async function sql(command) {
	const rows = helpers.sql(command);
	await new Promise((resolve) => setTimeout(resolve, 20));
	return rows;
}
const ids = new Map();
const member = (name, collectionId, role) => helpers.member(name, { roles: [{ collectionId, role }] });
async function idOf({ name }) {
	if (!ids.has(name)) for (const row of await sql('SELECT id, name FROM member')) ids.set(row.name, row.id);
	return ids.get(name);
}
const owners = async () => (await sql('SELECT name FROM member WHERE is_owner = 1')).map((row) => row.name);
const isLive = async (link) => !(await new Person('Reader').text(new URL(link).pathname)).body.includes('This link has ended');

let helper = new Person('Hal Helper');
const director = new Person('Dora Director');
let harbor, held;
let second, contributor, elsewhere;
const links = {};

test('setup: two people claiming an archive at once make one owner', async () => {
	const rival = new Person('Rita Rival');
	const results = await Promise.all([helper, rival].map((person, n) => person.setup(`Archive ${n}`, `Papers ${n}`, { forOthers: true, kind: 'artist' })));
	assert.deepEqual(results.map((result) => result.status).sort(), [200, 409], JSON.stringify(results));
	if (results[1].status === 200) helper = rival;
	const { data } = results.find((result) => result.status === 200);
	assert.match(data.recoveryCode, /^[A-Z0-9]{5}-/);
	links.first = data.invitation;
	assert.deepEqual(await owners(), [helper.name]);
	const made = await sql('SELECT second_review FROM collection');
	assert.deepEqual(made, [{ second_review: 1 }], 'publishing alone is left for the first steward to decide');
});

test('setup: someone setting it up for others owns it and sees nothing inside', async () => {
	[{ id: harbor }] = await sql('SELECT id FROM collection');
	assert.equal((await sql('SELECT COUNT(*) AS n FROM collection_role'))[0].n, 0);
	for (const path of ['/desk/history', '/desk/safekeeping']) assert.equal((await helper.get(path)).status, 404, path);
	const people = await helper.text('/desk/people');
	assert.equal(people.status, 200);
	assert.match(people.body, /There is nobody to choose yet/);
	assert.doesNotMatch(people.body, /Invite someone/);
	assert.match((await helper.text('/desk/settings')).body, /no steward yet/, 'a lost invitation can be replaced');

	assert.equal((await director.join(token(links.first))).status, 200);
	const after = await helper.text('/desk/people');
	assert.match(after.body, /Dora Director, steward of/);
	assert.doesNotMatch(after.body, /Invite someone|>Team</);
	assert.doesNotMatch((await director.text('/desk/people')).body, /Make someone else the owner/, 'only the owner is offered this');
});

test('owner: only the owner, with a fresh passkey, can hand the archive over', async () => {
	second = await member('Sam Second', harbor, 'steward');
	contributor = await member('Cal Contributor', harbor, 'contributor');
	const made = await helper.form('/desk/settings?/newCollection', { title: 'Held Papers', prefix: 'HP' });
	links.asOwner = made.value.link;
	[{ id: held }] = await sql(`SELECT id FROM collection WHERE prefix = 'HP'`);
	elsewhere = await member('Ed Elsewhere', held, 'contributor');

	const to = await idOf(director);
	for (const person of [director, contributor, new Person('Visitor')]) {
		const tried = await person.form('/desk/people?/makeOwner', { member: to });
		assert.notEqual(tried.type, 'success', person.name);
	}
	await sql(`UPDATE session SET verified_at = 0 WHERE member_id = '${await idOf(helper)}'`);
	const stale = await helper.form('/desk/people?/makeOwner', { member: to });
	assert.equal(stale.type, 'failure');
	assert.match(stale.value.ownerProblem, /passkey/);
	assert.deepEqual(await owners(), [helper.name]);
	assert.equal((await helper.signIn('confirm')).status, 200);
});

test('owner: it cannot go to someone who is not on a team, has been removed, or has only been invited', async () => {
	const removed = await member('Remy Removed', harbor, 'steward');
	assert.equal((await director.form('/desk/people?/removeRole', { collection: harbor, member: await idOf(removed) })).type, 'success');
	const off = await member('Olga Off', harbor, 'steward');
	await sql(`UPDATE member SET disabled_at = 1 WHERE name = '${off.name}'`);
	const invited = await director.form('/desk/people?/invite', { collection: harbor, role: 'contributor' });
	links.asSteward = invited.value.link;
	const inviteId = (await sql(`SELECT id FROM invite WHERE used_at IS NULL AND collection_id = '${harbor}'`))[0].id;

	const refused = await Promise.all([removed, off, elsewhere, helper].map(idOf));
	for (const to of refused.concat(inviteId, 'nobody', '')) {
		const tried = await helper.form('/desk/people?/makeOwner', { member: to });
		assert.equal(tried.type, 'failure', to);
		assert.match(tried.value.ownerProblem, /Nothing was changed/);
	}
	assert.deepEqual(await owners(), [helper.name]);
	assert.doesNotMatch((await helper.text('/desk/people')).body, /Ed Elsewhere|Remy Removed|Olga Off/, 'nor are they named');
});

let winner, loser;

test('owner: two hand-overs at once make one new owner', async () => {
	// Each steward holds a sign-in link for the other, made while it was allowed.
	links[director.name] = (await second.form('/desk/people?/recover', { collection: harbor, member: await idOf(director) })).value.link;
	links[second.name] = (await director.form('/desk/people?/recover', { collection: harbor, member: await idOf(second) })).value.link;
	const chosen = [director, second];
	const chosenIds = [await idOf(director), await idOf(second)];
	const results = await Promise.all(chosenIds.map((to) => helper.form('/desk/people?/makeOwner', { member: to })));
	const won = results.findIndex((result) => result.type === 'success');
	assert.notEqual(won, -1, JSON.stringify(results));
	assert.equal(results.filter((result) => result.type === 'success').length, 1);
	[winner, loser] = won === 0 ? chosen : [second, director];
	assert.deepEqual(await owners(), [winner.name]);
	assert.equal(results[won].value.newOwner, winner.name);
	assert.equal(results[won].value.hasDesk, false);

	const [event] = await sql(`SELECT actor_name, target_id, detail FROM event WHERE action = 'archive.owner_changed'`);
	assert.equal(event.actor_name, helper.name);
	assert.equal(event.target_id, chosenIds[won]);
	assert.equal(JSON.parse(event.detail).invites_ended, 1);
	const { value } = await winner.form('/desk/history?/verify', { collection: harbor });
	assert.equal(value.check.ok, true);
});

test('owner: the old owner loses it at once in sessions that were already open', async () => {
	const tries = [
		['/desk/people?/makeOwner', { member: await idOf(helper) }],
		['/desk/settings?/site', { name: 'Taken Back' }],
		['/desk/settings?/newCollection', { title: 'Another', prefix: 'AN' }],
		['/desk/settings?/inviteSteward', { id: held }]
	];
	for (const [path, fields] of tries) assert.equal((await helper.form(path, fields)).type, 'error', path);
	assert.equal((await helper.get('/desk/people')).status, 303, 'the Desk is closed to them');
	assert.equal((await helper.get('/account')).status, 200, 'their own account still works');
	assert.equal(await isLive(links.asOwner), false, 'nor do links they made as the owner');
	assert.equal((await helper.json('/auth/join', { step: 'accept', token: token(links.asOwner) })).status, 410);
	assert.equal(await isLive(links.asSteward), true, 'a steward’s own invitations are untouched');
});

test('owner: nobody keeps a sign-in link for the new owner', async () => {
	assert.equal(await isLive(links[winner.name]), false);
	assert.equal(await isLive(links[loser.name]), true);
	const again = await loser.form('/desk/people?/recover', { collection: harbor, member: await idOf(winner) });
	assert.equal(again.type, 'failure');
});

test('owner: the new owner runs the archive and gains no view', async () => {
	assert.equal((await winner.form('/desk/settings?/site', { name: 'The Handed Archive' })).type, 'success');
	assert.match((await winner.text('/desk/people')).body, /Make someone else the owner/);
	const inside = await winner.form('/desk/settings?/collection', { collection: held, title: 'Mine now' });
	assert.equal(inside.type, 'error');
	assert.doesNotMatch((await winner.text('/desk/people')).body, /Ed Elsewhere/);
	const replaced = await winner.form('/desk/settings?/inviteSteward', { id: held });
	assert.ok(replaced.value.link, 'they can invite the first steward in place of the link that ended');
});

test('owner: the way back in from the Cloudflare account opens the new owner’s place', async () => {
	// The real script, with its one call to wrangler pointed at this test's database.
	const shim = join(scratch, 'npx');
	const real = execFileSync('which', ['npx'], { encoding: 'utf8' }).trim();
	writeFileSync(
		shim,
		`#!${process.execPath}\nconst args = process.argv.slice(2).flatMap((arg) => (arg === '--remote' ? ['--local', ...${JSON.stringify(args)}] : [arg]));\nrequire('node:child_process').execFileSync(${JSON.stringify(real)}, args, { stdio: 'inherit' });\n`
	);
	chmodSync(shim, 0o755);
	const output = execFileSync(process.execPath, ['scripts/recover.mjs', '--url', origin], {
		encoding: 'utf8',
		env: { ...process.env, PATH: scratch + delimiter + process.env.PATH }
	});
	const back = new Person('New Device');
	const joined = await back.join(token(output.match(/http\S+/)[0]));
	assert.equal(joined.status, 200, JSON.stringify(joined.data));
	assert.match((await back.text('/account')).body, new RegExp(winner.name));
	assert.match((await back.text('/desk/people')).body, /Make someone else the owner/);
});

test('people: a steward can leave a collection, unless they are the last', async () => {
	assert.match((await winner.text('/desk/people')).body, />Leave</);
	const left = await winner.form('/desk/people?/removeRole', { collection: harbor, member: await idOf(winner) });
	assert.equal(left.type, 'redirect');
	const page = await winner.text('/desk/people');
	assert.match(page.body, /Make someone else the owner/);
	assert.doesNotMatch(page.body, /Invite someone/);
	assert.doesNotMatch((await loser.text('/desk/people')).body, />Leave</);
	const last = await loser.form('/desk/people?/removeRole', { collection: harbor, member: await idOf(loser) });
	assert.equal(last.type, 'failure');
});
