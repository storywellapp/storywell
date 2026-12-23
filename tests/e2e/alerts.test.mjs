// Email alerts for stewards, sent for real to a mail server that keeps them here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { anonymous, fetch, ORIGIN } from '../support/client.mjs';
import { HARBOR, member, sql, steward } from '../support/helpers.mjs';
import { mailCatcher } from '../support/mail-catcher.mjs';
import { selfHosted } from '../support/server.mjs';

const visitor = anonymous();
const SERVER = '/desk/settings/mail';
/** Words that are in the archive, and may be in no email. */
const PRIVATE = /Zebulon|Quarry|SECRET|zeb@example|Hidden Boxes/;
let box, ona, sam, cora, quiet;
const idOf = (name) => sql(`SELECT id FROM member WHERE name = '${name}' ORDER BY created_at DESC LIMIT 1`)[0].id;
const told = (name) => sql(`SELECT thing, sent_at FROM alert_sent WHERE member_id = '${idOf(name)}'`);

async function until(what, check) {
	for (let i = 0; i < 100; i++) {
		if (await check()) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	assert.fail(`Waited ten seconds for ${what}`);
}

/** Does the day's work now, and waits for the alerts, which come first. */
async function day() {
	sql("UPDATE alert_choice SET owed = 0");
	if (selfHosted) process.kill(Number(process.env.STORYWELL_SERVER_PID), 'SIGUSR2');
	else assert.equal((await fetch(`${ORIGIN}/cdn-cgi/handler/scheduled?cron=daily`)).status, 200);
	await new Promise((resolve) => setTimeout(resolve, 1500));
}

const ask = (fields) => visitor.form('/ask', { kind: 'removal', collection: 'harbor-street-mill', item: '', name: 'Zebulon Quarry', contact: 'zeb@example.org', relation: '', body: 'SECRET words of the person who asks', ...fields });
const connect = (fields = {}) => ona.form(`${SERVER}?/save`, { way: 'smtp', sender: 'archive@example.org', host: '127.0.0.1', port: String(box.port), username: 'archive', password: 'right horse', ...fields });

before(async () => {
	box = await mailCatcher({ username: 'archive', password: 'right horse' });
	ona = await steward('Ona Alerts');
	sql(`UPDATE member SET is_owner = 1 WHERE id = '${idOf('Ona Alerts')}'`);
	sam = await steward('Sam Alerts');
	quiet = await steward('Quiet Alerts');
	cora = await member('Cora Alerts', { roles: [{ collectionId: HARBOR, role: 'contributor' }] });
	sql("UPDATE request SET status = 'done' WHERE status = 'open'");
});
after(() => box.close());

test('nobody gets anything until the owner chooses how to send, and only the owner can', async () => {
	assert.equal((await sam.form('/account?/alertAddress', { address: 'sam@example.org', urgent: 'on' })).value.alertProblem, 'The code could not be sent. This archive has no way to send email yet.');
	assert.match((await sam.text('/account')).body, /This archive does not send email yet/);
	assert.doesNotMatch((await cora.text('/account')).body, /Emails to you/);
	for (const person of [sam, cora, visitor]) assert.doesNotMatch((await person.text(SERVER)).body, /How to send/);
	const before = sql('SELECT COUNT(*) AS n FROM mail_service')[0].n;
	await sam.form(`${SERVER}?/save`, { way: 'smtp', sender: 'a@example.org', host: '127.0.0.1', port: '1', username: 'a', password: 'b' }).catch(() => {});
	assert.equal(sql('SELECT COUNT(*) AS n FROM mail_service')[0].n, before);
});

test('the owner connects a mailbox, and a test brings back the real answer', async () => {
	assert.match((await connect({ sender: 'not an address' })).value.problem, /Write the address/);
	assert.match((await connect({ host: 'mail.example.org', port: '25' })).value.problem, /Choose port 465/);
	assert.match((await connect({ host: 'mail.example.org', port: '465', password: '' })).value.problem, /Fill in the user name/);
	assert.equal((await connect({ password: 'wrong horse' })).value.connected, true);
	const refused = await ona.form(`${SERVER}?/test`, { to: 'ona@example.org' });
	assert.match(refused.value.problem, /did not accept the user name and password.*535 5\.7\.8 Username and Password not accepted/);
	assert.match((await ona.text('/desk')).body, /An email alert was not sent/);
	assert.equal(box.take().length, 0);

	assert.equal((await connect()).value.connected, true);
	const sent = await ona.form(`${SERVER}?/test`, { to: 'ona@example.org' });
	assert.match(sent.value.tested, /The mail server took the email.*250 2\.0\.0 kept as number 1/);
	const [mail] = box.take();
	assert.deepEqual([mail.from, mail.to], ['archive@example.org', 'ona@example.org']);
	assert.match(mail.subject, /^Test from /);
	assert.match(mail.html, /<p>This is a test/);
	assert.doesNotMatch((await ona.text('/desk')).body, /An email alert was not sent/);
	assert.doesNotMatch((await ona.text(SERVER)).body + JSON.stringify(sql('SELECT * FROM mail_service')), /right horse/);
});

test('an address gets nothing until the code sent to it is typed in', async () => {
	assert.match((await sam.form('/account?/alertAddress', { address: 'sam@example.org>\r\nRCPT TO:<x@example.org' })).value.alertProblem, /not an email address/);
	const asked = await sam.form('/account?/alertAddress', { address: 'sam@example.org', urgent: 'on', daily: 'on' });
	assert.equal(asked.value.alertGood, 'The code is on its way.');
	const [mail] = box.take();
	const code = mail.text.match(/Your code is (\d{6})/)[1];
	assert.equal(mail.stop, '');
	assert.equal(sql(`SELECT address FROM alert_choice WHERE member_id = '${idOf('Sam Alerts')}'`)[0].address, '');
	assert.match((await sam.form('/account?/alertAddress', { address: 'other@example.org' })).value.alertProblem, /less than a minute ago/);
	assert.match((await sam.form('/account?/alertCode', { code: code === '000000' ? '000001' : '000000' })).value.alertProblem, /not the code/);
	assert.equal((await sam.form('/account?/alertCode', { code: `${code.slice(0, 3)} ${code.slice(3)}` })).value.alertGood, 'Your address is confirmed.');
	assert.match((await sam.form('/account?/alertCode', { code })).value.alertProblem, /no longer works/);
	assert.match((await sam.form('/account?/alertTest')).value.alertGood, /kept as number/);
	assert.equal(box.take()[0].to, 'sam@example.org');
});

test('a request to take something down is told at once, once, without a word of what is in it', async () => {
	assert.equal((await ask({ kind: 'note' })).value.sent, true);
	await ask({ kind: 'correction' });
	await ask({});
	await until('the email', () => box.mails.length > 0);
	await ask({ kind: 'correction', about_me: 'on' });
	await until('the second email', () => box.mails.length > 1);
	// The Queue keeps the same order: taking down first, then the person themselves, then the rest.
	const queue = (await sam.text('/desk?tab=requests')).body.replace(/<!--.*?-->/g, '');
	const places = ['Removal request', 'Correction from the person or their family', 'Something to add'].map((label) => queue.indexOf(label));
	assert.ok(places[0] > 0 && places[0] < places[1] && places[1] < places[2], places.join());
	const mails = box.take();
	assert.deepEqual(mails.map((mail) => mail.to), ['sam@example.org', 'sam@example.org']);
	assert.match(mails[0].text, /1 request to take something down/);
	assert.match(mails[1].text, /1 correction from someone who says the record is about them or their family/);
	for (const mail of mails) {
		assert.doesNotMatch(mail.raw + mail.text + mail.html + mail.subject, PRIVATE);
		assert.match(mail.text, new RegExp(`/desk\\?c=${HARBOR}&tab=requests`));
		assert.doesNotMatch(mail.text, /—|!/);
	}
});

test('once a day everything new is told together, and never again', async () => {
	const hidden = 'hiddencollection0001';
	sql(`INSERT INTO collection (id, slug, prefix, title, listed, created_at) VALUES ('${hidden}', 'hidden-boxes', 'HB', 'Hidden Boxes', 0, 0)`);
	sql(`INSERT INTO collection_role (collection_id, member_id, role, added_at) VALUES ('${hidden}', '${idOf('Sam Alerts')}', 'steward', 0)`);
	sql(`INSERT INTO request (id, collection_id, kind, name, contact, relation, body, created_at) VALUES ('hiddenrequest0000001', '${hidden}', 'access', 'Zebulon Quarry', '', '', 'SECRET', 0)`);
	await day();
	const [mail, ...more] = box.take();
	assert.equal(more.length, 0);
	assert.match(mail.subject, /things are waiting$/);
	assert.match(mail.text, /1 person asking for access/);
	assert.match(mail.text, /1 note with something to add/);
	assert.match(mail.text, /new since your last email/);
	assert.doesNotMatch(mail.text + mail.html + mail.subject, PRIVATE);
	await day();
	assert.equal(box.take().length, 0);
});

test('when the mail server refuses, the Desk shows why, and the next run sends it', async () => {
	box.refuse = 'RCPT';
	await ask({});
	const mine = () => sam.text('/account').then(({ body }) => body);
	await until('the reason on the account page', async () => /Your last email was not sent/.test(await mine()));
	assert.match(await mine(), /did not accept the address this was going to.*550 5\.1\.1/s);
	assert.match((await sam.text('/desk')).body, /An email alert was not sent/);
	// The owner sees that it failed and why, but not whose address it was.
	const owners = (await ona.text(SERVER)).body + (await ona.text('/desk')).body;
	assert.match(owners, /The last email was not sent/);
	assert.doesNotMatch(owners, /sam@example\.org/);
	assert.ok(told('Sam Alerts').every((row) => row.sent_at !== null));
	assert.equal(box.take().length, 0);
	box.refuse = '';
	await day();
	const mails = box.take();
	assert.equal(mails.length, 1);
	assert.match(mails[0].text, /1 request to take something down/);
	assert.doesNotMatch(await mine(), /Your last email was not sent/);
});

test('the link in an email stops them without signing in, but only when the button is pressed', async () => {
	await ask({});
	await until('the email', () => box.mails.length > 0);
	const { stop, text } = box.take()[0];
	const path = stop.slice(new URL(stop).origin.length);
	assert.ok(text.includes(path));
	for (const _ of [1, 2]) assert.match((await visitor.text(path)).body, /Stop these emails\?/);
	const answer = await fetch(`${ORIGIN}${path}`);
	assert.match(answer.headers.get('cache-control'), /no-store/);
	assert.doesNotMatch(await answer.text(), /sam@example\.org|Sam Alerts/);
	const forged = path.slice(0, -1) + (path.endsWith('0') ? '1' : '0');
	assert.match((await visitor.text(forged)).body, /no longer works/);
	assert.equal((await visitor.form(forged)).value.stopped, false);
	await ask({});
	await until('the email that still comes', () => box.mails.length > 0);
	box.take();
	assert.equal((await visitor.form(path)).value.stopped, true);
	await ask({});
	await day();
	assert.equal(box.take().length, 0);
});

test('someone who is no longer a steward hears nothing more', async () => {
	await sam.form('/account?/alertChoices', { urgent: 'on', daily: 'on' });
	sql(`DELETE FROM collection_role WHERE member_id = '${idOf('Sam Alerts')}'`);
	await ask({});
	await day();
	assert.equal(box.take().length, 0);
	sql(`INSERT INTO collection_role (collection_id, member_id, role, added_at) VALUES ('${HARBOR}', '${idOf('Sam Alerts')}', 'steward', 0)`);
});

test('an address is on its own person’s page and nowhere else', async () => {
	assert.match((await sam.text('/account')).body, /sam@example\.org/);
	for (const path of ['/', '/account', '/desk', '/desk/people', '/desk/settings', SERVER, '/desk/history', '/desk/safekeeping'])
		for (const person of [visitor, cora, quiet, ona]) assert.doesNotMatch((await person.text(path)).body, /sam@example\.org/, path);
	assert.equal((await sam.form('/account?/alertForget')).value.alertGood, 'Your address is deleted. You will get no more emails.');
	assert.equal(sql("SELECT COUNT(*) AS n FROM alert_choice WHERE address = 'sam@example.org' OR new_address = 'sam@example.org'")[0].n, 0);
});

test('through Cloudflare’s own sending, as its local stand-in takes it', { skip: selfHosted && 'Only on Cloudflare' }, async () => {
	assert.equal((await connect({ way: 'cloudflare' })).value.connected, true);
	const sent = await ona.form(`${SERVER}?/test`, { to: 'ona@example.org' });
	assert.match(sent.value.tested ?? sent.value.problem, /Cloudflare took the email/);
	const written = () => readFileSync(`.wrangler/test-server-${new URL(ORIGIN).port}.log`, 'utf8').match(/^Text: (.+\.txt)$/m)?.[1];
	await until('wrangler to write the email to a file', written);
	const file = written();
	assert.match(readFileSync(file, 'utf8'), /This is a test from/);
});

test('disconnecting deletes the password', async () => {
	assert.equal((await ona.form(`${SERVER}?/forget`)).value.forgotten, true);
	assert.equal(sql('SELECT COUNT(*) AS n FROM mail_service')[0].n, 0);
});
