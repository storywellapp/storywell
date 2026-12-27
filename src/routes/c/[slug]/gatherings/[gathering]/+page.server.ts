import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { gatheringPage } from '#lib/server/gatherings.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).gatherings) error(404, 'We could not find that.');
	const found = await gatheringPage(locals.db, locals.viewer, collection.id, params.gathering);
	if (!found) error(404, 'We could not find that.');
	const steward = isSteward(locals.viewer, collection.id);
	const { id, title, kind, date_text, place, series, people_count, summary, body, access, status, published_at } = found.gathering;
	return inTheirLanguage(
		{ locals, url },
		{
			collection: { slug: collection.slug, title: collection.title },
			// The day that holds the page back, and which circle it is, stay on the Desk.
			gathering: { title, kind, date_text, place, series, people_count, summary, body, access, status, published_at },
			desk: steward ? id : null,
			group: found.group,
			items: found.items,
			notes: found.notes,
			cover: found.cover
		}
	);
};
