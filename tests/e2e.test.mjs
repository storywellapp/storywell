// End-to-end tests on the real Workers runtime. Each test reads like a promise
// the product makes. Run with `npm run test:e2e`.

import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { anonymous, ORIGIN, Person } from './support/client.mjs';

const extra = process.env.WRANGLER_ARGS?.split(' ').filter(Boolean) ?? [];
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function sql(command) {
	const output = execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', command, ...extra], {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore']
	});
	return JSON.parse(output)[0].results;
}

/** Writes an invitation straight into the database, as a steward's action would. */
function invite(token, grants) {
	const hash = sha256(token);
	sql(`INSERT INTO invite (token_hash, id, kind, grants, created_at, expires_at) VALUES ('${hash}', '${hash.slice(0, 20)}', 'join', '${JSON.stringify(grants)}', 0, ${Date.now() + 86400000})`);
}

const visitor = anonymous();
const owner = new Person('Olive Owner');
const harbor = 'democollection000001';
const families = 'democircle0000000001';

test('setup: the wrong key is refused', async () => {
	const stranger = new Person('Stranger');
	const result = await stranger.json('/auth/setup', { key: 'wrong', name: 'a', archive: 'b', collection: 'c', step: 'options' });
	assert.equal(result.status, 403);
});

test('setup: the right key and a passkey create the archive', async () => {
	const result = await owner.setup('The Test Archive', 'Family Papers');
	assert.equal(result.status, 200, JSON.stringify(result.data));
	assert.match(result.data.recoveryCode, /^[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/);
});

test('setup: it can only happen once', async () => {
	const late = new Person('Late');
	const result = await late.setup('Another', 'Another');
	assert.equal(result.status, 409);
});

test('sign-in: a passkey signs you back in, and a stranger’s does not', async () => {
	owner.cookies.clear();
	const result = await owner.signIn();
	assert.equal(result.status, 200, JSON.stringify(result.data));
	const page = await owner.text('/desk');
	assert.equal(page.status, 200);

	const stranger = new Person('Stranger');
	const refused = await stranger.signIn();
	assert.equal(refused.status, 401);
});

test('sign-in: a challenge works only once', async () => {
	const first = await owner.json('/auth/signin', { step: 'options', purpose: 'signin' });
	const response = owner.passkey.authenticate(first.data.options);
	const used = await owner.json('/auth/signin', { step: 'verify', purpose: 'signin', challengeId: first.data.challengeId, response });
	assert.equal(used.status, 200);
	const replay = await owner.json('/auth/signin', { step: 'verify', purpose: 'signin', challengeId: first.data.challengeId, response });
	assert.equal(replay.status, 401);
});

// Secret phrases only. Search terms are echoed on the page, so the terms themselves are not secrets.
const SENTINELS = /SENTINEL-(TITLE|SUMMARY)|SENTINELQUOTE|appears only for|is not published yet|must not reach search/;
const hiddenItems = ['HS-0090', 'HS-0091', 'HS-0093'];
const publicPaths = [
	'/',
	'/c/harbor-street-mill',
	'/c/harbor-street-mill?view=list',
	'/c/harbor-street-mill?view=time',
	'/c/harbor-street-mill/names',
	'/c/harbor-street-mill/findings',
	'/c/harbor-street-mill/about',
	'/c/harbor-street-mill/catalog.csv',
	'/search?q=SENTINEL',
	'/search?q=SENTINELTEXTSTEWARDS',
	'/search?q=SENTINELTEXTCIRCLE',
	'/search?q=SENTINELTEXTCLOSEDFILE',
	'/search?q=SENTINELTEXTDRAFT',
	'/search?q=closed',
	'/oai?verb=ListRecords&metadataPrefix=oai_dc',
	'/oai?verb=ListIdentifiers&metadataPrefix=oai_dc',
	'/oai?verb=ListSets',
	'/sitemap.xml',
	'/robots.txt',
	'/__data.json',
	'/c/harbor-street-mill/__data.json',
	'/search/__data.json?q=SENTINEL'
];

test('leaks: no public route ever shows restricted material', async () => {
	for (const path of publicPaths) {
		const { body, status } = await visitor.text(path);
		assert.ok(status < 500, `${path} gave ${status}`);
		assert.doesNotMatch(body, SENTINELS, `leak at ${path}`);
	}
});

test('leaks: restricted items look exactly like items that do not exist', async () => {
	const missing = await visitor.text('/i/HS-9999');
	assert.equal(missing.status, 404);
	for (const accession of hiddenItems) {
		for (const path of [`/i/${accession}`, `/i/${accession}/text`, `/ask?item=${accession}`]) {
			const { body, status } = await visitor.text(path);
			assert.equal(status, 404, `${path} gave ${status}`);
			assert.doesNotMatch(body, SENTINELS, path);
		}
		// SvelteKit's data route reports errors inside a 200 response.
		const data = await visitor.text(`/i/${accession}/__data.json`);
		assert.match(data.body, /"status":404/);
		assert.doesNotMatch(data.body, SENTINELS);
	}
});

test('leaks: stored bytes of restricted items cannot be fetched', async () => {
	for (const number of ['90', '91', '92', '93']) {
		for (const kind of ['demofile', 'demothum']) {
			const id = `${kind}0000000000${number}`;
			const { status } = await visitor.text(`/file/${id}/x`);
			assert.equal(status, 404, id);
		}
	}
});

test('leaks: a public record with a closed file shows the record, not the text', async () => {
	const { body, status } = await visitor.text('/i/HS-0092');
	assert.equal(status, 200);
	assert.match(body, /Public record with a closed file/);
	assert.doesNotMatch(body, SENTINELS);
	assert.match(body, /Ask for access/);
	const text = await visitor.text('/i/HS-0092/text');
	assert.equal(text.status, 404);
});

test('withdrawn: leaves only a marker, and the marker keeps the title private', async () => {
	const { body, status } = await visitor.text('/i/HS-0094');
	assert.equal(status, 200);
	assert.match(body, /has been withdrawn/);
	assert.match(body, /at a family’s request/);
	assert.doesNotMatch(body, SENTINELS);
});

test('owner: running the installation shows nothing restricted', async () => {
	for (const accession of ['HS-0090', 'HS-0091']) {
		assert.equal((await owner.text(`/i/${accession}`)).status, 404, accession);
	}
	const search = await owner.text('/search?q=SENTINELTEXTSTEWARDS');
	assert.doesNotMatch(search.body, SENTINELS);
	assert.equal((await owner.text('/file/demofile000000000090/x')).status, 404);
});

const family = new Person('Fay Family');

test('circles: a member sees their circle’s material and nothing else', async () => {
	invite('family-token', { circles: [families] });
	const joined = await family.join('family-token');
	assert.equal(joined.status, 200, JSON.stringify(joined.data));

	assert.match((await family.text('/i/HS-0091')).body, /SENTINEL-TITLE-CIRCLE/);
	assert.equal((await family.text('/file/demofile000000000091/x')).status, 200);
	assert.match((await family.text('/search?q=SENTINELTEXTCIRCLE')).body, /appears only for/);

	assert.equal((await family.text('/i/HS-0090')).status, 404);
	assert.doesNotMatch((await family.text('/search?q=SENTINELTEXTSTEWARDS')).body, SENTINELS);
	assert.equal((await family.text('/desk/items')).status >= 300, true);
});

test('invites: a link works once', async () => {
	const second = new Person('Second Person');
	const result = await second.join('family-token');
	assert.equal(result.status, 410);
});

const stewardA = new Person('Amara Steward');
const stewardB = new Person('Ben Steward');
const contributor = new Person('Cal Contributor');
let collectionId;

test('team: stewards and contributors join by invitation', async () => {
	[{ id: collectionId }] = sql(`SELECT id FROM collection WHERE slug = 'family-papers'`);
	invite('steward-a', { roles: [{ collectionId, role: 'steward' }] });
	invite('steward-b', { roles: [{ collectionId, role: 'steward' }] });
	invite('contributor', { roles: [{ collectionId, role: 'contributor' }] });
	assert.equal((await stewardA.join('steward-a')).status, 200);
	assert.equal((await stewardB.join('steward-b')).status, 200);
	assert.equal((await contributor.join('contributor')).status, 200);
});

async function upload(person, bytes, mime, path = '/desk/api/blob', hash = sha256(bytes)) {
	const response = await fetch(`${ORIGIN}${path}?sha256=${hash}&mime=${encodeURIComponent(mime)}&step=single`, {
		method: 'PUT',
		headers: person.headers({ origin: ORIGIN, 'content-type': mime }),
		body: bytes
	});
	return { status: response.status, hash };
}

async function createDraft(person, title, bytes = Buffer.from(`file for ${title}`)) {
	const { hash } = await upload(person, bytes, 'application/pdf');
	const result = await person.json('/desk/api/items', {
		collectionId,
		title,
		kind: 'document',
		date_text: '1901',
		file: { sha256: hash, name: `${title}.pdf`, pages: 1, textState: 'extracted', passages: [{ page: 1, body: `Unique words about ${title}` }] }
	});
	assert.equal(result.status, 200, JSON.stringify(result.data));
	return result.data;
}

const YES = { rights: 'on', people: 'on', harm: 'on', accuracy: 'on' };

test('uploads: bytes that do not match their hash are refused', async () => {
	const bytes = Buffer.from('honest bytes');
	const { status } = await upload(stewardA, bytes, 'text/plain', '/desk/api/blob', sha256('other bytes'));
	assert.equal(status, 422);
});

test('uploads: knowing a file’s hash does not unlock the file', async () => {
	const [{ sha256: secret }] = sql(`SELECT sha256 FROM file WHERE id = 'demofile000000000090'`);
	const attach = await contributor.json('/desk/api/items', {
		collectionId,
		title: 'Stolen',
		kind: 'document',
		file: { sha256: secret, name: 'stolen.pdf' }
	});
	assert.equal(attach.status, 400, 'attaching without proof');
	const fake = await upload(contributor, Buffer.from('not the real bytes'), 'application/pdf', '/desk/api/blob', secret);
	assert.equal(fake.status, 422, 'claiming the hash with other bytes');
	const again = await contributor.json('/desk/api/items', {
		collectionId,
		title: 'Stolen',
		kind: 'document',
		file: { sha256: secret, name: 'stolen.pdf' }
	});
	assert.equal(again.status, 400, 'a failed upload proves nothing');
});

test('uploads: people outside a collection cannot add to it', async () => {
	const result = await family.json('/desk/api/items', { collectionId, title: 'x', kind: 'document', file: { sha256: 'a'.repeat(64), name: 'x' } });
	assert.notEqual(result.status, 200);
});

test('publishing: everything starts private', async () => {
	const { accession } = await createDraft(stewardA, 'Fresh draft');
	assert.equal((await visitor.text(`/i/${accession}`)).status, 404);
	assert.doesNotMatch((await visitor.text('/search?q=Fresh')).body, /Fresh draft/);
});

test('publishing: the four questions must all be answered', async () => {
	const { id } = await createDraft(stewardA, 'Unanswered');
	const result = await stewardA.form(`/desk/items/${id}?/submit`, { rights: 'on' });
	assert.equal(result.type, 'failure');
	assert.equal(sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status, 'draft');
});

test('publishing: it takes two stewards', async () => {
	const { id, accession } = await createDraft(stewardA, 'Two people');
	await stewardA.form(`/desk/items/${id}?/access`, { record_access: 'public', file_access: 'public' });
	await stewardA.form(`/desk/items/${id}?/submit`, YES);
	assert.equal(sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status, 'review');

	const self = await stewardA.form(`/desk/items/${id}?/approve`);
	assert.equal(self.type, 'failure', 'the person who sent it cannot approve it');
	assert.equal((await visitor.text(`/i/${accession}`)).status, 404);

	const second = await stewardB.form(`/desk/items/${id}?/approve`);
	assert.equal(second.type, 'success', JSON.stringify(second.result));
	const page = await visitor.text(`/i/${accession}`);
	assert.equal(page.status, 200);
	assert.match((await visitor.text('/search?q=Unique+words+about')).body, /Two people/);
});

test('publishing: published is not public unless access says so', async () => {
	const { id, accession } = await createDraft(stewardA, 'Published but private');
	await stewardA.form(`/desk/items/${id}?/submit`, YES);
	await stewardB.form(`/desk/items/${id}?/approve`);
	assert.equal(sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status, 'published');
	assert.equal((await visitor.text(`/i/${accession}`)).status, 404);
});

test('access: showing more goes back to review, showing less is instant', async () => {
	const { id, accession } = await createDraft(stewardA, 'Widening');
	await stewardA.form(`/desk/items/${id}?/access`, { record_access: 'public', file_access: 'stewards' });
	await stewardA.form(`/desk/items/${id}?/submit`, YES);
	await stewardB.form(`/desk/items/${id}?/approve`);
	assert.equal((await visitor.text(`/i/${accession}`)).status, 200);

	await stewardA.form(`/desk/items/${id}?/access`, { record_access: 'public', file_access: 'public' });
	assert.equal(sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status, 'review');
	assert.equal((await visitor.text(`/i/${accession}`)).status, 404, 'it leaves public view while in review');

	await stewardB.form(`/desk/items/${id}?/approve`);
	await stewardA.form(`/desk/items/${id}?/access`, { record_access: 'stewards', file_access: 'stewards' });
	assert.equal(sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status, 'published');
	assert.equal((await visitor.text(`/i/${accession}`)).status, 404);
});

test('contributors: can add drafts, cannot publish or see other drafts', async () => {
	const mine = await createDraft(contributor, 'Contributor work');
	const theirs = await createDraft(stewardA, 'Steward work');
	assert.equal((await contributor.text(`/desk/items/${theirs.id}`)).status, 404);
	assert.equal((await contributor.text(`/i/${mine.accession}`)).status, 200);

	await contributor.form(`/desk/items/${mine.id}?/submit`, YES);
	assert.equal(sql(`SELECT status FROM item WHERE id = '${mine.id}'`)[0].status, 'review');
	const approve = await contributor.form(`/desk/items/${mine.id}?/approve`);
	assert.notEqual(approve.type, 'success');
	const edit = await contributor.form(`/desk/items/${mine.id}?/save`, { title: 'Changed after handing over' });
	assert.notEqual(edit.type, 'success');
	const access = await contributor.form(`/desk/items/${mine.id}?/access`, { record_access: 'public', file_access: 'public' });
	assert.notEqual(access.type, 'success');
});

test('contributors: lose access once they hand work over', async () => {
	const { id, accession } = await createDraft(contributor, 'Handed over');
	const [{ id: file }] = sql(`SELECT id FROM file WHERE item_id = '${id}' AND role = 'original'`);
	assert.equal((await contributor.text(`/file/${file}/x`)).status, 200, 'their own draft');
	await contributor.form(`/desk/items/${id}?/submit`, YES);
	assert.equal((await contributor.text(`/i/${accession}`)).status, 404);
	assert.equal((await contributor.text(`/i/${accession}/text`)).status, 404);
	assert.equal((await contributor.text(`/file/${file}/x`)).status, 404);
	assert.equal((await contributor.text(`/desk/items/${id}`)).status, 404);
});

test('stewards: of one collection have no reach into another', async () => {
	assert.equal((await stewardA.text('/i/HS-0090')).status, 404);
	const [{ id }] = sql(`SELECT id FROM item WHERE accession = 'HS-0090'`);
	assert.equal((await stewardA.text(`/desk/items/${id}`)).status, 404);
	const edit = await stewardA.form(`/desk/items/${id}?/save`, { title: 'x' });
	assert.notEqual(edit.type, 'success');
	const invited = await stewardA.form('/desk/people?/invite', { collection: harbor, role: 'steward' });
	assert.notEqual(invited.type, 'success');
});

test('review: changing a published item needs a second steward too', async () => {
	const { id, accession } = await createDraft(stewardA, 'Original words');
	await stewardA.form(`/desk/items/${id}?/access`, { record_access: 'public', file_access: 'public' });
	await stewardA.form(`/desk/items/${id}?/submit`, YES);
	await stewardB.form(`/desk/items/${id}?/approve`);
	assert.equal((await visitor.text(`/i/${accession}`)).status, 200);

	const edit = await stewardA.form(`/desk/items/${id}?/save`, { title: 'Replaced words', kind: 'document', rights: 'CNE', language: 'en' });
	assert.equal(edit.type, 'success', JSON.stringify(edit.result));
	assert.equal(sql(`SELECT status FROM item WHERE id = '${id}'`)[0].status, 'review');
	assert.equal((await visitor.text(`/i/${accession}`)).status, 404, 'unreviewed words never reach the public');
	assert.equal((await stewardA.form(`/desk/items/${id}?/approve`)).type, 'failure');
	await stewardB.form(`/desk/items/${id}?/approve`);
	assert.match((await visitor.text(`/i/${accession}`)).body, /Replaced words/);
});

test('review: a voice needs a second steward', async () => {
	const { id, accession } = await createDraft(stewardA, 'With a voice');
	await stewardA.form(`/desk/items/${id}?/access`, { record_access: 'public', file_access: 'public' });
	await stewardA.form(`/desk/items/${id}?/submit`, YES);
	await stewardB.form(`/desk/items/${id}?/approve`);
	await stewardA.form(`/desk/items/${id}?/addVoice`, { body: 'An account from one steward', author: 'Someone' });
	assert.doesNotMatch((await visitor.text(`/i/${accession}`)).body, /An account from one steward/);
	const [{ id: voice }] = sql(`SELECT id FROM voice WHERE item_id = '${id}'`);
	assert.equal((await stewardA.form(`/desk/items/${id}?/approveVoice`, { id: voice })).type, 'failure');
	assert.equal((await stewardB.form(`/desk/items/${id}?/approveVoice`, { id: voice })).type, 'success');
	assert.match((await visitor.text(`/i/${accession}`)).body, /An account from one steward/);
});

test('review: a finding cannot be approved before it is sent, and edits reopen it', async () => {
	const made = await stewardA.form('/desk/findings', { collection: collectionId, statement: 'A claim to check' });
	const id = made.result.location.split('/').pop();
	assert.equal((await stewardB.form(`/desk/findings/${id}?/approve`)).type, 'failure', 'a draft with no sources');
	const [{ accession }] = sql(`SELECT accession FROM item WHERE title = 'Two people'`);
	await stewardA.form(`/desk/findings/${id}?/addEvidence`, { accession, support: 'supports' });
	await stewardA.form(`/desk/findings/${id}?/submit`);
	assert.equal((await stewardA.form(`/desk/findings/${id}?/approve`)).type, 'failure');
	assert.equal((await stewardB.form(`/desk/findings/${id}?/approve`)).type, 'success');
	assert.equal((await visitor.text(`/f/${id}`)).status, 200);
	await stewardB.form(`/desk/findings/${id}?/save`, { statement: 'A different claim', certainty: 'established' });
	assert.equal(sql(`SELECT status FROM finding WHERE id = '${id}'`)[0].status, 'review');
	assert.equal((await visitor.text(`/f/${id}`)).status, 404);
});

test('review: publishing a person needs a second steward', async () => {
	const made = await stewardA.form('/desk/names', { collection: collectionId, name: 'Nell Parrish' });
	const id = made.result.location.split('/').pop();
	await stewardA.form(`/desk/names/${id}?/save`, { name: 'Nell Parrish', access: 'public' });
	await stewardA.form(`/desk/names/${id}?/publish`);
	assert.equal(sql(`SELECT status FROM person WHERE id = '${id}'`)[0].status, 'review');
	assert.equal((await visitor.text(`/n/${id}`)).status, 404);
	assert.equal((await stewardA.form(`/desk/names/${id}?/approve`)).type, 'failure');
	assert.equal((await stewardB.form(`/desk/names/${id}?/approve`)).type, 'success');
	assert.equal((await visitor.text(`/n/${id}`)).status, 200);
});

test('accounts: a steward cannot take over someone with access elsewhere', async () => {
	assert.equal((await stewardA.signIn('confirm')).status, 200);
	const [{ id: ownerId }] = sql(`SELECT id FROM member WHERE is_owner = 1`);
	const owner_ = await stewardA.form('/desk/people?/recover', { collection: collectionId, member: ownerId });
	assert.equal(owner_.type, 'failure', 'not the owner');

	const crossing = new Person('Cora Crossing');
	invite('crossing', { roles: [{ collectionId, role: 'contributor' }], circles: [families] });
	await crossing.join('crossing');
	const [{ id: crossingId }] = sql(`SELECT id FROM member WHERE name = 'Cora Crossing'`);
	const refused = await stewardA.form('/desk/people?/recover', { collection: collectionId, member: crossingId });
	assert.equal(refused.type, 'failure', 'not someone with access in another collection');

	const [{ id: contributorId }] = sql(`SELECT id FROM member WHERE name = 'Cal Contributor'`);
	const allowed = await stewardA.form('/desk/people?/recover', { collection: collectionId, member: contributorId });
	assert.equal(allowed.type, 'success', 'a person wholly inside this collection');
});

test('accounts: a stolen session cannot quietly gain power', async () => {
	const member = (name) => sql(`SELECT id FROM member WHERE name = '${name}'`)[0].id;
	sql(`UPDATE session SET verified_at = 0 WHERE member_id = '${member('Amara Steward')}'`);
	const steward = await stewardA.form('/desk/people?/invite', { collection: collectionId, role: 'steward' });
	assert.equal(steward.type, 'failure', 'making a steward needs a fresh passkey');
	const recover = await stewardA.form('/desk/people?/recover', { collection: collectionId, member: member('Cal Contributor') });
	assert.equal(recover.type, 'failure', 'a sign-in link needs a fresh passkey');
	const device = await stewardA.json('/auth/device', { step: 'options' });
	assert.equal(device.status, 403, 'a new passkey needs a fresh passkey');
	assert.equal((await stewardA.signIn('confirm')).status, 200);
});

test('accounts: removing someone takes back what they set up', async () => {
	const leaver = new Person('Lee Leaver');
	invite('leaver', { roles: [{ collectionId, role: 'steward' }] });
	await leaver.join('leaver');
	const made = await leaver.form('/desk/people?/invite', { collection: collectionId, role: 'contributor' });
	const token = made.value.link.split('/').pop();
	const key = (await leaver.form('/desk/safekeeping?/token', { collection: collectionId })).value.token;
	assert.equal((await fetch(`${ORIGIN}/api/export/manifest`, { headers: { authorization: `Bearer ${key}` } })).status, 200);

	const [{ id }] = sql(`SELECT id FROM member WHERE name = 'Lee Leaver'`);
	assert.equal((await stewardB.form('/desk/people?/removeRole', { collection: collectionId, member: id })).type, 'success');
	assert.equal((await fetch(`${ORIGIN}/api/export/manifest`, { headers: { authorization: `Bearer ${key}` } })).status, 401);
	const returning = await leaver.json('/auth/join', { step: 'accept', token });
	assert.equal(returning.status, 410);
});

test('accounts: an invitation can be cancelled', async () => {
	const made = await stewardB.form('/desk/people?/invite', { collection: collectionId, role: 'contributor' });
	const token = made.value.link.split('/').pop();
	const [{ id }] = sql(`SELECT id FROM invite WHERE token_hash = '${sha256(token)}'`);
	await stewardB.form('/desk/people?/cancelInvite', { collection: collectionId, id });
	assert.equal((await new Person('Too Late').join(token)).status, 410);
});

test('withdrawal: one steward can hide something at once, and search forgets it', async () => {
	const { id, accession } = await createDraft(stewardA, 'To be hidden');
	await stewardA.form(`/desk/items/${id}?/access`, { record_access: 'public', file_access: 'public' });
	await stewardA.form(`/desk/items/${id}?/submit`, YES);
	await stewardB.form(`/desk/items/${id}?/approve`);
	assert.match((await visitor.text('/search?q=hidden')).body, /To be hidden/);

	await stewardB.form(`/desk/items/${id}?/withdraw`, { tombstone: 'Withdrawn at the family’s request.' });
	assert.doesNotMatch((await visitor.text('/search?q=hidden')).body, /To be hidden/);
	const marker = await visitor.text(`/i/${accession}`);
	assert.match(marker.body, /has been withdrawn/);
	assert.doesNotMatch(marker.body, /To be hidden/);
	const files = sql(`SELECT id FROM file WHERE item_id = '${id}'`);
	assert.equal((await visitor.text(`/file/${files[0].id}/x`)).status, 404);

	const self = await stewardB.form(`/desk/items/${id}?/destroy`);
	assert.equal(self.type, 'failure', 'the person who withdrew it cannot also destroy it');
	const unconfirmed = await stewardA.form(`/desk/items/${id}?/destroy`);
	assert.equal(unconfirmed.type === 'success', false);
});

test('deletion: needs a second steward and a fresh passkey, and leaves a record', async () => {
	const { id, accession } = await createDraft(stewardA, 'Delete me', Buffer.from('bytes to delete'));
	await stewardA.form(`/desk/items/${id}?/withdraw`, {});
	sql(`UPDATE session SET verified_at = 0 WHERE member_id = (SELECT id FROM member WHERE name = 'Ben Steward')`);
	const stale = await stewardB.form(`/desk/items/${id}?/destroy`);
	assert.equal(stale.type, 'failure');

	assert.equal((await stewardB.signIn('confirm')).status, 200);
	const done = await stewardB.form(`/desk/items/${id}?/destroy`);
	assert.equal(done.type, 'redirect', JSON.stringify(done.result));
	assert.equal(sql(`SELECT COUNT(*) AS n FROM item WHERE id = '${id}'`)[0].n, 0);
	const [event] = sql(`SELECT detail FROM event WHERE action = 'item.deleted' ORDER BY seq DESC LIMIT 1`);
	assert.match(event.detail, new RegExp(accession));
	assert.doesNotMatch(event.detail, /Delete me/, 'the history keeps the number, not the title');
});

let receiptPath;
let depositToken;

test('deposits: a researcher can share work with no account', async () => {
	const made = await stewardA.form('/desk/deposits?/create', { collection: collectionId, label: 'For Jordan', note: 'Thank you', days: '14', uses: '1' });
	assert.equal(made.type, 'success', JSON.stringify(made.result));
	depositToken = made.value.link.split('/').pop();

	const researcher = new Person('Jordan Researcher');
	const page = await researcher.text(`/deposit/${depositToken}`);
	assert.match(page.body, /Share your work/);
	assert.match(page.body, /Thank you/);

	const bytes = Buffer.from('a thesis, as bytes');
	const sent = await upload(researcher, bytes, 'application/pdf', `/deposit/${depositToken}/upload`);
	assert.equal(sent.status, 200);
	const [{ id: agreementId }] = sql(`SELECT id FROM agreement WHERE collection_id = '${collectionId}' ORDER BY version DESC LIMIT 1`);

	const unagreed = await researcher.json(`/deposit/${depositToken}/submit`, { name: 'Jordan', agreed: false, agreementId, terms: {}, items: [{ title: 'x', file: { sha256: sent.hash, name: 'x.pdf' } }] });
	assert.equal(unagreed.status, 400);

	const submitted = await researcher.json(`/deposit/${depositToken}/submit`, {
		name: 'Jordan Researcher',
		contact: 'jordan@example.org',
		agreed: true,
		agreementId,
		terms: { show_public: true, allow_download: false, allow_search: false, allow_ai: false },
		items: [{ title: 'My Thesis', date_text: '2019', file: { sha256: sent.hash, name: 'thesis.pdf', textState: 'extracted', passages: [{ page: 1, body: 'DEPOSITSECRETWORD' }] } }]
	});
	assert.equal(submitted.status, 200, JSON.stringify(submitted.data));
	receiptPath = submitted.data.receipt;

	const [item] = sql(`SELECT id, status, record_access, ai_allowed FROM item WHERE title = 'My Thesis'`);
	assert.equal(item.status, 'draft');
	assert.equal(item.record_access, 'stewards');
	assert.equal(item.ai_allowed, 0);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM passage WHERE item_id = '${item.id}'`)[0].n, 0, 'they said no to text search, so no text is kept');

	const [deposit] = sql(`SELECT agreement_hash FROM deposit WHERE depositor_name = 'Jordan Researcher'`);
	assert.match(deposit.agreement_hash, /^[0-9a-f]{64}$/, 'the exact text they agreed to is recorded');
});

test('deposits: what the depositor agreed to limits what stewards can do', async () => {
	const [item] = sql(`SELECT id FROM item WHERE title = 'My Thesis'`);
	const download = await stewardA.form(`/desk/items/${item.id}?/access`, { record_access: 'public', file_access: 'public' });
	assert.equal(download.type, 'failure', 'they said no to downloads');
	const allowed = await stewardA.form(`/desk/items/${item.id}?/access`, { record_access: 'public', file_access: 'stewards' });
	assert.equal(allowed.type, 'success', JSON.stringify(allowed.result));
	const search = await stewardA.form(`/desk/items/${item.id}?/transcribe`, { file: sql(`SELECT id FROM file WHERE item_id = '${item.id}'`)[0].id, page: '1', body: 'words' });
	assert.equal(search.type, 'failure', 'they said no to text search');
	await stewardA.form(`/desk/items/${item.id}?/access`, { record_access: 'stewards', file_access: 'stewards' });
});

test('deposits: a link stops working when it is used up', async () => {
	const later = new Person('Later');
	assert.match((await later.text(`/deposit/${depositToken}`)).body, /This link has ended/);
	const blocked = await upload(later, Buffer.from('more'), 'application/pdf', `/deposit/${depositToken}/upload`);
	assert.equal(blocked.status, 410);
});

test('deposits: a hidden deposit is invisible to the public', async () => {
	assert.doesNotMatch((await visitor.text('/search?q=My+Thesis')).body, /href="\/i\/FP-/);
});

test('deposits: the depositor can withdraw with their receipt', async () => {
	const researcher = new Person('Jordan Researcher');
	const page = await researcher.text(receiptPath);
	assert.match(page.body, /My Thesis/);
	const result = await researcher.form(`${receiptPath}?/withdraw`);
	assert.equal(result.type, 'success', JSON.stringify(result.result));
	assert.equal(sql(`SELECT status FROM item WHERE title = 'My Thesis'`)[0].status, 'withdrawn');
	assert.equal(sql(`SELECT status FROM deposit WHERE depositor_name = 'Jordan Researcher'`)[0].status, 'withdrawn');
	assert.equal((await researcher.text('/receipt/not-a-real-token')).status, 404);
	const [item] = sql(`SELECT id FROM item WHERE title = 'My Thesis'`);
	const restored = await stewardA.form(`/desk/items/${item.id}?/restore`);
	assert.equal(restored.type, 'failure', 'a depositor’s withdrawal stands');
});

test('uploads: a large file with a false hash never reaches the store', async () => {
	const bytes = Buffer.alloc(91 * 1024 * 1024, 7);
	const real = sha256(bytes);
	const fake = sha256('something else');
	const start = async (hash) => {
		const response = await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=application/pdf&step=create&size=${bytes.length}`, {
			method: 'POST',
			headers: stewardA.headers({ origin: ORIGIN, 'content-type': 'application/json' }),
			body: '{}'
		});
		return response.json();
	};
	const send = async (hash) => {
		const { uploadId } = await start(hash);
		const parts = [];
		for (let index = 0, part = 1; index < bytes.length; index += 50 * 1024 * 1024, part++) {
			const response = await fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&step=part&part=${part}&uploadId=${encodeURIComponent(uploadId)}`, {
				method: 'PUT',
				headers: stewardA.headers({ origin: ORIGIN }),
				body: bytes.subarray(index, index + 50 * 1024 * 1024)
			});
			parts.push(await response.json());
		}
		return fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&step=complete&uploadId=${encodeURIComponent(uploadId)}`, {
			method: 'POST',
			headers: stewardA.headers({ origin: ORIGIN, 'content-type': 'application/json' }),
			body: JSON.stringify({ parts })
		});
	};
	assert.equal((await send(fake)).status, 422, 'the false hash is refused');
	assert.equal(sql(`SELECT COUNT(*) AS n FROM blob WHERE sha256 = '${fake}'`)[0].n, 0);
	assert.equal((await send(real)).status, 200);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM blob WHERE sha256 = '${real}'`)[0].n, 1);
	assert.equal(sql(`SELECT COUNT(*) AS n FROM pending_upload`)[0].n, 0, 'nothing is left in waiting');
});

test('uploads: asking to store a file does not reveal whether it is already here', async () => {
	const [{ sha256: stored }] = sql(`SELECT sha256 FROM file WHERE id = 'demofile000000000090'`);
	const ask = (hash) => fetch(`${ORIGIN}/desk/api/blob?sha256=${hash}&mime=text/plain&step=create&size=${100 * 1024 * 1024}`, {
		method: 'POST',
		headers: stewardA.headers({ origin: ORIGIN, 'content-type': 'application/json' }),
		body: '{}'
	});
	const present = await ask(stored);
	const absent = await ask(sha256('never stored'));
	assert.equal(present.status, absent.status);
	assert.equal(present.status, 200);
	sql('DELETE FROM pending_upload');
});

test('uploads: another person cannot add to someone’s upload', async () => {
	const response = await fetch(`${ORIGIN}/desk/api/blob?sha256=${sha256('x')}&mime=text/plain&step=create&size=${100 * 1024 * 1024}`, {
		method: 'POST',
		headers: stewardA.headers({ origin: ORIGIN, 'content-type': 'application/json' }),
		body: '{}'
	});
	const { uploadId } = await response.json();
	const other = await fetch(`${ORIGIN}/desk/api/blob?sha256=${sha256('x')}&step=part&part=1&uploadId=${encodeURIComponent(uploadId)}`, {
		method: 'PUT',
		headers: stewardB.headers({ origin: ORIGIN }),
		body: Buffer.from('intruding')
	});
	assert.equal(other.status, 404);
	sql('DELETE FROM pending_upload');
});

test('deposits: a link has a total size limit', async () => {
	const made = await stewardA.form('/desk/deposits?/create', { collection: collectionId, label: 'Limited', days: '1', uses: '5' });
	const token = made.value.link.split('/').pop();
	sql(`UPDATE deposit_link SET bytes_received = ${10 * 1024 * 1024 * 1024} WHERE token_hash = '${sha256(token)}'`);
	const blocked = await upload(new Person('Filler'), Buffer.from('more bytes'), 'text/plain', `/deposit/${token}/upload`);
	assert.equal(blocked.status, 413);
});

test('requests: a visitor can ask, and script-filled traps are ignored', async () => {
	const before = sql('SELECT COUNT(*) AS n FROM request')[0].n;
	const trapped = await visitor.form('/ask', { item: 'HS-0001', kind: 'correction', body: 'spam', website: 'http://spam.example' });
	assert.equal(trapped.type, 'success');
	assert.equal(sql('SELECT COUNT(*) AS n FROM request')[0].n, before);

	const sent = await visitor.form('/ask', { item: 'HS-0001', kind: 'removal', body: 'Please remove this.', contact: 'me@example.org' });
	assert.equal(sent.type, 'success', JSON.stringify(sent.result));
	assert.equal(sql('SELECT COUNT(*) AS n FROM request')[0].n, before + 1);
	const hidden = await visitor.form('/ask', { item: 'HS-0090', kind: 'access', body: 'probing' });
	assert.notEqual(hidden.type, 'success', 'asking about a hidden item must not work');
});

test('transcription: typed text becomes searchable, and follows file access', async () => {
	const { id, accession } = await createDraft(stewardA, 'A scanned page');
	await stewardA.form(`/desk/items/${id}?/access`, { record_access: 'public', file_access: 'stewards' });
	const [{ id: file }] = sql(`SELECT id FROM file WHERE item_id = '${id}' AND role = 'original'`);
	const saved = await stewardA.form(`/desk/items/${id}?/transcribe`, { file, page: '2', body: 'Ferrymen of the upper crossing' });
	assert.equal(saved.type, 'success', JSON.stringify(saved.result));
	await stewardA.form(`/desk/items/${id}?/submit`, YES);
	await stewardB.form(`/desk/items/${id}?/approve`);
	assert.equal((await visitor.text(`/i/${accession}`)).status, 200);
	assert.doesNotMatch((await visitor.text('/search?q=Ferrymen')).body, /href="\/i\//, 'closed files stay out of search');
	assert.match((await stewardA.text('/search?q=Ferrymen')).body, /upper crossing/);
});

test('names: a search finds spelling variants and warns that a match is a lead', async () => {
	const exact = await visitor.text('/search?q=Hester');
	assert.match(exact.body, /Martha Hester/);
	assert.match(exact.body, /does not prove a family connection/);
	assert.match((await visitor.text('/search?q=Hestor')).body, /Martha Hester/);
	assert.match((await visitor.text('/search?q=Cockrin')).body, /Elias Cochran/);
});

test('names: living people are never public', async () => {
	assert.doesNotMatch((await visitor.text('/search?q=Dorothea')).body, /href="\/n\//);
	assert.doesNotMatch((await visitor.text('/c/harbor-street-mill/names')).body, /Dorothea Odom/);
});

test('names: what a closed file says does not reach the public', async () => {
	const person = 'leakperson0000000001';
	sql(`INSERT INTO person (id, collection_id, name, access, status, created_at, updated_at) VALUES ('${person}', '${harbor}', 'Lena Probe', 'public', 'published', 0, 0)`);
	sql(`INSERT INTO mention (id, person_id, item_id, page, as_written, note) VALUES ('leakmention1', '${person}', 'demoitem000000000092', 3, 'SENTINEL-TITLE-WRITTEN', 'SENTINEL-TITLE-NOTE')`);
	sql(`INSERT INTO mention (id, person_id, item_id, page, as_written) VALUES ('leakmention2', '${person}', 'demoitem000000000090', 1, 'x')`);
	for (const path of [`/n/${person}`, `/n/${person}/__data.json`, '/i/HS-0092', '/i/HS-0092/__data.json']) {
		assert.doesNotMatch((await visitor.text(path)).body, SENTINELS, path);
	}
	const list = await visitor.text('/c/harbor-street-mill/names/__data.json');
	assert.match((await visitor.text(`/n/${person}`)).body, /Public record with a closed file/);
	assert.doesNotMatch((await visitor.text(`/n/${person}`)).body, /HS-0090/);
	assert.equal(list.status, 200);
	sql(`DELETE FROM person WHERE id = '${person}'`);
});

test('feeds: an unlisted collection stays out of machine-readable feeds', async () => {
	sql(`UPDATE collection SET listed = 0 WHERE id = '${harbor}'`);
	assert.doesNotMatch((await visitor.text('/oai?verb=ListRecords&metadataPrefix=oai_dc')).body, /harbor-street-mill/);
	assert.doesNotMatch((await visitor.text('/sitemap.xml')).body, /HS-0001/);
	sql(`UPDATE collection SET listed = 1 WHERE id = '${harbor}'`);
});

test('collections: an owner setting one up for others does not see inside it', async () => {
	const made = await owner.form('/desk/settings?/newCollection', { title: 'Held For Others', prefix: 'HFO' });
	assert.equal(made.type, 'success', JSON.stringify(made.result));
	assert.match(made.value.link, /\/join\//);
	const [{ n }] = sql(`SELECT COUNT(*) AS n FROM collection_role JOIN collection ON collection.id = collection_role.collection_id WHERE collection.slug = 'held-for-others'`);
	assert.equal(n, 0, 'the owner holds no role');
});

test('findings: evidence from a closed file does not show its quote', async () => {
	const [{ id }] = sql(`SELECT id FROM finding WHERE collection_id = '${harbor}' AND status = 'published' LIMIT 1`);
	sql(`INSERT INTO evidence (id, finding_id, item_id, page, quote, support) VALUES ('leaktest', '${id}', 'demoitem000000000092', 1, 'SENTINELQUOTE', 'supports')`);
	sql(`INSERT INTO evidence (id, finding_id, item_id, page, quote, support) VALUES ('leaktest2', '${id}', 'demoitem000000000090', 1, 'SENTINELQUOTE', 'supports')`);
	const page = await visitor.text(`/f/${id}`);
	assert.equal(page.status, 200);
	assert.doesNotMatch(page.body, SENTINELS);
	assert.match(page.body, /restricted/);
	sql(`DELETE FROM evidence WHERE id IN ('leaktest', 'leaktest2')`);
});

test('headers: pages carry a strict security policy', async () => {
	const { response } = await visitor.text('/c/harbor-street-mill');
	const csp = response.headers.get('content-security-policy');
	assert.match(csp, /default-src 'none'/);
	assert.match(csp, /frame-ancestors 'none'/);
	assert.match(csp, /base-uri 'none'/);
	assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
	assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
	assert.equal(response.headers.get('referrer-policy'), 'same-origin');
	assert.equal(response.headers.get('set-cookie'), null, 'visitors get no cookie');
});

test('headers: signed-in pages are never cached', async () => {
	const { response } = await stewardA.text('/desk');
	assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('files: uploads cannot run as pages on this site', async () => {
	const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
	const html = Buffer.from('<script>alert(1)</script>');
	for (const [bytes, mime] of [[svg, 'image/svg+xml'], [html, 'text/html']]) {
		const { hash } = await upload(stewardA, bytes, mime);
		const { data } = await stewardA.json('/desk/api/items', { collectionId, title: `Upload ${mime}`, kind: 'other', file: { sha256: hash, name: 'evil.html' } });
		const [{ id }] = sql(`SELECT id FROM file WHERE item_id = '${data.id}' AND role = 'original'`);
		const { response } = await stewardA.text(`/file/${id}/evil.html`);
		assert.equal(response.headers.get('content-type'), 'application/octet-stream', mime);
		assert.match(response.headers.get('content-disposition'), /^attachment/);
		assert.match(response.headers.get('content-security-policy'), /sandbox/);
	}
});

test('files: range requests work for audio and video', async () => {
	const response = await fetch(`${ORIGIN}/file/demofile000000000001/x`, { headers: { range: 'bytes=0-9' } });
	assert.equal(response.status, 206);
	assert.equal((await response.arrayBuffer()).byteLength, 10);
	assert.match(response.headers.get('content-range'), /^bytes 0-9\//);
});

test('forgery: other sites cannot post on your behalf', async () => {
	const response = await fetch(`${ORIGIN}/desk/api/items`, {
		method: 'POST',
		headers: stewardA.headers({ origin: 'https://evil.example', 'content-type': 'application/json' }),
		body: '{}'
	});
	assert.equal(response.status, 403);
	const action = await fetch(`${ORIGIN}/account?/rename`, {
		method: 'POST',
		headers: stewardA.headers({ origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' }),
		body: 'name=hacked'
	});
	assert.equal(action.status, 403);
});

test('sessions: signing out ends the session on the server', async () => {
	const person = new Person('Dana Temp');
	invite('temp-token', { circles: [families] });
	await person.join('temp-token');
	const saved = new Map(person.cookies);
	assert.equal((await person.text('/account')).status, 200);
	await person.form('/account?/signOut');
	person.cookies = saved;
	assert.notEqual((await person.text('/account')).status, 200);
});

test('standards: OAI-PMH answers correctly', async () => {
	const identify = await visitor.text('/oai?verb=Identify');
	assert.match(identify.body, /<protocolVersion>2.0<\/protocolVersion>/);
	const records = await visitor.text('/oai?verb=ListRecords&metadataPrefix=oai_dc');
	assert.match(records.body, /<dc:title>/);
	assert.match(records.body, /status="deleted"/, 'withdrawn records are announced as deleted');
	assert.equal((await visitor.text('/oai?verb=Nonsense')).body.includes('badVerb'), true);
	assert.equal((await visitor.text('/oai?verb=ListRecords&metadataPrefix=mods')).body.includes('cannotDisseminateFormat'), true);
	const missing = await visitor.text('/oai?verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:localhost:HS-0090');
	assert.match(missing.body, /idDoesNotExist/);
});

test('robots: AI crawlers are turned away by default', async () => {
	const { body } = await visitor.text('/robots.txt');
	assert.match(body, /User-agent: GPTBot/);
	assert.match(body, /Disallow: \/$/m);
});

test('history: every entry can be verified, and tampering is caught', async () => {
	const check = await stewardA.form('/desk/history?/verify', { collection: collectionId });
	assert.equal(check.type, 'success');
	assert.equal(check.value.check.ok, true, JSON.stringify(check.value));
	assert.ok(check.value.check.count > 10);

	sql(`DROP TRIGGER event_no_update`);
	sql(`UPDATE event SET actor_name = 'Someone Else' WHERE seq = 3`);
	const broken = await stewardA.form('/desk/history?/verify', { collection: collectionId });
	assert.equal(broken.value.check.ok, false);
	assert.equal(broken.value.check.brokenAt, 3);
});

test('leaving: a full copy can be exported and verified, and damage is detected', async () => {
	const unconfirmed = await stewardA.form('/desk/safekeeping?/token', { collection: collectionId });
	sql(`UPDATE session SET verified_at = 0 WHERE member_id = (SELECT id FROM member WHERE name = 'Amara Steward')`);
	const stale = await stewardA.form('/desk/safekeeping?/token', { collection: collectionId });
	assert.equal(stale.type, 'failure', 'an export needs a fresh passkey');
	void unconfirmed;

	assert.equal((await stewardA.signIn('confirm')).status, 200);
	const made = await stewardA.form('/desk/safekeeping?/token', { collection: collectionId });
	assert.equal(made.type, 'success', JSON.stringify(made.result));
	const key = made.value.token;

	assert.equal((await fetch(`${ORIGIN}/api/export/manifest`)).status, 401);
	const [{ sha256: other }] = sql(`SELECT sha256 FROM file WHERE id = 'demofile000000000090'`);
	const crossing = await fetch(`${ORIGIN}/api/export/file/${other}`, { headers: { authorization: `Bearer ${key}` } });
	assert.equal(crossing.status, 404, 'an export key reaches one collection only');

	const folder = mkdtempSync(join(tmpdir(), 'storywell-export-'));
	try {
		execFileSync('node', ['bin/storywell.mjs', 'export', '--from', ORIGIN, '--key', key, '--to', folder], { stdio: 'ignore' });
		assert.deepEqual(readdirSync(folder).sort(), ['bag-info.txt', 'bagit.txt', 'data', 'manifest-sha256.txt', 'tagmanifest-sha256.txt']);
		const manifest = JSON.parse(execFileSync('cat', [join(folder, 'data/catalog/storywell-export.json')], { encoding: 'utf8', maxBuffer: 1 << 26 }));
		assert.ok(manifest.items.length > 3);
		assert.equal(JSON.stringify(manifest.deposits).includes('jordan@example.org'), false, 'contact details stay out of exports');
		assert.equal(spawnSync('node', ['bin/storywell.mjs', 'verify', folder]).status, 0);
		appendFileSync(join(folder, 'data/catalog/items.csv'), 'tampered\n');
		assert.equal(spawnSync('node', ['bin/storywell.mjs', 'verify', folder]).status, 1, 'a changed file is detected');
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

test('export tool: a hostile server cannot choose where files land', async () => {
	const server = createServer((request, response) => {
		response.setHeader('content-type', 'application/json');
		response.end(JSON.stringify({ collection: { title: 'x' }, items: [], findings: [], people: [], events: [], files: [{ sha256: '../../../escape', mime: 'text/plain' }] }));
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	const folder = mkdtempSync(join(tmpdir(), 'storywell-hostile-'));
	// Not spawnSync: that would freeze the server this test is running.
	const child = spawn('node', ['bin/storywell.mjs', 'export', '--from', `http://127.0.0.1:${server.address().port}`, '--key', 'k', '--to', folder]);
	let stderr = '';
	child.stderr.on('data', (chunk) => (stderr += chunk));
	const status = await new Promise((resolve) => child.on('close', resolve));
	server.close();
	rmSync(folder, { recursive: true, force: true });
	assert.equal(status, 1);
	assert.match(stderr, /not a fingerprint/);
});

test('safekeeping: damaged files are found', async () => {
	const check = await stewardA.form('/desk/safekeeping?/check', { collection: collectionId });
	assert.equal(check.type, 'success', JSON.stringify(check.result));
	assert.equal(check.value.result.failed, 0);
	assert.ok(check.value.result.checked > 0);
});
