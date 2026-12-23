/**
 * Hands one email to a mail server, in the language mail servers have spoken
 * since 1982. It is written here because it is short, and because it has to run
 * both on Cloudflare and on a computer of its own.
 */
export interface Line {
	readable: ReadableStream<Uint8Array>;
	writable: WritableStream<Uint8Array>;
	opened?: Promise<unknown>;
	startTls(): Line;
	close(): Promise<void>;
}
export type Dial = (address: { hostname: string; port: number }, options: { secureTransport: 'on' | 'off' | 'starttls'; allowHalfOpen: boolean }) => Line;

export interface MailServer {
	host: string;
	port: number;
	username: string;
	password: string;
	/** Locked from the start, locked after a first hello, or not at all, which is only for this same computer. */
	lock: 'on' | 'starttls' | 'off';
}

export type Step = 'reach' | 'lock' | 'sign_in' | 'sender' | 'recipient' | 'message' | 'talk';

/** What went wrong, at which step, and what the server itself said. */
export class MailServerProblem extends Error {
	step: Step;
	answer: string;
	constructor(step: Step, answer = '') {
		super(`${step} ${answer}`.trim());
		this.step = step;
		this.answer = answer;
	}
}

const LONGEST_WAIT = 25_000;
const MOST = 64 * 1024;

export async function handOver(server: MailServer, mail: { from: string; to: string; message: string }, dial: Dial): Promise<string> {
	let line: Line | null = null;
	let step: Step = 'reach';
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, failed) => {
		timer = setTimeout(() => failed(new MailServerProblem(step, 'No answer in time.')), LONGEST_WAIT);
	});

	const talk = async (): Promise<string> => {
		line = dial({ hostname: server.host, port: server.port }, { secureTransport: server.lock, allowHalfOpen: false });
		await line.opened;
		let ears = line.readable.getReader();
		let mouth = line.writable.getWriter();
		const decoder = new TextDecoder();
		let heard = '';

		/** One answer, which may be several lines. The last has a space after its number. */
		const listen = async (): Promise<{ code: number; text: string }> => {
			for (;;) {
				const whole = heard.match(/^(?:\d{3}-[^\n]*\n)*\d{3}(?: [^\n]*)?\r?\n/);
				if (whole) {
					heard = heard.slice(whole[0].length);
					return { code: Number(whole[0].trimEnd().split('\n').at(-1)!.slice(0, 3)), text: whole[0].replace(/\r/g, '').trim() };
				}
				const { done, value } = await ears.read();
				if (done) throw new MailServerProblem(step, heard.trim() || 'The server hung up.');
				heard += decoder.decode(value, { stream: true });
				if (heard.length > MOST) throw new MailServerProblem(step, 'The answer was not one a mail server gives.');
			}
		};
		const say = async (words: string, wanted: number[]) => {
			await mouth.write(new TextEncoder().encode(`${words}\r\n`));
			const answer = await listen();
			if (!wanted.includes(answer.code)) throw new MailServerProblem(step, answer.text);
			return answer.text;
		};
		// A mail server asks who is calling. The part after the @ is the honest answer.
		const hello = () => say(`EHLO ${mail.from.slice(mail.from.lastIndexOf('@') + 1)}`, [250]);

		const greeting = await listen();
		if (greeting.code !== 220) throw new MailServerProblem('reach', greeting.text);
		step = 'talk';
		let offers = await hello();
		if (server.lock === 'starttls') {
			step = 'lock';
			// Going on without a lock would send the password for anyone on the way to read.
			if (!/^250[ -]STARTTLS\s*$/im.test(offers)) throw new MailServerProblem('lock', offers);
			await say('STARTTLS', [220]);
			// Anything said before the lock is forgotten, because somebody else could have said it.
			heard = '';
			ears.releaseLock();
			mouth.releaseLock();
			line = line.startTls();
			await line.opened;
			ears = line.readable.getReader();
			mouth = line.writable.getWriter();
			offers = await hello();
		}
		if (server.username) {
			step = 'sign_in';
			const pack = (words: string) => btoa(String.fromCharCode(...new TextEncoder().encode(words)));
			const ways = offers.match(/^250[ -]AUTH[ =](.*)$/im)?.[1].toUpperCase() ?? '';
			if (/\bLOGIN\b/.test(ways) && !/\bPLAIN\b/.test(ways)) {
				await say('AUTH LOGIN', [334]);
				await say(pack(server.username), [334]);
				await say(pack(server.password), [235]);
			} else await say(`AUTH PLAIN ${pack(`\0${server.username}\0${server.password}`)}`, [235]);
		}
		step = 'sender';
		await say(`MAIL FROM:<${mail.from}>`, [250]);
		step = 'recipient';
		await say(`RCPT TO:<${mail.to}>`, [250, 251]);
		step = 'message';
		await say('DATA', [354]);
		// A line that is only a dot would end the message, so a dot at the start of a line is doubled.
		const said = await say(`${mail.message.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..').replace(/(\r\n)*$/, '')}\r\n.`, [250]);
		// It is sent. Whatever happens while saying goodbye changes nothing.
		await mouth.write(new TextEncoder().encode('QUIT\r\n')).catch(() => {});
		return said;
	};

	const work = talk();
	work.catch(() => {});
	try {
		return await Promise.race([work, late]);
	} catch (problem) {
		if (problem instanceof MailServerProblem) throw problem;
		throw new MailServerProblem(step, (problem as Error)?.message ?? '');
	} finally {
		clearTimeout(timer);
		await (line as Line | null)?.close().catch(() => {});
	}
}
