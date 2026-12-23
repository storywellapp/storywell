import { redirect } from '@sveltejs/kit';
import { entityClause } from '#lib/server/access.ts';
import { all } from '#lib/server/db.ts';
import { mapPage } from '#lib/server/map-page.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** The map of the whole archive. Collections can be a town or an ocean apart, so it shows one of them at a time. */
export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { collections } = await parent();
	const place = entityClause(locals.viewer, 'place');
	const using = collections.filter((collection) => collection.features.places);
	const counts = await all<{ collection_id: string; n: number }>(
		locals.db,
		`SELECT collection_id, COUNT(*) AS n FROM place WHERE collection_id IN (SELECT value FROM json_each(?)) AND ${place.sql} GROUP BY collection_id`,
		[JSON.stringify(using.map(({ id }) => id)), ...place.params]
	);
	const maps = using.flatMap((collection) => {
		const n = counts.find((row) => row.collection_id === collection.id)?.n ?? 0;
		return n ? [{ collection, n }] : [];
	});
	if (!maps.length) redirect(302, '/browse');
	const wanted = url.searchParams.get('in');
	const shown = maps.find(({ collection }) => collection.slug === wanted) ?? maps.toSorted((a, b) => b.n - a.n)[0];
	return inTheirLanguage({ locals, url }, { ...(await mapPage(locals.db, locals.viewer, shown.collection)), maps: maps.map(({ collection, n }) => ({ slug: collection.slug, title: collection.title, n })) });
};
