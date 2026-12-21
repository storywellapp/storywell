import { all, placeholders } from '#lib/server/db.ts';
import { readFeatures } from '#lib/shared/features.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	const { db, site, viewer } = locals;
	const collections = site.ready
		? await all<{ id: string; slug: string; title: string; summary: string; features: string }>(
				db,
				`SELECT id, slug, title, summary, features FROM collection
				 WHERE listed = 1 OR id IN (${placeholders(viewer.steward)}) ORDER BY title COLLATE NOCASE`,
				viewer.steward
			)
		: [];
	return {
		site,
		collections: collections.map((collection) => ({ ...collection, features: readFeatures(collection.features) })),
		viewer: {
			signedIn: viewer.memberId !== null,
			name: viewer.name,
			isOwner: viewer.isOwner,
			steward: viewer.steward,
			contributor: viewer.contributor,
			hasDesk: viewer.isOwner || viewer.steward.length > 0 || viewer.contributor.length > 0
		}
	};
};
