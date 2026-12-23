import { error } from '@sveltejs/kit';
import { fileClause, isSteward, recordClause } from '#lib/server/access.ts';
import { all, one } from '#lib/server/db.ts';
import { listItems } from '#lib/server/items.ts';
import { hushWords } from '#lib/server/quotes.ts';
import { personClause } from '#lib/server/search.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const access = personClause(viewer);
	const person = await one<{
		id: string;
		name: string;
		born: string;
		died: string;
		summary: string;
		uri: string;
		collection_id: string;
		slug: string;
		title: string;
	}>(
		db,
		`SELECT person.id, person.name, person.born, person.died, person.summary, person.uri, person.collection_id,
			collection.slug, collection.title
		 FROM person JOIN collection ON collection.id = person.collection_id
		 WHERE person.id = ? AND ${access.sql}`,
		[params.id, ...access.params]
	);
	if (!person) error(404, 'We could not find that.');
	const clause = recordClause(viewer, 'item');
	const file = fileClause(viewer, 'item');
	const [names, found] = await Promise.all([
		all<{ name: string }>(db, 'SELECT name FROM person_name WHERE person_id = ? ORDER BY name', [person.id]),
		// What is written in a record is file content, so it follows file access.
		all<{ item_id: string; accession: string; title: string; date_text: string; page: number | null; as_written: string | null; reading: string; note: string | null }>(
			db,
			`SELECT mention.item_id, item.accession, item.title, item.date_text, mention.reading,
				CASE WHEN ${file.sql} THEN mention.page END AS page,
				CASE WHEN ${file.sql} THEN mention.as_written END AS as_written,
				CASE WHEN ${file.sql} THEN mention.note END AS note
			 FROM mention JOIN item ON item.id = mention.item_id
			 WHERE mention.person_id = ? AND ${clause.sql} AND item.status = 'published'
			 ORDER BY item.date_sort IS NULL, item.date_sort`,
			[...file.params, ...file.params, ...file.params, person.id, ...clause.params]
		)
	]);
	const [items, company] = await Promise.all([
		listItems(db, viewer, { ids: found.map((row) => row.item_id), limit: 200 }),
		// Two names in one record show what is written in it, so this follows file access too.
		all<{ id: string; name: string; n: number }>(
			db,
			`SELECT person.id, person.name, COUNT(DISTINCT other.item_id) AS n FROM mention mine
			 JOIN mention other ON other.item_id = mine.item_id AND other.person_id != mine.person_id
			 JOIN person ON person.id = other.person_id JOIN item ON item.id = mine.item_id
			 WHERE mine.person_id = ? AND item.status = 'published' AND ${clause.sql} AND ${file.sql} AND ${access.sql}
			 GROUP BY person.id ORDER BY n DESC, person.name LIMIT 24`,
			[person.id, ...clause.params, ...file.params, ...access.params]
		)
	]);
	const records = (isSteward(viewer, person.collection_id) ? found : await hushWords(db, found, ['as_written', 'note'])).map(({ item_id: _item, ...row }) => row);
	return inTheirLanguage({ locals, url }, { person, spellings: names.map((n) => n.name).filter((n) => n !== person.name), records, items, company });
};
