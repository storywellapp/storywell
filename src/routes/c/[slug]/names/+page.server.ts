import { recordClause } from '#lib/server/access.ts';
import { collectionBySlug } from '#lib/server/collections.ts';
import { all } from '#lib/server/db.ts';
import { personClause, searchNames } from '#lib/server/search.ts';
import { requireFeature } from '#lib/server/features.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const collection = await collectionBySlug(db, params.slug);
	await requireFeature(db, collection.id, 'names');
	const query = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
	const access = personClause(viewer);
	const visible = recordClause(viewer, 'item');
	const [matches, people] = await Promise.all([
		query ? searchNames(db, viewer, query, { collectionId: collection.id, limit: 40 }) : Promise.resolve([]),
		all<{ id: string; name: string; born: string; died: string; summary: string; mentions: number }>(
			db,
			`SELECT person.id, person.name, person.born, person.died, person.summary,
				(SELECT COUNT(*) FROM mention JOIN item ON item.id = mention.item_id
				 WHERE mention.person_id = person.id AND item.status = 'published' AND ${visible.sql}) AS mentions
			 FROM person WHERE person.collection_id = ? AND ${access.sql}
			 ORDER BY person.name COLLATE NOCASE LIMIT 500`,
			[...visible.params, collection.id, ...access.params]
		)
	]);
	return inTheirLanguage({ locals, url }, { collection: { slug: collection.slug, title: collection.title }, query, matches, people });
};
