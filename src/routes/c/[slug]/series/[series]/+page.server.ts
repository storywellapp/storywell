import { error } from '@sveltejs/kit';
import { collectionBySlug } from '#lib/server/collections.ts';
import { facets, listItems } from '#lib/server/items.ts';
import { seriesSlug } from '#lib/shared/series.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 60;

/** One series, album or body of work, at an address that can be shared. */
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const collection = await collectionBySlug(db, params.slug);
	const { series } = await facets(db, viewer, collection.id);
	// The list holds only series with something this reader may see, so a private one looks missing.
	const found = series.find((group) => group.slug === seriesSlug(params.series));
	if (!found) error(404, 'We could not find that.');
	const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
	const items = await listItems(db, viewer, {
		collectionId: collection.id,
		series: found.names,
		order: 'date',
		limit: PAGE_SIZE + 1,
		offset: (page - 1) * PAGE_SIZE
	});
	return inTheirLanguage({ locals, url }, {
		collection: { slug: collection.slug, title: collection.title },
		series: { name: found.name, slug: found.slug, n: found.n },
		items: items.slice(0, PAGE_SIZE),
		hasMore: items.length > PAGE_SIZE,
		page
	});
};
