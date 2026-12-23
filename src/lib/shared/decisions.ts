/**
 * Narrow questions for software that picks an answer and gives how sure it is.
 * It writes no words of its own. Two jobs only: where a column of a spreadsheet
 * goes, and whether a sentence seems to give away something private. A person
 * decides about both.
 *
 * It is not used for who may see an item, takedowns, consent, cultural
 * restrictions or joining records. Those are people's decisions.
 */
import { isPrivateHeading, TARGETS, type Column, type OwnField } from './import.ts';
import { STANDARD_FIELDS, standardField } from './standard-fields.ts';
import { readEndpoint } from './storage.ts';

export type Question = { type: 'choice'; instructions: string; criteria: Record<string, string | null> } | { type: 'noul'; instructions: string };
export interface Questions {
	state: string;
	questions: Record<string, Question>;
}
/** What comes back, by the name of the question. Nothing in it is trusted until it is read below. */
export type Answers = Record<string, unknown>;

/** The program and the model for a computer of your own, tried in December 2026. */
export const OWN_ADDRESS = 'http://localhost:8081';
export const OWN_COMMAND = 'llama-server -hf ggml-org/vllm-d3-lite-GGUF:Q8_0 --no-mmproj --port 8081 -c 8192 -b 8192 -ub 8192 -np 1';

/** Names and numbers that only work inside a building, or between an organization's own computers. */
function isNearby(host: string): boolean {
	const name = host.toLowerCase().replace(/^\[|\]$/g, '');
	if (name.includes(':')) return name === '::1' || /^f[cd][0-9a-f]{2}:/.test(name);
	const parts = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(name);
	if (!parts) return !name.includes('.') || name === 'host.docker.internal' || /\.(local|lan|home\.arpa)$/.test(name);
	const [a, b] = [Number(parts[1]), Number(parts[2])];
	return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

/**
 * Interviews may go to this address, so it has to be a computer of the
 * organization's own. An address out on the internet is turned down.
 */
export function readOwnAddress(value: string): { address: string } | { problem: string } {
	const typed = value.trim().replace(/\/+$/, '').replace(/\/v1(\/systemone)?$/, '');
	const read = readEndpoint(/^[a-z]+:\/\//i.test(typed) ? typed : `http://${typed}`, true);
	if (!typed || 'problem' in read) return { problem: `That is not a web address. It is usually ${OWN_ADDRESS}.` };
	if (!isNearby(new URL(read.endpoint).hostname)) return { problem: 'That address is on the internet. This has to be a computer of your own, such as this one or another one in the building.' };
	return { address: read.endpoint };
}

const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g;
const flat = (words: string) => words.replace(UNSEEN, ' ').replace(/\s+/g, ' ').trim();
const share = (value: unknown): number | null => (typeof value === 'number' && value >= 0 && value <= 1 ? value : null);

// ------------------------------------------------------------------ columns

/** At this much or more a suggestion is filled in, for a person to check. Below it, it is only offered. */
export const SURE = 0.8;
/** Below this it is a guess that helps nobody, and is not shown. In the test, nine in ten of those were wrong. */
export const WORTH_SHOWING = 0.3;
/** Columns, and sentences, that one request asks about. Each request counts as one page. */
export const COLUMNS_AT_ONCE = 12;
export const PARTS_AT_ONCE = 24;
const LONGEST_HEADING = 120;
const LONGEST_SAMPLE = 110;

/** Measured in December 2026. See docs/helpers.md before changing a word. */
export const COLUMN_QUESTION = 'Which catalog field does this museum spreadsheet column belong in?';
const LEAVE_OUT = { label: 'Leave out', help: 'Bookkeeping from another program: row numbers, sync times, who edited the row' };

export interface AskedColumn {
	heading: string;
	/** Empty unless a person has said that values may be sent. */
	samples: string[];
}

/** Where a column can go: an item column, `standard:<key>`, `field:<id>`, or `skip`. */
export interface ColumnPlace {
	key: string;
	label: string;
	help: string;
}

export function columnPlaces(own: OwnField[]): ColumnPlace[] {
	const on = new Map(own.filter((field) => field.standard).map((field) => [field.standard, field.id]));
	const places = [
		...TARGETS.filter(([key]) => key !== 'accession').map(([key, label]) => ({ key, label, help: '' })),
		...STANDARD_FIELDS.map(({ key, label, help }) => ({ key: on.has(key) ? `field:${on.get(key)}` : `standard:${key}`, label, help })),
		{ key: 'skip', ...LEAVE_OUT }
	];
	const names = new Set(places.map((place) => place.label));
	for (const field of own) {
		if (field.standard || names.has(field.label)) continue;
		names.add(field.label);
		places.push({ key: `field:${field.id}`, label: field.label, help: '' });
	}
	return places;
}

export const askAboutColumn = ({ heading, samples }: AskedColumn, places: ColumnPlace[]): Questions => ({
	state: `Spreadsheet column "${flat(heading).slice(0, LONGEST_HEADING)}".${samples.length ? ` Values: ${samples.slice(0, 3).map((sample) => flat(sample).slice(0, LONGEST_SAMPLE)).join('; ')}` : ''}`,
	questions: { q: { type: 'choice', instructions: COLUMN_QUESTION, criteria: Object.fromEntries(places.map(({ label, help }) => [label, help || null])) } }
});

export interface ColumnAnswer {
	key: string;
	sure: number;
}

/** Null when the answer is not one of the places it was given. */
export function readColumnAnswer(answers: Answers, places: ColumnPlace[]): ColumnAnswer | null {
	const answer = answers.q as { choice?: unknown; confidence?: unknown } | undefined;
	const place = places.find(({ label }) => label === answer?.choice);
	const sure = share(answer?.confidence);
	return place && sure !== null && sure >= WORTH_SHOWING ? { key: place.key, sure } : null;
}

/** Columns the app's own list of headings could not place. */
export const openColumns = (columns: Column[]): number[] => columns.flatMap((column, index) => (column.filled > 0 && column.target === 'new' && !column.standard ? [index] : []));

/** The column as it stands once a suggestion is used. */
export function placeColumn(column: Column, key: string, own: OwnField[]): Column {
	const standard = key.startsWith('standard:') ? key.slice(9) : '';
	if (!standard) return { ...column, target: key, why: '' };
	const mine = own.find((field) => field.standard === standard);
	return mine ? { ...column, target: `field:${mine.id}`, why: '' } : { ...column, target: 'new', standard, useStandard: true, newShown: false, why: '' };
}

const seenByVisitors = (key: string, own: OwnField[]): boolean => {
	if (key.startsWith('standard:')) return standardField(key.slice(9))?.shown ?? true;
	if (key.startsWith('field:')) return own.find((field) => `field:${field.id}` === key)?.shown !== 0;
	return key !== 'skip';
};

/**
 * Whether a suggestion may be filled in before a person has looked. Never one
 * that leaves words out, that takes the place of another column, or that would
 * show visitors what the app was keeping for stewards.
 */
export function mayFillIn(columns: Column[], index: number, answer: ColumnAnswer, own: OwnField[]): boolean {
	if (answer.sure < SURE || answer.key === 'skip') return false;
	if (isPrivateHeading(columns[index].heading) && seenByVisitors(answer.key, own)) return false;
	const standard = answer.key.startsWith('standard:') ? answer.key.slice(9) : '';
	return !columns.some((column, other) => other !== index && (standard ? column.target === 'new' && column.useStandard && column.standard === standard : column.target === answer.key));
}

// ---------------------------------------------------------- private details

export interface PrivateKind {
	key: string;
	/** What a steward reads beside the sentence, after "This may give". */
	label: string;
	asks: string;
}

/** Measured in December 2026, one question at a time. See docs/helpers.md before changing a word. */
export const PRIVATE_KINDS: PrivateKind[] = [
	{ key: 'contact', label: 'an address, a phone number or an email address', asks: 'Does this text give a street address, phone number or email of a private person?' },
	{ key: 'number', label: 'an identity number, an account number or a password', asks: 'Does this text give an identity number, account number or password?' },
	{ key: 'health', label: 'someone’s health', asks: "Does this text tell something about a person's illness, treatment or medical history?" },
	{ key: 'child', label: 'a date of birth, or details about a child', asks: 'Does this text name a child and give details about them?' },
	{ key: 'grave', label: 'where a grave is', asks: 'Does this text tell where a grave or burial place is, in enough detail to find it?' },
	{ key: 'law', label: 'trouble with the law or immigration', asks: 'Does this text say that a named person was arrested, charged, or in trouble with the law or immigration?' },
	{ key: 'secret', label: 'something told in confidence', asks: 'Does this text tell a family secret, or something the speaker asked to keep private?' }
];
/**
 * A sentence is marked from here up. A mark too many costs a glance, and a
 * missed one can do harm, so this is lower than an even chance.
 */
export const MARK_FROM = 0.3;

export const askAboutPart = (body: string): Questions => ({
	state: flat(body),
	questions: Object.fromEntries(PRIVATE_KINDS.map(({ key, asks }) => [key, { type: 'noul', instructions: asks }]))
});

/** The kinds of detail a sentence may hold, the likeliest first. Null when an answer is missing. */
export function readPartAnswer(answers: Answers): string[] | null {
	const found: [string, number][] = [];
	for (const { key } of PRIVATE_KINDS) {
		const yes = share((answers[key] as { noul?: unknown } | undefined)?.noul);
		if (yes === null) return null;
		if (yes >= MARK_FROM) found.push([key, yes]);
	}
	return found.sort((a, b) => b[1] - a[1]).map(([key]) => key);
}

/** Words for the kinds that were marked, as the end of a sentence. */
export function privateWords(kinds: string[]): string {
	const labels = kinds.flatMap((key) => PRIVATE_KINDS.find((kind) => kind.key === key)?.label ?? []);
	return labels.length < 2 ? (labels[0] ?? '') : `${labels.slice(0, -1).join('; ')}; and ${labels.at(-1)}`;
}

export interface Part {
	/** Where it stands: "Description", "Page 3", "Transcript at 12:41". */
	where: string;
	body: string;
}

const SHORTEST = 50;
const LONGEST = 500;
const TITLES = /(?:^|[\s("“])(?:Mr|Mrs|Ms|Mx|Dr|Prof|Rev|Fr|Sr|Jr|St|Mt|Ave|Blvd|Rd|Apt|No|Nos|vs|ca|c|p|pp|vol|Vol|Co|Inc|\p{Lu})\.$/u;

/** One text in sentences. A very short one goes with the next, and a very long one is cut between words. */
export function sentences(text: string): string[] {
	const out: string[] = [];
	for (const line of text.split(/\n+/)) {
		let held = '';
		for (const piece of line.split(/(?<=[.!?…]["”’')\]]*)\s+|(?<=[。！？])/u)) {
			held = flat(held ? `${held} ${piece}` : piece);
			while (held.length > LONGEST) {
				const space = held.lastIndexOf(' ', LONGEST);
				const at = space > LONGEST / 2 ? space : LONGEST;
				out.push(held.slice(0, at).trim());
				held = held.slice(at).trim();
			}
			if (held.length < SHORTEST || TITLES.test(held)) continue;
			out.push(held);
			held = '';
		}
		if (/[\p{L}\p{N}]/u.test(held)) out.push(held);
	}
	return out;
}
