import { creditLine } from './cite.ts';
import { formatChosenDay } from './dates.ts';

/**
 * Why an archive may show something. The rights statement says who may use a
 * thing. This says why it is here at all, which matters most for the things that
 * belong to somebody else.
 */
export type Basis = '' | 'ours' | 'permission' | 'free' | 'exception' | 'unknown' | 'elsewhere';

export interface BasisChoice {
	key: Exclude<Basis, ''>;
	title: string;
	hint: string;
	/** What visitors read. Empty where there is nothing to tell them. */
	visitors: string;
	/** What to write in the private note. */
	note: string;
}

export const BASES: readonly BasisChoice[] = [
	{
		key: 'ours',
		title: 'It is ours, or it was given to us',
		hint: 'You made it, or its owner gave it to you with the right to show it.',
		visitors: '',
		note: 'Who gave it, when, and where the agreement is.'
	},
	{
		key: 'permission',
		title: 'The owner said yes',
		hint: 'It belongs to somebody else, and you asked. The files open and close with the permission you choose here.',
		visitors: 'The archive shows this with permission from its owner.',
		note: 'Anything the next steward needs to know.'
	},
	{
		key: 'free',
		title: 'Nobody needs to be asked',
		hint: 'Its copyright has ended, there never was any, or it has a license that lets anyone show it.',
		visitors: '',
		note: 'How you know: the year it was published, or the page where the library says so.'
	},
	{
		key: 'exception',
		title: 'The law allows this use',
		hint: 'Such as fair use in the United States. You decided this for a reason, and the reason belongs in the note.',
		visitors: 'The archive does not own this. It shows it here, in this context, under an exception in copyright law such as fair use.',
		note: 'Why it is needed here, why no more is shown than needed, and why it does not take the place of buying it.'
	},
	{
		key: 'unknown',
		title: 'We looked, and could not find the owner',
		hint: 'You searched and wrote down where. If the owner turns up, they can tell you from the item’s page.',
		visitors: 'The archive looked for the owner of this and did not find one. If it is yours, or you know whose it is, please tell the archive.',
		note: 'Where you looked, whom you asked, and when.'
	},
	{
		key: 'elsewhere',
		title: 'We only point to it',
		hint: 'There is no copy here. The record says what it is and links to the place that has it.',
		visitors: '',
		note: ''
	}
];

export const isBasis = (value: unknown): value is Basis => value === '' || BASES.some((choice) => choice.key === value);
export const basisChoice = (key: string): BasisChoice | null => BASES.find((choice) => choice.key === key) ?? null;

export type PermissionState = 'asked' | 'given' | 'refused' | 'silent';
export const PERMISSION_STATES: readonly { key: PermissionState; label: string; hint: string }[] = [
	{ key: 'given', label: 'They said yes', hint: 'Files open to the people you chose for each item.' },
	{ key: 'asked', label: 'Asked, no answer yet', hint: 'Files stay closed to visitors until the answer comes.' },
	{ key: 'silent', label: 'No answer, or nobody found', hint: 'Files stay closed. If you decide to show an item anyway, change its reason on its own page.' },
	{ key: 'refused', label: 'They said no', hint: 'Files stay closed.' }
];
export const isPermissionState = (value: unknown): value is PermissionState => PERMISSION_STATES.some((state) => state.key === value);
export const permissionLabel = (key: string) => PERMISSION_STATES.find((state) => state.key === key)?.label ?? '';

/** Whether files covered by a permission are open now. */
export const permissionOpen = (row: { state: string; ends_at: number | null }, now = Date.now()) => row.state === 'given' && (row.ends_at === null || row.ends_at > now);

export interface AskFor {
	owner: string;
	archive: string;
	collection: string;
	address: string;
	/** Titles of the things asked about. */
	titles: string[];
	from: string;
}

/** A first letter to an owner. A person reads it, changes it and sends it themselves. */
export function permissionLetter(ask: AskFor): string {
	const many = ask.titles.length > 1;
	const things = ask.titles.length ? ask.titles.map((title) => `  ${title}`).join('\n') : '  (write what you are asking about)';
	return `Dear ${ask.owner || '(name)'},

I look after ${ask.collection === ask.archive ? ask.archive : `${ask.collection} at ${ask.archive}`}, an online archive at ${ask.address}. We would like to show the following, and we believe ${many ? 'they belong' : 'it belongs'} to you:

${things}

May we have your permission to:

  1. keep a copy in our archive;
  2. show ${many ? 'them' : 'it'} on our website, free of charge, to anyone who visits;
  3. use ${many ? 'them' : 'it'} in online exhibits and tours made from the archive?

You would keep all your rights. We would not sell ${many ? 'them' : 'it'}, and we would not give anyone else permission to use ${many ? 'them' : 'it'}. We would send people who ask to you.

If you agree, please tell us:

  - the words you would like us to use to credit you;
  - whether the permission has an end date;
  - whether we should show only a small copy, or keep ${many ? 'them' : 'it'} off other websites.

If you would rather we did not, please tell us that too. If you are not the owner, we would be grateful to know who is.

Thank you,
${ask.from || '(your name)'}
`;
}

/** What somebody asking to use something wants to do. The order is the order on the form. */
export const PURPOSES = [
	['school', 'A class, a school project or a talk'],
	['research', 'Research, an article or a thesis'],
	['book', 'A book, a magazine or a newspaper'],
	['film', 'A film, a podcast or a broadcast'],
	['exhibition', 'An exhibition or a display'],
	['web', 'A website or social media'],
	['family', 'My own family or community'],
	['other', 'Something else']
] as const;
export const purposeLabel = (key: string): string => PURPOSES.find(([value]) => value === key)?.[1] ?? '';

/** What somebody wants whose work this is. */
export const WISHES = [
	['down', 'Take it down'],
	['credit', 'Leave it, and credit me'],
	['talk', 'Talk about it first']
] as const;
export const wishLabel = (key: string): string => WISHES.find(([value]) => value === key)?.[1] ?? '';

/** What the forms for asking add to a request, kept as JSON beside it. */
export interface RequestDetails {
	purpose?: string;
	where?: string;
	when?: string;
	sold?: 'yes' | 'no';
	wish?: string;
}
export function readDetails(json: string | null | undefined): RequestDetails {
	try {
		const read = JSON.parse(json || '{}');
		return read && typeof read === 'object' ? read : {};
	} catch {
		return {};
	}
}

/** The credit to print: the owner's own words where they asked for some. */
export const creditOf = (item: { credit_line?: string | null; creator: string; rights_holder: string }, collection: string, archive: string): string =>
	item.credit_line?.trim() || creditLine({ creator: item.creator, rights_holder: item.rights_holder, collection, archive });

export interface PermitFacts {
	who: string;
	title: string;
	accession: string;
	address: string;
	purpose: string;
	words: string;
	credit: string;
	ends_at: number | null;
}

/** The conditions of a yes, one to a line, for the page and the printed letter. */
export const permitLines = (permit: Pick<PermitFacts, 'credit' | 'ends_at' | 'words'>): string[] =>
	[permit.credit && `Credit: ${permit.credit}`, permit.ends_at && `Until ${formatChosenDay(permit.ends_at)}`, permit.words].filter((line): line is string => Boolean(line));
