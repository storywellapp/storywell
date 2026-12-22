/**
 * Whether a quote repeats words that were kept private.
 *
 * A quote is copied by hand, often shortened, and a line can become private long
 * after somebody quoted it. So the words themselves are compared, whatever the
 * punctuation, capitals or accents, and whichever lines they were spread over.
 */
export interface SpokenLine {
	text: string;
	/** 'kept' is private, 'open' can be read by visitors, and 'unread' is neither. */
	state: 'kept' | 'open' | 'unread';
}

interface Word {
	text: string;
	size: number;
	/** Something was left out just before this word, as in “We went … home”. */
	gap: boolean;
}

/**
 * About four words in a row. A word counts 3. Scripts written without spaces are
 * compared letter by letter, so there six characters of Chinese or Japanese, or
 * twelve letters of Thai, Lao, Khmer, Burmese or Tibetan, count the same.
 */
const ENOUGH = 12;
const IDEOGRAPHIC = String.raw`\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}`;
const UNSPACED = String.raw`\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}\p{scx=Tibetan}`;
const PIECE = new RegExp(
	String.raw`(\.(?:\s*\.)+)|((?=\p{L})[${IDEOGRAPHIC}]\p{M}*)|((?=\p{L})[${UNSPACED}]\p{M}*)|(?:(?!(?=\p{L})[${IDEOGRAPHIC}${UNSPACED}])[\p{L}\p{M}\p{N}])+`,
	'gu'
);
/** Accents and vowel points that people often leave out. Vowel signs in other scripts are part of the word. */
const ACCENTS = /(?=\p{M})[\u0300-\u036f\u0591-\u05c7\u064b-\u065f\u0670]/gu;

/** Words so ordinary that two people use the same few in a row by chance. */
const ORDINARY = new Set(
	`a about after again all also always am an and another any anything are around as at away back be because been before being but by
	came can cant come could couldnt day did didnt do does doesnt doing done dont down each even ever every everybody everything few first for
	from get getting go going gone got had hadnt has hasnt have havent having he her here him his how i id if ill im in into is isnt it its ive
	just kind knew know last let like little long look lot made make many maybe me more most much my never no not nothing now of off oh ok okay old
	on once one only or other our out over own people really right said same saw say see she should so some something sort still such take than
	that thats the their them then there theres these they theyre thing things think this those thought three through time to told too took two
	uh um under until up us used very want wanted was wasnt way we well went were werent weve what when where which while who why will with
	wont would wouldnt yeah year years yes you your youre`.split(/\s+/)
);
/** Hiragana on its own is mostly grammar, and these are the commonest Chinese characters. */
const ORDINARY_SIGN = /^(?:\p{Script=Hiragana}\p{M}*|[的了是我你他她它们們这這那在有和就不也都说說一个個上来來到去很会會要没沒着著])$/u;

function wordsOf(source: string): Word[] {
	const plain = source
		.replace(/[\u00ad\u200b-\u200d\u2060\ufeff'’‘ʼ`´′]/g, '')
		.replaceAll('⋯', '...')
		.normalize('NFKD')
		.toLowerCase()
		.replace(ACCENTS, '')
		.normalize('NFC');
	const out: Word[] = [];
	let gap = false;
	for (const [text, dots, sign, letter] of plain.matchAll(PIECE)) {
		if (dots) {
			gap = out.length > 0;
			continue;
		}
		out.push({ text, size: sign ? 2 : letter ? 1 : 3, gap });
		gap = false;
	}
	return out;
}

const sizeOf = (words: Word[]) => words.reduce((sum, word) => sum + word.size, 0);
const ordinary = (words: Word[]) => words.every(({ text }) => ORDINARY.has(text) || ORDINARY_SIGN.test(text));

/**
 * Every stretch of the quote that is also said in the passage, in the same order.
 * Where the quote leaves something out, the passage may say anything in between.
 */
function shared(quote: Word[], passage: Word[]): Word[][] {
	const places = new Map<string, number[]>();
	quote.forEach(({ text }, at) => places.set(text, [...(places.get(text) ?? []), at]));
	const found = new Map<string, Word[]>();
	/** The longest stretch that ended on each word of the quote: at the word just said, and anywhere before a gap. */
	let before = new Map<number, number>();
	const paused = new Map<number, number>();
	for (const { text } of passage) {
		const here = new Map<number, number>();
		for (const at of places.get(text) ?? []) {
			const length = 1 + Math.max(before.get(at - 1) ?? 0, quote[at].gap ? (paused.get(at - 1) ?? 0) : 0);
			here.set(at, length);
			found.set(`${at}:${length}`, quote.slice(at - length + 1, at + 1));
		}
		for (const [at, length] of here) if (quote[at + 1]?.gap) paused.set(at, Math.max(paused.get(at) ?? 0, length));
		before = here;
	}
	return [...found.values()];
}

/** Neighbouring lines of one kind, joined, because a sentence often runs over several. */
function passages(lines: SpokenLine[], state: SpokenLine['state']): Word[][] {
	const out: string[] = [];
	let last = '';
	for (const line of lines) {
		if (line.state === state) {
			if (last === state) out[out.length - 1] += `\n${line.text}`;
			else out.push(line.text);
		}
		last = line.state;
	}
	return out.map(wordsOf).filter((words) => words.length > 0);
}

/**
 * Takes the lines of an interview in order, and answers for each quote from it.
 * A quote is caught when it shares about four words in a row with what was kept
 * private, holds the whole of a shorter private line, or is itself shorter than
 * that and private from end to end.
 */
export function repeatsKept(lines: SpokenLine[]): (quote: string) => boolean {
	const kept = passages(lines, 'kept');
	const short = lines.filter((line) => line.state === 'kept').map((line) => wordsOf(line.text)).filter((words) => words.length > 0 && sizeOf(words) < ENOUGH);
	let open: Word[][] | null = null;
	const saidOpenly = (words: Word[]) => (open ??= passages(lines, 'open')).some((passage) => shared(words, passage).some((run) => run.length === words.length));

	return (body) => {
		const quote = wordsOf(body);
		if (!quote.length || !kept.length) return false;
		// Ordinary words prove nothing when visitors can read the same ones in an open line.
		const telling = (run: Word[]) => !ordinary(run) || !saidOpenly(run);
		const brief = sizeOf(quote) < ENOUGH;
		return (
			kept.some((passage) =>
				shared(quote, passage).some((run) => (sizeOf(run) >= ENOUGH && telling(run)) || (brief && run.length === quote.length && !saidOpenly(run)))
			) || short.some((line) => shared(quote, line).some((run) => run.length === line.length && telling(run)))
		);
	};
}
