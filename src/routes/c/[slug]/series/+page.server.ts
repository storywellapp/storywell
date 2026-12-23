import { error } from '@sveltejs/kit';
import { collectionBySlug } from '#lib/server/collections.ts';
import { facets } from '#lib/server/items.ts';
import { startingPoint } from '#lib/shared/starting-points.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const { series } = await facets(locals.db, locals.viewer, collection.id);
	if (series.length === 0) error(404, 'We could not find that.');
	return inTheirLanguage({ locals, url }, {
		collection: { slug: collection.slug, title: collection.title },
		heading: startingPoint(collection.kind).seriesWord,
		series: series.map(({ slug, name, n }) => ({ slug, name, n }))
	});
};
