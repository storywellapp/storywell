import { recordClause } from '#lib/server/access.ts';
import { collectionBySlug } from '#lib/server/collections.ts';
import { all } from '#lib/server/db.ts';
import { requireFeature } from '#lib/server/features.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	await requireFeature(locals.db, collection.id, 'findings');
	const visible = recordClause(locals.viewer, 'item');
	const findings = await all<{ id: string; statement: string; certainty: string; sources: number }>(
		locals.db,
		`SELECT finding.id, finding.statement, finding.certainty,
			(SELECT COUNT(*) FROM evidence JOIN item ON item.id = evidence.item_id
			 WHERE evidence.finding_id = finding.id AND ${visible.sql}) AS sources
		 FROM finding WHERE finding.collection_id = ? AND finding.status = 'published'
		 ORDER BY CASE finding.certainty WHEN 'established' THEN 0 WHEN 'likely' THEN 1 WHEN 'disputed' THEN 2 ELSE 3 END,
			finding.updated_at DESC`,
		[...visible.params, collection.id]
	);
	return inTheirLanguage({ locals, url }, { collection: { slug: collection.slug, title: collection.title }, findings });
};
