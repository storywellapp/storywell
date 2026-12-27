import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { listGatherings } from '#lib/server/gatherings.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).gatherings) error(404, 'We could not find that.');
	const every = await listGatherings(locals.db, locals.viewer, [collection]);
	const series = [...new Map(every.filter((row) => row.series).map((row) => [row.series.toLowerCase(), row.series])).values()].sort((a, b) => a.localeCompare(b));
	const wanted = url.searchParams.get('part-of')?.toLowerCase() ?? '';
	const chosen = series.find((name) => name.toLowerCase() === wanted) ?? null;
	return inTheirLanguage(
		{ locals, url },
		{
			collection: { slug: collection.slug, title: collection.title },
			gatherings: chosen ? every.filter((row) => row.series.toLowerCase() === wanted) : every,
			series,
			chosen,
			steward: isSteward(locals.viewer, collection.id)
		}
	);
};
