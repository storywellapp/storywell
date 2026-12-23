import { error } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { collectionBySlug } from '#lib/server/collections.ts';
import { GUIDE_PARTS, guideContents, guideDefaults, missingParts, readableGuide } from '#lib/server/finding-aids.ts';
import { startingPoint } from '#lib/shared/starting-points.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** A long series is cut short here. Its own page has all of it. */
const MOST_SHOWN = 200;

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const collection = await collectionBySlug(db, params.slug);
	const guide = await readableGuide(db, viewer, collection.id);
	if (!guide) error(404, 'We could not find that.');
	const defaults = guideDefaults(collection, locals.site.name);
	const { series, items } = await guideContents(db, viewer, collection.id);
	const small = ({ accession, local_id, title, date_text }: (typeof items)[number]) => ({ accession, number: local_id || accession, title, date: date_text });
	return inTheirLanguage({ locals, url }, {
		collection: { slug: collection.slug, title: collection.title, seriesWord: startingPoint(collection.kind).seriesWord },
		published: guide.status === 'published',
		steward: isSteward(viewer, collection.id),
		words: Object.fromEntries(GUIDE_PARTS.map(({ key }) => [key, String(guide[key] || defaults[key] || '')])) as Record<string, string>,
		missing: missingParts(guide, defaults).map(({ key, label }) => ({ key, label })),
		series: series.map(({ items: list, always_named: _named, ...one }) => ({ ...one, count: list.length, items: list.slice(0, MOST_SHOWN).map(small) })),
		loose: { count: items.length, items: items.slice(0, MOST_SHOWN).map(small) }
	});
};
