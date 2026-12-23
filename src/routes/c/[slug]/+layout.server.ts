import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { menu } from '#lib/server/front.ts';
import { translateInto } from '#lib/server/translations.ts';
import type { LayoutServerLoad } from './$types';

/** The name of the collection and the parts it has, for the tabs on every one of its pages. */
export const load: LayoutServerLoad = async ({ locals, params, url }) => {
	const row = await collectionBySlug(locals.db, params.slug);
	const features = readFeatures(row.features);
	const has = await menu(locals.db, locals.viewer, [{ id: row.id, slug: row.slug, title: row.title, summary: row.summary, features }]);
	const tabs = { slug: row.slug, title: row.title, ...has, names: features.names, findings: features.findings };
	return { tabs, translated_tabs: await translateInto({ locals, url }, tabs) };
};
