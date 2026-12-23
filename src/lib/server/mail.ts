/**
 * How this installation sends email, and the only place that does. Off until the
 * owner connects a mailbox. The password is locked with the setup key, like the
 * other keys, and never leaves the server again.
 */
import { makerIsOwner, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { closeBox, openBox } from './box.ts';
import { newId, one, run } from './db.ts';
import { handOver, MailServerProblem, type Dial } from './smtp.ts';
import { asHtml, asMessage, asText, cleanAddress, sameComputer, type Letter } from '../shared/mail.ts';

const PURPOSE = 'mail';
/** 25 is how mail servers talk to each other, and Cloudflare does not let a Worker use it. */
const PORTS = [465, 587, 2525];

export interface MailRow {
	way: 'cloudflare' | 'smtp';
	sender: string;
	host: string;
	port: number;
	username: string;
	address: string;
	created_at: number;
	worked_at: number | null;
	trouble: string;
	trouble_at: number | null;
	/** Whoever connected it no longer owns the archive, so it is not used. */
	stopped: number;
}

/** Everything a page may know about it. The password is never among it. */
export const mailFor = (db: D1Database) =>
	one<MailRow>(
		db,
		`SELECT way, sender, host, port, username, address, created_at, worked_at, trouble, trouble_at, NOT ${makerIsOwner('mail_service')} AS stopped FROM mail_service WHERE id = 1`
	);

export const canSend = async (db: D1Database): Promise<boolean> => (await one(db, `SELECT 1 FROM mail_service WHERE id = 1 AND ${makerIsOwner('mail_service')}`)) !== null;

export async function saveMail(
	env: Env,
	viewer: Viewer,
	address: string,
	input: { way: string; sender: string; host: string; port: number; username: string; password: string }
): Promise<string | null> {
	const sender = cleanAddress(input.sender);
	if (!sender) return 'Write the address the emails come from, such as archive@yourmuseum.org.';
	const host = input.host.toLowerCase();
	const here = sameComputer(host);
	if (input.way === 'cloudflare') {
		if (!env.EMAIL) return 'This archive has no way to send email through Cloudflare.';
	} else if (input.way === 'smtp') {
		if (!here && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return 'Write the name of the mail server, such as smtp.gmail.com.';
		if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535 || (!here && !PORTS.includes(input.port))) return `Choose port ${PORTS.slice(0, -1).join(', ')} or ${PORTS.at(-1)}.`;
		if (!here && !(input.username && input.password)) return 'Fill in the user name and the password for the mail server.';
		if (/[\r\n\0]/.test(input.username + input.password)) return 'The user name or the password has a line break in it. Copy it again.';
	} else return 'Choose how to send.';
	const smtp = input.way === 'smtp';
	await run(
		env.DB,
		`INSERT INTO mail_service (id, way, sender, host, port, username, password_box, address, created_by, created_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (id) DO UPDATE SET way = excluded.way, sender = excluded.sender, host = excluded.host, port = excluded.port, username = excluded.username, password_box = excluded.password_box,
			address = excluded.address, created_by = excluded.created_by, created_at = excluded.created_at, worked_at = NULL, trouble = '', trouble_at = NULL`,
		[
			input.way,
			sender,
			smtp ? host : '',
			smtp ? input.port : 465,
			smtp ? input.username : '',
			smtp && input.password ? await closeBox(env, PURPOSE, input.password) : '',
			address,
			viewer.memberId,
			Date.now()
		]
	);
	await record(env.DB, { actor: viewer, action: 'mail.connected', detail: { way: input.way, server: smtp ? host : 'Cloudflare' } });
	return null;
}

/** People keep their choices, so that connecting it again is enough. Nothing is sent meanwhile. */
export async function forgetMail(db: D1Database, viewer: Viewer) {
	await run(db, 'DELETE FROM mail_service WHERE id = 1');
	await record(db, { actor: viewer, action: 'mail.disconnected' });
}

export type Sent = { ok: true; answer: string } | { ok: false; reason: string };

/** What the other side said, short enough for a page, with nothing in it but what can be read. */
const heard = (words: string) => words.replace(/[^\x20-\x7e]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
const inTheirWords = (who: string, answer: string) => (heard(answer) ? ` ${who} answered: “${heard(answer)}”` : '');

const AT_STEP: Record<MailServerProblem['step'], string> = {
	reach: 'The mail server could not be reached. Check its name and port.',
	lock: 'The mail server does not offer a locked connection on this port, so nothing was sent. Try port 465.',
	talk: 'The mail server did not answer the way mail servers do. Check its name and port.',
	sign_in: 'The mail server did not accept the user name and password. Many services need an app password in place of the usual one.',
	sender: 'The mail server does not send from this address. Use the address that belongs to the mailbox.',
	recipient: 'The mail server did not accept the address this was going to.',
	message: 'The mail server did not take the email.'
};

const FROM_CLOUDFLARE: Record<string, string> = {
	E_SENDER_NOT_VERIFIED: 'Cloudflare does not send from this address. Its domain has to be added under Email Service in the Cloudflare dashboard.',
	E_SENDER_DOMAIN_NOT_AVAILABLE: 'Cloudflare does not send from this address yet. Its domain has to be added under Email Service in the Cloudflare dashboard.',
	E_SENDER_DOMAIN_NOT_CONFIGURED: 'Cloudflare does not send from this address yet. Its domain has to be added under Email Service in the Cloudflare dashboard.',
	E_EMAIL_SENDING_NOT_READY: 'Cloudflare is still getting the domain ready. Try again in an hour.',
	E_RECIPIENT_NOT_ALLOWED: 'Cloudflare did not accept the address this was going to.',
	E_RECIPIENT_PLAN_RESTRICTED: 'On Cloudflare’s free plan, email goes only to addresses that are confirmed there too. Add this address in the Cloudflare dashboard, as a destination address, and press the link Cloudflare sends to it.',
	E_RECIPIENT_SUPPRESSED: 'Cloudflare stopped sending to this address, because an earlier email came back or was reported.',
	E_DAILY_LIMIT_EXCEEDED: 'The most emails that Cloudflare sends for this account in a day has been reached.',
	E_RATE_LIMIT_EXCEEDED: 'Cloudflare is taking no more emails for the moment.',
	E_ACCOUNT_SUSPENDED: 'Cloudflare has paused sending for this account. The Cloudflare dashboard says why.'
};

async function dialer(): Promise<Dial> {
	// @ts-ignore On a computer of its own, the build puts server/sockets.mjs in its place.
	return (await import('cloudflare:sockets')).connect as unknown as Dial;
}

/** Sends one letter to one person, and writes down whether it worked. */
export async function sendLetter(env: Env, site: string, to: string, letter: Letter, stop?: string): Promise<Sent> {
	const db = env.DB;
	const row = await one<MailRow & { password_box: string }>(db, `SELECT * FROM mail_service WHERE id = 1 AND ${makerIsOwner('mail_service')}`);
	if (!row) return { ok: false, reason: 'This archive has no way to send email yet.' };
	const result = await hand(env, row, site, to, letter, stop);
	// Trouble with one person's address says nothing about the mailbox, but the owner is still the one who can help.
	if (result.ok) await run(db, "UPDATE mail_service SET worked_at = ?, trouble = '', trouble_at = NULL WHERE id = 1", [Date.now()]);
	// A mail server may repeat the address it refused. That is for the person themselves, and not for the owner.
	else await run(db, 'UPDATE mail_service SET trouble = ?, trouble_at = ? WHERE id = 1', [result.reason.replaceAll(new RegExp(to.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), 'the address'), Date.now()]);
	return result;
}

async function hand(env: Env, row: MailRow & { password_box: string }, site: string, to: string, letter: Letter, stop?: string): Promise<Sent> {
	if (row.way === 'cloudflare') {
		if (!env.EMAIL) return { ok: false, reason: 'This archive no longer has a way to send email through Cloudflare. Choose a mail server.' };
		try {
			await env.EMAIL.send({ to, from: { email: row.sender, name: site.replace(/[\r\n"\\<>]/g, ' ').trim() || 'Archive' }, subject: letter.subject, text: asText(letter), html: asHtml(letter) });
			return { ok: true, answer: 'Cloudflare took the email.' };
		} catch (problem) {
			const { code, message } = problem as { code?: string; message?: string };
			return { ok: false, reason: `${FROM_CLOUDFLARE[code ?? ''] ?? 'Cloudflare did not send the email.'}${inTheirWords('Cloudflare', message ?? '')}` };
		}
	}
	const password = row.password_box ? await openBox(env, PURPOSE, row.password_box) : '';
	if (password === null) return { ok: false, reason: 'The saved password cannot be opened, because this archive’s setup key has changed. The owner has to put it in again.' };
	const lock = sameComputer(row.host) ? 'off' : row.port === 465 ? 'on' : 'starttls';
	try {
		const message = asMessage(letter, { from: row.sender, fromName: site, to, stop }, new Date(), newId());
		const answer = await handOver({ host: row.host, port: row.port, username: row.username, password, lock }, { from: row.sender, to, message }, await dialer());
		return { ok: true, answer: `The mail server took the email.${inTheirWords('It', answer)}` };
	} catch (problem) {
		if (!(problem instanceof MailServerProblem)) throw problem;
		return { ok: false, reason: `${AT_STEP[problem.step]}${inTheirWords('It', problem.answer)}` };
	}
}
