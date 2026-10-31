import { searchArchive, searchNames } from '#lib/server/search.ts';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 30;

export const load: PageServerLoad = async ({ locals, url }) => {
	const query = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
	const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
	if (!query) return { query, hits: [], names: [], page, hasMore: false };
	const [hits, names] = await Promise.all([
		searchArchive(locals.db, locals.viewer, query, { limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE }),
		page === 1 ? searchNames(locals.db, locals.viewer, query) : Promise.resolve([])
	]);
	return { query, hits: hits.slice(0, PAGE_SIZE), names, page, hasMore: hits.length > PAGE_SIZE };
};
