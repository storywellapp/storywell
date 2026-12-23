// Email alerts: how an email is written down, how it is handed to a mail server, and who is told what, once.
import assert from 'node:assert/strict';
import tls from 'node:tls';
import { test } from 'node:test';
import { connect } from '../server/sockets.mjs';
import { inWords, sendAlerts } from '../src/lib/server/alerts.ts';
import { sendLetter } from '../src/lib/server/mail.ts';
import { handOver, MailServerProblem, type Dial } from '../src/lib/server/smtp.ts';
import { asMessage, asText, cleanAddress, headerWords, sameComputer } from '../src/lib/shared/mail.ts';
import { database } from './support/d1.mjs';
import { certificate, mailCatcher } from './support/mail-catcher.mjs';

const dial = connect as unknown as Dial;
const letter = { subject: 'Älteste Mühle: 2 things are waiting', parts: ['First line\n.a line that starts with a dot', { label: 'Open the Queue', href: 'https://a.example/desk?c=1&tab=requests' }], foot: ['<b>not bold</b>'] };
const message = () => asMessage(letter, { from: 'archive@example.org', fromName: 'The "Old" Mill', to: 'sam@example.org', stop: 'https://a.example/alerts/stop?t=x' }, new Date(0), 'abc');
const mail = () => ({ from: 'archive@example.org', to: 'sam@example.org', message: message() });
const account = { username: 'archive', password: 'pässword' };

test('an address cannot carry anything else with it', () => {
	assert.equal(cleanAddress(' Sam.O-Neil+a@Example.ORG '), 'Sam.O-Neil+a@example.org');
	for (const bad of ['', 'sam', 'sam@home', 'a b@example.org', 'a@example.org\r\nRCPT TO:<b@example.org>', '<a@example.org>', 'a@example.org,b@example.org', '"a"@example.org']) assert.equal(cleanAddress(bad), null, bad);
	assert.deepEqual(['localhost', '127.0.0.1', '127.0.0.1.example.org', 'localhost.example.org', '10.0.0.1'].map(sameComputer), [true, true, false, false, false]);
	assert.equal(headerWords('One\r\nBcc: two@example.org'), 'One Bcc: two@example.org');
});

test('a mail server gets the whole email over a locked line, whichever way it locks', async (t) => {
	const keys = certificate();
	for (const lock of ['on', 'starttls'] as const) {
		const box = await mailCatcher({ lock, keys, ...account });
		const server = { host: 'localhost', port: box.port, lock, ...account };
		// A certificate that nobody vouches for could be anybody's, so nothing is said to it.
		await assert.rejects(handOver(server, mail(), dial), (problem: MailServerProblem) => /self-signed/.test(problem.answer));
		assert.ok(!box.heard.some((line: string) => line.startsWith('AUTH')));
		if (!('setDefaultCACertificates' in tls)) {
			await box.close();
			return t.skip('This Node cannot trust a certificate for one test');
		}
		const before = tls.getCACertificates('default');
		tls.setDefaultCACertificates([...before, keys.cert.toString()]);
		try {
			assert.match(await handOver(server, mail(), dial), /^250 2\.0\.0 kept/);
			await assert.rejects(handOver({ ...server, password: 'wrong' }, mail(), dial), (problem: MailServerProblem) => problem.step === 'sign_in' && /535/.test(problem.answer));
			box.ways = 'LOGIN';
			await handOver(server, mail(), dial);
		} finally {
			tls.setDefaultCACertificates(before);
			await box.close();
		}
		const [got, again] = box.take();
		assert.equal(got.locked, true);
		assert.equal(got.subject, letter.subject);
		assert.equal(got.text, asText(letter));
		assert.match(got.html, /&lt;b&gt;not bold/);
		assert.equal(got.stop, 'https://a.example/alerts/stop?t=x');
		assert.equal(again.text, got.text);
		assert.ok(got.raw.split('\r\n').every((line: string) => line.length < 200));
	}
});

test('a password is never said to a server that cannot lock the line', async () => {
	const box = await mailCatcher({ lock: 'off', ...account });
	await assert.rejects(handOver({ host: 'localhost', port: box.port, lock: 'starttls', ...account }, mail(), dial), (problem: MailServerProblem) => problem.step === 'lock');
	assert.deepEqual(box.heard, ['EHLO example.org']);
	await box.close();
	await assert.rejects(handOver({ host: 'localhost', port: box.port, lock: 'off', ...account }, mail(), dial), (problem: MailServerProblem) => problem.step === 'reach');
});

function archive() {
	const made = database();
	const { add, sqlite, db } = made;
	const mails: { to: string; subject: string; text: string; html: string }[] = [];
	const state = { refuse: null as null | { code: string; message: string } };
	const env = {
		DB: db,
		PUBLIC_ORIGIN: 'https://mill.example',
		EMAIL: {
			async send(one: (typeof mails)[number]) {
				await new Promise((resolve) => setTimeout(resolve, 5));
				if (state.refuse) throw Object.assign(new Error(state.refuse.message), state.refuse);
				mails.push(one);
			}
		}
	} as unknown as Env;
	add('collection', { id: 'c1', slug: 'c', title: 'Mill Papers', prefix: 'MP', listed: 1 });
	add('collection', { id: 'c2', slug: 'd', title: 'Hidden Boxes', prefix: 'HB', listed: 0 });
	add('member', { id: 'owner', name: 'O', is_owner: 1 });
	add('member', { id: 'sam', name: 'S', is_owner: 0 });
	for (const collection_id of ['c1', 'c2']) add('collection_role', { collection_id, member_id: 'sam', role: 'steward' });
	add('mail_service', { id: 1, way: 'cloudflare', sender: 'archive@mill.example', address: 'https://mill.example', created_by: 'owner' });
	add('alert_choice', { member_id: 'sam', address: 'sam@example.org', urgent: 1, daily: 1 });
	const ask = (id: string, more = {}) => add('request', { id, collection_id: 'c1', kind: 'removal', name: 'Zebulon', body: 'SECRET', status: 'open', ...more });
	return { ...made, env, mails, state, ask, take: () => mails.splice(0), sqlite };
}

test('two runs at the same moment tell a person once', async () => {
	const { env, ask, take } = archive();
	ask('r1');
	await Promise.all([1, 2, 3, 4].map((one) => sendAlerts(env, { daily: one > 2 })));
	assert.equal(take().length, 1);
	await sendAlerts(env, { daily: true });
	assert.equal(take().length, 0);
});

test('an email that could not go is tried again, and one that may have gone is left alone for an hour', async () => {
	const { env, ask, take, state, sqlite } = archive();
	state.refuse = { code: 'E_DAILY_LIMIT_EXCEEDED', message: 'limit for sam@example.org' };
	ask('r1');
	await sendAlerts(env, { daily: false });
	const trouble = (table: string) => sqlite.prepare(`SELECT trouble FROM ${table}`).get()!.trouble as string;
	assert.match(trouble('alert_choice'), /The most emails that Cloudflare sends.*limit for sam@example\.org/);
	assert.doesNotMatch(trouble('mail_service'), /sam@/);
	state.refuse = null;
	await sendAlerts(env, { daily: false });
	assert.equal(take().length, 1);
	assert.equal(trouble('alert_choice') + trouble('mail_service'), '');
	// The program stopped between taking a thing and sending it.
	ask('r2');
	sqlite.prepare("INSERT INTO alert_sent (member_id, thing, claimed_at) VALUES ('sam', 'request:r2', ?)").run(Date.now() - 60_000);
	await sendAlerts(env, { daily: false });
	assert.equal(take().length, 0);
	sqlite.exec("UPDATE alert_sent SET claimed_at = 0 WHERE thing = 'request:r2'");
	await sendAlerts(env, { daily: false });
	assert.equal(take().length, 1);
});

test('a summary counts by kind, names only collections that visitors see, and leaves out what the person sent in', async () => {
	const { env, ask, take, add } = archive();
	ask('r1', { kind: 'note' });
	ask('r2', { kind: 'access', collection_id: 'c2' });
	add('item', { id: 'i1', collection_id: 'c1', accession: 'MP-1', title: 'Letter to Zebulon', kind: 'document', status: 'review', submitted_by: 'owner' });
	await sendAlerts(env, { daily: true });
	const [one, ...more] = take();
	assert.equal(more.length, 0);
	assert.match(one.text, /Mill Papers\n1 note with something to add\n1 thing to review before it is published/);
	assert.match(one.text, /1 person asking for access/);
	assert.doesNotMatch(one.text + one.html + one.subject, /Hidden|Zebulon|SECRET|Letter/);
	add('item', { id: 'i2', collection_id: 'c1', accession: 'MP-2', title: 'Mine', kind: 'document', status: 'review', submitted_by: 'sam' });
	await sendAlerts(env, { daily: true });
	assert.equal(take().length, 0);
	assert.equal(inWords([{ kind: 'deposit' }, { kind: 'deposit' }]), '2 deposits');
});

test('nothing goes out once the person who connected the mailbox no longer owns the archive', async () => {
	const { env, ask, take, sqlite } = archive();
	ask('r1');
	sqlite.exec("UPDATE member SET is_owner = 0 WHERE id = 'owner'");
	await sendAlerts(env, { daily: true });
	assert.equal((await sendLetter(env, 'Mill', 'sam@example.org', letter)).ok, false);
	assert.equal(take().length, 0);
});
