import { json } from '@sveltejs/kit';
import { entityClause } from '#lib/server/access.ts';
import { all } from '#lib/server/db.ts';
import { featureOn } from '#lib/server/features.ts';
import { searchArchive, searchNames } from '#lib/server/search.ts';
import { inTheirLanguage, readsIn } from '#lib/server/translations.ts';
import type { RequestHandler } from './$types';

/** The first few answers while someone is still typing. The same rules as the search page. */
export const GET: RequestHandler = async ({ locals, url, setHeaders }) => {
	const query = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	setHeaders({ 'cache-control': 'private, no-store' });
	if (query.length < 2) return json({ items: [], names: [], exhibits: [], meaning: false, translated: [] });
	const access = entityClause(locals.viewer, 'exhibit');
	const like = `%${query.replace(/[\\%_]/g, (sign) => `\\${sign}`)}%`;
	const [hits, names, exhibits] = await Promise.all([
		searchArchive(locals.db, locals.viewer, query, { limit: 18, lang: readsIn(locals) }),
		searchNames(locals.db, locals.viewer, query, { limit: 4 }),
		all<{ slug: string; title: string; collection: string }>(
			locals.db,
			`SELECT exhibit.slug, exhibit.title, collection.slug AS collection FROM exhibit JOIN collection ON collection.id = exhibit.collection_id
			 WHERE exhibit.status = 'published' AND ${access.sql} AND ${featureOn('exhibit', 'exhibits')} AND (exhibit.title LIKE ? ESCAPE '\\' OR exhibit.subtitle LIKE ? ESCAPE '\\') LIMIT 3`,
			[...access.params, like, like]
		)
	]);
	const seen = new Set<string>();
	const items = hits.filter((hit) => !seen.has(hit.accession) && seen.add(hit.accession)).slice(0, 6);
	const found = await inTheirLanguage({ locals, url }, {
		items: items.map(({ accession, title, kind, date_text, thumb, noted, page, scope, segments }) => ({ accession, title, kind, date_text, thumb, noted, page, scope, segments })),
		names: names.map(({ id, name, born, died }) => ({ id, name, born, died })),
		exhibits,
		// Not asked here, because a letter typed is not yet a question. The search page asks.
		meaning: locals.site.meaning
	});
	return json(found);
};
