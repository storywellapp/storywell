import { searchMeaning } from '#lib/server/meaning.ts';
import { searchArchive, searchNames } from '#lib/server/search.ts';
import { inTheirLanguage, readsIn } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 30;

export const load: PageServerLoad = async ({ locals, url, getClientAddress }) => {
	const query = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
	const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
	if (!query) return { query, hits: [], names: [], close: [], page, hasMore: false };
	// Each search by meaning asks a model, so one address gets only so many a minute.
	const asks = page === 1 && locals.site.meaning && ((await locals.env.RL_GENERAL?.limit({ key: `meaning:${getClientAddress()}` }))?.success ?? true);
	const [hits, names, close] = await Promise.all([
		searchArchive(locals.db, locals.viewer, query, { limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE, lang: readsIn(locals) }),
		page === 1 ? searchNames(locals.db, locals.viewer, query) : Promise.resolve([]),
		asks ? searchMeaning(locals.env, locals.viewer, query, { limit: PAGE_SIZE }) : []
	]);
	const shown = new Set(hits.map((hit) => hit.accession));
	return inTheirLanguage({ locals, url }, { query, hits: hits.slice(0, PAGE_SIZE), names, close: close.filter((hit) => !shown.has(hit.accession)).slice(0, 8), page, hasMore: hits.length > PAGE_SIZE });
};
