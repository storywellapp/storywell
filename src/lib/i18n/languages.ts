/** Languages by their own names. One can be offered once it has a file in words/. */
export const LANGUAGE_NAMES: Record<string, string> = {
	en: 'English',
	es: 'Español',
	fr: 'Français',
	ht: 'Kreyòl ayisyen',
	pt: 'Português',
	vi: 'Tiếng Việt',
	ko: '한국어',
	'zh-Hans': '简体中文',
	am: 'አማርኛ'
};

/** The same names as an English reader says them, for the Desk. */
export const LANGUAGE_IN_ENGLISH: Record<string, string> = {
	en: 'English',
	es: 'Spanish',
	fr: 'French',
	ht: 'Haitian Creole',
	pt: 'Portuguese',
	vi: 'Vietnamese',
	ko: 'Korean',
	'zh-Hans': 'Simplified Chinese',
	am: 'Amharic'
};

/** Dates and numbers are written the way the language's readers in the United States meet them. */
const LOCALES: Record<string, string> = { en: 'en-US', es: 'es-US', pt: 'pt-BR', ht: 'en-US' };
export const localeOf = (lang: string): string => LOCALES[lang] ?? lang;

/** No browser has the names of languages in Haitian Creole. */
const IN_CREOLE: Record<string, string> = { en: 'anglè', es: 'panyòl', fr: 'franse', ht: 'kreyòl ayisyen', pt: 'pòtigè', vi: 'vyetnamyen', ko: 'koreyen', zh: 'chinwa', am: 'amarik' };

/** What a language is called in another one, such as "inglés" for English on a Spanish page. */
export function languageName(code: string, lang = 'en'): string {
	if (lang === 'ht' && IN_CREOLE[base(code)]) return IN_CREOLE[base(code)];
	try {
		return new Intl.DisplayNames([lang === 'ht' ? 'fr' : localeOf(lang)], { type: 'language' }).of(code) ?? code;
	} catch {
		return code;
	}
}

/** The languages that have a file in words/. A test fails when this list and the folder differ. */
export const WRITTEN = ['es', 'fr', 'ht', 'pt', 'vi', 'ko', 'zh-Hans', 'am'];

export interface Offered {
	code: string;
	/** A person has read the translation and says it is right. */
	read: boolean;
}

export interface Languages {
	/** What the archive writes in, and what its pages are in unless a visitor's language is offered. */
	own: string;
	/** Everything visitors may choose, with English and the archive's own language always in it. */
	offered: Offered[];
}

/** What is kept in the settings. English is never listed, because every page is written in it. */
export interface KeptLanguages {
	own?: string;
	offered?: Record<string, { read?: { by: string; at: number } | null }>;
}

export function keptLanguages(value: string | null | undefined): KeptLanguages {
	try {
		const kept = JSON.parse(value ?? '{}') as KeptLanguages;
		return kept && typeof kept === 'object' ? kept : {};
	} catch {
		return {};
	}
}

/** `known` are the languages this version has a file for. A file that has gone takes its language with it. */
export function readLanguages(value: string | null | undefined, known: string[] = WRITTEN): Languages {
	const kept = keptLanguages(value);
	const offered = Object.entries(kept.offered ?? {})
		.filter(([code]) => known.includes(code))
		.map(([code, one]) => ({ code, read: Boolean(one?.read) }));
	const own = kept.own && offered.some((one) => one.code === kept.own) ? kept.own : 'en';
	return { own, offered: [{ code: 'en', read: true }, ...offered] };
}

const base = (code: string) => code.toLowerCase().split('-')[0];

/** The first language a browser asks for that is offered, or null. */
export function askedFor(header: string | null | undefined, offered: string[]): string | null {
	const wanted = (header ?? '')
		.split(',')
		.map((part) => {
			const [code, ...rest] = part.trim().split(';');
			const q = Number(rest.find((one) => one.trim().startsWith('q='))?.trim().slice(2) ?? 1);
			return { code: code.trim(), q: Number.isFinite(q) ? q : 0 };
		})
		.filter((one) => one.code && one.q > 0)
		.sort((a, b) => b.q - a.q);
	for (const { code } of wanted) {
		const found = offered.find((one) => one.toLowerCase() === code.toLowerCase()) ?? offered.find((one) => base(one) === base(code));
		if (found) return found;
	}
	return null;
}

/** An address with ?lang= comes first, then what the visitor chose before, then their browser, then the archive's own language. */
export function chooseLanguage(languages: Languages, from: { address?: string | null; cookie?: string | null; browser?: string | null }): string {
	const codes = languages.offered.map((one) => one.code);
	if (codes.length < 2) return languages.own;
	const named = (code: string | null | undefined) => codes.find((one) => one.toLowerCase() === code?.toLowerCase()) ?? null;
	return named(from.address) ?? named(from.cookie) ?? askedFor(from.browser, codes) ?? languages.own;
}

/** `lang` for words the archive wrote itself, on a page in another language. Nothing when they are the same. */
export const ownLang = (own: string | null | undefined, page: string): string | undefined => {
	const code = (own ?? '').trim();
	return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(code) && base(code) !== base(page) ? code : undefined;
};
