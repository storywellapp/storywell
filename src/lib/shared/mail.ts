/** The parts of an email that need no server: who it is for, and how it is written down. */

export interface Letter {
	subject: string;
	/** One paragraph to a string. A paragraph that is only a link is given as { label, href }. */
	parts: (string | { label: string; href: string })[];
	/** Smaller, at the end. */
	foot: (string | { label: string; href: string })[];
}

/** An address people really have. Nothing in it can end a line or start another command. */
export function cleanAddress(typed: string): string | null {
	const value = typed.trim();
	if (value.length > 200 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(value)) return null;
	const at = value.lastIndexOf('@');
	return value.slice(0, at) + value.slice(at).toLowerCase();
}

/** Companies whose mail server stewards are likely to have, so that nobody has to look up an address. */
export const MAIL_SERVERS = [
	{ key: 'google', name: 'Google (Gmail or Google Workspace)', host: 'smtp.gmail.com', port: 465 },
	{ key: 'microsoft', name: 'Microsoft 365', host: 'smtp.office365.com', port: 587 },
	{ key: 'other', name: 'Another mail service', host: '', port: 465 }
] as const;

/** Whether this is the computer the archive itself runs on. Only there may mail go without a lock on the line. */
export const sameComputer = (host: string) => /^(localhost|127\.\d+\.\d+\.\d+|::1)$/i.test(host);

const bytes = (value: string) => new TextEncoder().encode(value);
export function base64(value: string): string {
	let out = '';
	for (const byte of bytes(value)) out += String.fromCharCode(byte);
	return btoa(out);
}
const lines = (value: string) => value.match(/.{1,76}/g)?.join('\r\n') ?? '';

/** A header's words. Other letters than plain ones are packed, a few at a time, as mail asks for. */
export function headerWords(value: string): string {
	const flat = value.replace(/[\r\n\t]+/g, ' ').trim();
	if (/^[\x20-\x7e]*$/.test(flat)) return flat;
	const parts: string[] = [];
	let part = '';
	for (const letter of flat) {
		if (bytes(part + letter).length > 42) {
			parts.push(part);
			part = '';
		}
		part += letter;
	}
	return [...parts, part].map((words) => `=?utf-8?B?${base64(words)}?=`).join('\r\n ');
}

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function asText({ parts, foot }: Letter): string {
	const write = (part: Letter['parts'][number]) => (typeof part === 'string' ? part : `${part.label}:\n${part.href}`);
	return `${parts.map(write).join('\n\n')}\n\n--\n${foot.map(write).join('\n\n')}\n`;
}

export function asHtml({ subject, parts, foot }: Letter): string {
	const write = (part: Letter['parts'][number]) => (typeof part === 'string' ? `<p>${escape(part).replaceAll('\n', '<br>')}</p>` : `<p><a href="${escape(part.href)}">${escape(part.label)}</a></p>`);
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(subject)}</title></head><body style="font:17px/1.5 Georgia,serif;color:#1b1d1f;max-width:34em">${parts.map(write).join('')}<hr><div style="font-size:15px">${foot.map(write).join('')}</div></body></html>`;
}

export interface Envelope {
	from: string;
	fromName: string;
	to: string;
	/** Where a mail program finds the way to stop these. */
	stop?: string;
}

/** The whole message as a mail server takes it: plain words first, and the same as simple HTML. */
export function asMessage(letter: Letter, { from, fromName, to, stop }: Envelope, now: Date, id: string): string {
	const between = `part-${id}`;
	const part = (type: string, body: string) => `--${between}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${lines(base64(body))}\r\n`;
	const name = headerWords(fromName);
	return [
		`From: ${name.startsWith('=?') ? name : `"${name.replace(/["\\]/g, '')}"`} <${from}>`,
		`To: <${to}>`,
		`Subject: ${headerWords(letter.subject)}`,
		`Date: ${now.toUTCString().replace('GMT', '+0000')}`,
		`Message-ID: <${id}@${from.slice(from.lastIndexOf('@') + 1)}>`,
		'MIME-Version: 1.0',
		'Auto-Submitted: auto-generated',
		...(stop ? [`List-Unsubscribe: <${stop}>`] : []),
		`Content-Type: multipart/alternative; boundary="${between}"`,
		'',
		part('text/plain', asText(letter)) + part('text/html', asHtml(letter)) + `--${between}--\r\n`
	].join('\r\n');
}
