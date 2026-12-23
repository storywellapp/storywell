// A mail server for the tests. It takes every email, keeps it, and gives it to
// nobody. It can lock the line, ask for a password, and refuse, like a real one.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import tls from 'node:tls';

/** A certificate for "localhost" that only a test trusts. */
export function certificate() {
	const folder = mkdtempSync(join(tmpdir(), 'storywell-mail-'));
	const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
	try {
		execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' });
		return { key: readFileSync(key), cert: readFileSync(cert) };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

const unpack = (raw, type) => {
	const part = raw.split(`Content-Type: ${type}`)[1];
	return part ? Buffer.from(part.split('\r\n\r\n')[1].split('\r\n--')[0], 'base64').toString() : '';
};
const header = (raw, name) => {
	const value = raw.split('\r\n\r\n')[0].replace(/\r\n /g, '').match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1] ?? '';
	return value.replace(/=\?utf-8\?B\?([^?]*)\?=/g, (_, words) => Buffer.from(words, 'base64').toString());
};

/** `lock` is 'off', 'on' or 'starttls'. Set `refuse` to a step, such as 'RCPT', to make it say no there. */
export async function mailCatcher({ port = 0, lock = 'off', keys = null, username = '', password = '' } = {}) {
	const catcher = { mails: [], heard: [], refuse: '', offersLock: lock === 'starttls' };
	const talk = (socket, locked) => {
		let rest = '';
		let mail = {};
		let step = '';
		const say = (line) => socket.write(`${line}\r\n`);
		const answer = (line) => {
			catcher.heard.push(line);
			const word = line.split(/[ :]/)[0].toUpperCase();
			if (step === 'user') return (step = 'pass'), (mail.user = Buffer.from(line, 'base64').toString()), say('334 UGFzc3dvcmQ6');
			if (step === 'pass') return (step = ''), signIn(mail.user, Buffer.from(line, 'base64').toString());
			if (catcher.refuse === word) return say(word === 'RCPT' ? `550 5.1.1 ${line.match(/<(.*)>/)[1]} is nobody here` : `550 5.0.0 ${word} refused`);
			if (word === 'EHLO') {
				const offers = ['catcher at your service', ...(catcher.offersLock && !locked ? ['STARTTLS'] : []), ...(password && (locked || lock === 'off') ? [`AUTH ${catcher.ways ?? 'PLAIN LOGIN'}`] : []), '8BITMIME'];
				return offers.forEach((offer, i) => say(`250${i === offers.length - 1 ? ' ' : '-'}${offer}`));
			}
			if (word === 'STARTTLS') {
				socket.removeAllListeners('data');
				socket.write('220 go on\r\n');
				const safe = new tls.TLSSocket(socket, { isServer: true, ...keys });
				safe.on('error', () => {});
				return talk(safe, true);
			}
			if (line.startsWith('AUTH PLAIN ')) return signIn(...Buffer.from(line.slice(11), 'base64').toString().split('\0').slice(1));
			if (line === 'AUTH LOGIN') return (step = 'user'), say('334 VXNlcm5hbWU6');
			if (word === 'MAIL') return password && !mail.signedIn ? say('530 5.7.0 Authentication required') : ((mail.from = line.match(/<(.*)>/)[1]), say('250 ok'));
			if (word === 'RCPT') return (mail.to = line.match(/<(.*)>/)[1]), say('250 ok');
			if (word === 'DATA') return (step = 'data'), say('354 go on');
			if (word === 'QUIT') return say('221 bye'), socket.end();
			say('500 what');
		};
		const signIn = (user, pass) => {
			mail.signedIn = user === username && pass === password;
			say(mail.signedIn ? '235 welcome' : '535 5.7.8 Username and Password not accepted');
		};
		socket.on('error', () => {});
		socket.on('data', (chunk) => {
			rest += chunk.toString('latin1');
			for (;;) {
				const end = rest.indexOf(step === 'data' ? '\r\n.\r\n' : '\r\n');
				if (end < 0) return;
				const said = rest.slice(0, end);
				rest = rest.slice(end + (step === 'data' ? 5 : 2));
				if (step !== 'data') answer(said);
				else {
					step = '';
					const raw = said.replace(/^\.\./gm, '.');
					catcher.mails.push({ from: mail.from, to: mail.to, locked, raw, subject: header(raw, 'Subject'), text: unpack(raw, 'text/plain'), html: unpack(raw, 'text/html'), stop: header(raw, 'List-Unsubscribe').slice(1, -1) });
					say('250 2.0.0 kept as number ' + catcher.mails.length);
				}
			}
		});
		if (!(lock === 'starttls' && locked)) say('220 catcher ready');
	};
	const server = lock === 'on' ? tls.createServer(keys, (socket) => talk(socket, true)) : net.createServer((socket) => talk(socket, false));
	server.on('tlsClientError', () => {});
	await new Promise((ready) => server.listen(port, '127.0.0.1', ready));
	catcher.port = server.address().port;
	catcher.close = () => new Promise((done) => server.close(done));
	/** Everything that came since the last time somebody asked. */
	catcher.take = () => catcher.mails.splice(0);
	return catcher;
}
