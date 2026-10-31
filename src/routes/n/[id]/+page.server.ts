import { error } from '@sveltejs/kit';
import { recordClause } from '#lib/server/access.ts';
import { all, one } from '#lib/server/db.ts';
import { personClause } from '#lib/server/search.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const { db, viewer } = locals;
	const access = personClause(viewer);
	const person = await one<{
		id: string;
		name: string;
		born: string;
		died: string;
		summary: string;
		collection_id: string;
		slug: string;
		title: string;
	}>(
		db,
		`SELECT person.id, person.name, person.born, person.died, person.summary, person.collection_id,
			collection.slug, collection.title
		 FROM person JOIN collection ON collection.id = person.collection_id
		 WHERE person.id = ? AND ${access.sql}`,
		[params.id, ...access.params]
	);
	if (!person) error(404, 'We could not find that.');
	const clause = recordClause(viewer, 'item');
	const [names, records] = await Promise.all([
		all<{ name: string }>(db, 'SELECT name FROM person_name WHERE person_id = ? ORDER BY name', [person.id]),
		all<{ accession: string; title: string; date_text: string; page: number | null; as_written: string; reading: string; note: string }>(
			db,
			`SELECT item.accession, item.title, item.date_text, mention.page, mention.as_written, mention.reading, mention.note
			 FROM mention JOIN item ON item.id = mention.item_id
			 WHERE mention.person_id = ? AND ${clause.sql} AND item.status = 'published'
			 ORDER BY item.date_sort IS NULL, item.date_sort`,
			[person.id, ...clause.params]
		)
	]);
	return { person, spellings: names.map((n) => n.name).filter((n) => n !== person.name), records };
};
