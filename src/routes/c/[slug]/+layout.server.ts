import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { menu } from '#lib/server/front.ts';
import type { LayoutServerLoad } from './$types';

/** The name of the collection and the parts it has, for the tabs on every one of its pages. */
export const load: LayoutServerLoad = async ({ locals, params }) => {
	const row = await collectionBySlug(locals.db, params.slug);
	const features = readFeatures(row.features);
	const has = await menu(locals.db, locals.viewer, [{ id: row.id, slug: row.slug, title: row.title, summary: row.summary, features }]);
	return { tabs: { slug: row.slug, title: row.title, ...has, names: features.names, findings: features.findings } };
};
