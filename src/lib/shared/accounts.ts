/**
 * Who holds what. An archive is lost more often through a forgotten account than
 * through a broken disk, so this sheet is kept with the archive, goes into every
 * complete copy, and can be printed. It never holds a password.
 */
export const ACCOUNT_FIELDS = [
	{ key: 'running', label: 'Where the archive runs', help: 'For example Cloudflare, or the computer in the office.' },
	{ key: 'hosting_email', label: 'Email address of that account', help: 'Best is one the organization owns, such as archive@yourmuseum.org, and not one person’s own.' },
	{ key: 'hosting_people', label: 'People who can sign in to it', help: 'Two names at least.' },
	{ key: 'payment', label: 'Who pays for it', help: 'Whose card it is, and what it costs a month. Leave out the card number.' },
	{ key: 'payment_until', label: 'When that card expires', help: '', type: 'date' },
	{ key: 'domain', label: 'Web address', help: 'For example archive.yourmuseum.org.' },
	{ key: 'domain_company', label: 'Company the address was bought from', help: 'And the email address of that account.' },
	{ key: 'domain_renews', label: 'When the address must be renewed', help: '', type: 'date' },
	{ key: 'storage', label: 'Account for the nightly second copy', help: 'If you use one: the company and the email address.' },
	{ key: 'program', label: 'Where your copy of the program is', help: 'Usually an address on github.com, and whose account it is.' },
	{ key: 'helper', label: 'Who set this up, and how to reach them', help: '' },
	{ key: 'paper', label: 'Where the safe key and recovery codes are', help: 'For example the locked drawer in the director’s office.' },
	{ key: 'notes', label: 'Anything else the next person should know', help: '', type: 'long' }
] as const;

export type AccountKey = (typeof ACCOUNT_FIELDS)[number]['key'];
export type Accounts = Partial<Record<AccountKey, string>> & { checked_at?: number };

/** The ones without which someone new would be stuck. */
export const NEEDED: readonly AccountKey[] = ['running', 'hosting_email', 'hosting_people', 'payment', 'domain'];
export const missingAccounts = (accounts: Accounts) => ACCOUNT_FIELDS.filter((field) => NEEDED.includes(field.key) && !accounts[field.key]);

export const accountLines = (accounts: Accounts) =>
	ACCOUNT_FIELDS.flatMap((field) => (accounts[field.key] ? [{ label: field.label as string, value: accounts[field.key]! }] : []));

export interface Reminder {
	uid: string;
	/** YYYY-MM-DD */
	on: string;
	title: string;
	note: string;
	yearly?: boolean;
	daysBefore: number;
}

const isDay = (value: string | undefined): value is string => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

/** What belongs in someone's calendar, because nobody remembers it otherwise. */
export function reminders(accounts: Accounts, archive: string, address: string, today = new Date()): Reminder[] {
	const next = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 3, 1)).toISOString().slice(0, 10);
	return [
		...(isDay(accounts.domain_renews)
			? [{ uid: 'domain', on: accounts.domain_renews, title: `Renew the web address of ${archive}`, note: `${accounts.domain ?? address}. ${accounts.domain_company ?? ''}`, yearly: true, daysBefore: 30 }]
			: []),
		...(isDay(accounts.payment_until)
			? [{ uid: 'card', on: accounts.payment_until, title: `The card that pays for ${archive} expires`, note: `${accounts.payment ?? ''} Give the hosting account a new card before this day.`, daysBefore: 30 }]
			: []),
		{ uid: 'copy', on: next, title: `Make a copy of ${archive}`, note: `Open ${address}/desk/safekeeping, press “Make a copy”, and read through the list there.`, yearly: true, daysBefore: 0 }
	];
}

const escape = (value: string) => value.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replace(/\r?\n/g, '\\n');
/** Calendar files break lines at 75 bytes. */
const fold = (line: string) => {
	const out: string[] = [];
	let current = '';
	for (const letter of line) {
		if (new TextEncoder().encode(current + letter).length > (out.length ? 74 : 75)) {
			out.push(current);
			current = '';
		}
		current += letter;
	}
	return [...out, current].join('\r\n ');
};

export function calendar(list: Reminder[], host: string, now = new Date()): string {
	const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
	return (
		[
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//Storywell//Safekeeping//EN',
			...list.flatMap((one) => [
				'BEGIN:VEVENT',
				`UID:${one.uid}@${host}`,
				`DTSTAMP:${stamp}`,
				`DTSTART;VALUE=DATE:${one.on.replaceAll('-', '')}`,
				`SUMMARY:${escape(one.title)}`,
				`DESCRIPTION:${escape(one.note.trim())}`,
				...(one.yearly ? ['RRULE:FREQ=YEARLY'] : []),
				'BEGIN:VALARM',
				'ACTION:DISPLAY',
				`DESCRIPTION:${escape(one.title)}`,
				`TRIGGER:${one.daysBefore ? `-P${one.daysBefore}D` : 'PT9H'}`,
				'END:VALARM',
				'END:VEVENT'
			]),
			'END:VCALENDAR'
		]
			.map(fold)
			.join('\r\n') + '\r\n'
	);
}
