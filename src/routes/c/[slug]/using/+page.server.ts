import { ANONYMOUS, recordClause } from '#lib/server/access.ts';
import { collectionBySlug } from '#lib/server/collections.ts';
import { all } from '#lib/server/db.ts';
import { readEmbedSites } from '#lib/shared/embed.ts';
import { creditOf } from '#lib/shared/basis.ts';
import { freeToUse } from '#lib/shared/vocab.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** What people may do with what is here, how to ask, and what to do if something here is theirs. */
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const seen = recordClause(ANONYMOUS);
	const rows = await all<{ rights: string; n: number; accession: string; title: string; creator: string; rights_holder: string; credit_line: string }>(
		locals.db,
		`SELECT rights, COUNT(*) AS n, MIN(accession) AS accession, title, creator, rights_holder, credit_line FROM item WHERE collection_id = ? AND ${seen.sql} GROUP BY rights`,
		[collection.id, ...seen.params]
	);
	const example = rows[0];
	return inTheirLanguage({ locals, url }, {
		collection: { slug: collection.slug, title: collection.title, use_words: collection.use_words, legal_contact: collection.legal_contact },
		all: rows.reduce((sum, row) => sum + row.n, 0),
		free: rows.filter((row) => freeToUse(row.rights)).reduce((sum, row) => sum + row.n, 0),
		credit: example ? creditOf(example, collection.title, locals.site.name) : '',
		address: example ? `${url.origin}/i/${example.accession}` : '',
		accession: example?.accession ?? '',
		lets_in: readEmbedSites(collection.embed_sites).length > 0
	});
};
