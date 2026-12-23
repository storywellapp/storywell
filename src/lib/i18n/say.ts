import { localeOf, ownLang } from './languages.ts';

/**
 * Words on the screen in another language. The English sentence itself is the
 * key, so the code stays readable and a missing translation shows the English.
 *
 *   t('Nothing has been published yet.')
 *   t('Published {date}', { date })
 *   t.n(count, '{n} item', '{n} items')
 *
 * A sentence with a link or bold words in it goes through T.svelte.
 */

/** One sentence, or one for each form that Intl.PluralRules names. Only "other" has to be there. */
export type Forms = Partial<Record<Intl.LDMLPluralRule, string>>;
export type Words = Record<string, string | Forms>;
export type Values = Record<string, string | number | null | undefined>;

/** A piece of a sentence. `tag` is set for a piece that stood inside <a>…</a> or another tag. */
export interface Piece {
	tag: string | null;
	text: string;
}

export interface Translate {
	(english: string, values?: Values): string;
	/** A sentence that changes with a number, which is {n} in it. */
	n(count: number, one: string, many: string, values?: Values): string;
	/** The same sentence in pieces, for T.svelte. */
	pieces(english: string, values?: Values): Piece[];
	/** Things one after another, with commas. */
	list(things: string[]): string;
	number(value: number, options?: Intl.NumberFormatOptions): string;
	lang: string;
	/**
	 * `lang` for words the archive wrote itself, when they are not in the language of the page.
	 * Give the words, because the archive may have translated them, and a record's own language if it has one.
	 */
	own(words?: string | null, language?: string | null): string | undefined;
	/** True when software made the translation and nobody in the archive has said they read it. */
	unread: boolean;
}

/** How the two English forms of a counted sentence are written as one key. */
export const pluralKey = (one: string, many: string) => `${one} | ${many}`;

/**
 * Marks an English sentence that is translated later, on the page that shows it,
 * with t(sentence). For errors and other words that begin on the server.
 */
export const phrase = <Sentence extends string>(english: Sentence): Sentence => english;

export const fill = (sentence: string, values: Values = {}): string =>
	sentence.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name] ?? '') : whole));

/** The {names} and <tags> in a sentence, in order of the alphabet. A translation has to have the same ones. */
export const holes = (sentence: string): string => [...new Set(sentence.match(/\{\w+\}|<\/?\w+>/g) ?? [])].sort().join(' ');

/** Cuts a sentence at its tags. This comes before the values go in, so a title with a < in it stays a title. */
export function cut(sentence: string): Piece[] {
	const pieces: Piece[] = [];
	let from = 0;
	for (const found of sentence.matchAll(/<(\w+)>(.*?)<\/\1>/gs)) {
		if (found.index > from) pieces.push({ tag: null, text: sentence.slice(from, found.index) });
		pieces.push({ tag: found[1], text: found[2] });
		from = found.index + found[0].length;
	}
	if (from < sentence.length) pieces.push({ tag: null, text: sentence.slice(from) });
	return pieces;
}

/** Browsers put nothing at all between short things in these two languages. */
const BETWEEN: Record<string, string> = { ko: ', ', 'zh-Hans': '、' };

/** `words` is the language's file, and `own` holds what this archive has put in its place. */
export function makeTranslator(lang = 'en', words: Words = {}, own: Words = {}, read = true, archive = 'en'): Translate {
	const locale = localeOf(lang);
	const find = (key: string): string | Forms | undefined => (Object.hasOwn(own, key) ? own[key] : Object.hasOwn(words, key) ? words[key] : undefined);
	const sentence = (english: string): string => {
		const found = find(english);
		return typeof found === 'string' && found ? found : english;
	};
	const number = (value: number, options?: Intl.NumberFormatOptions) => value.toLocaleString(locale, options);
	const t = ((english, values) => fill(sentence(english), values)) as Translate;
	t.n = (count, one, many, values) => {
		const found = find(pluralKey(one, many));
		const form = typeof found === 'string' ? found : found && (found[new Intl.PluralRules(locale).select(count)] || found.other);
		return fill(form || (count === 1 ? one : many), { n: number(count), ...values });
	};
	t.pieces = (english, values) => cut(sentence(english)).map((piece) => ({ ...piece, text: fill(piece.text, values) }));
	t.list = (things) => (BETWEEN[lang] ? things.join(BETWEEN[lang]) : new Intl.ListFormat(locale, { type: 'unit', style: 'short' }).format(things));
	t.number = number;
	t.own = (_words, language) => ownLang(language || archive, lang);
	t.lang = lang;
	t.unread = lang !== 'en' && !read;
	return t;
}

export const english = makeTranslator();
