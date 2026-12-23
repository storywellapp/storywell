import { error } from '@sveltejs/kit';
import { LANGUAGE_IN_ENGLISH } from '#lib/i18n/languages.ts';
import { translationList } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** What there is in each language that visitors may choose, and what is still to do. */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, canAdd } = await parent();
	if (!active || !canAdd) error(404, 'We could not find that.');
	const { own, offered } = locals.site.languages;
	const languages = offered.filter(({ code }) => code !== own).map(({ code }) => ({ code, name: LANGUAGE_IN_ENGLISH[code] ?? code }));
	const lang = languages.find(({ code }) => code === url.searchParams.get('in'))?.code ?? languages[0]?.code ?? null;
	const list = lang ? await translationList(locals.db, locals.viewer, active.id, lang) : [];
	return { languages, lang, own: LANGUAGE_IN_ENGLISH[own] ?? own, list };
};
