import { loadWords } from '#lib/i18n/load.ts';
import { makeTranslator } from '#lib/i18n/say.ts';
import type { LayoutLoad } from './$types';

/** Fetches the words of the page's language, and of no other. English needs none. */
export const load: LayoutLoad = async ({ data }) => {
	const { lang, own, read, archive } = data.speech;
	return { ...data, t: makeTranslator(lang, lang === 'en' ? {} : await loadWords(lang), own, read, archive) };
};
