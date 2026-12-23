import { chooseLanguage, WRITTEN, type Languages } from '../i18n/languages.ts';
import { loadWords } from '../i18n/load.ts';
import { makeTranslator, type Forms, type Translate, type Words } from '../i18n/say.ts';
import { all } from './db.ts';
import type { Site } from './site.ts';

export const LANGUAGE_COOKIE = 'lang';

/** Pages for the people who keep the archive, and answers for other websites and programs, are in English. */
const ENGLISH_ONLY = /^\/(desk|account|embed|api|iiif|oai)(\/|$)/;

/** Whoever sets an archive up has offered nothing yet, so every language there is may be used for it. */
const BEFORE_SETUP: Languages = { own: 'en', offered: [{ code: 'en', read: true }, ...WRITTEN.map((code) => ({ code, read: false }))] };

export interface Speech {
	lang: string;
	read: boolean;
	/** What the archive writes in. */
	archive: string;
	/** Sentences this archive has put in place of the file's. */
	own: Words;
	/** The languages to choose from. One, or none, means there is no choice to show. */
	offered: string[];
}

/** A corrected sentence is kept as it is, and one that changes with a number as its forms. */
export async function ownWords(db: D1Database, lang: string): Promise<Words> {
	const rows = await all<{ english: string; words: string }>(db, 'SELECT english, words FROM wording WHERE lang = ?', [lang]);
	return Object.fromEntries(
		rows.map(({ english, words }) => {
			if (!english.includes(' | ')) return [english, words];
			try {
				return [english, JSON.parse(words) as Forms];
			} catch {
				return [english, words];
			}
		})
	);
}

/** Which language one request is answered in. `chosen` is set when the address named one, and is worth remembering. */
export async function speechFor(
	db: D1Database,
	site: Site,
	path: string,
	from: { address: string | null; cookie: string | undefined; browser: string | null }
): Promise<{ speech: Speech; t: Translate; chosen: string | null; varies: boolean }> {
	const languages = site.ready ? site.languages : BEFORE_SETUP;
	const offered = languages.offered.map((one) => one.code);
	const fixed = ENGLISH_ONLY.test(path);
	const lang = fixed ? 'en' : chooseLanguage(languages, from);
	const read = languages.offered.find((one) => one.code === lang)?.read ?? true;
	const own = lang === 'en' ? {} : await ownWords(db, lang);
	return {
		speech: { lang, read, archive: languages.own, own, offered },
		t: makeTranslator(lang, lang === 'en' ? {} : await loadWords(lang), own, read, languages.own),
		chosen: !fixed && from.address?.toLowerCase() === lang.toLowerCase() ? lang : null,
		varies: !fixed && offered.length > 1
	};
}
