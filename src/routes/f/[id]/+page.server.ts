import { error } from '@sveltejs/kit';
import { fileClause, isSteward, recordClause } from '#lib/server/access.ts';
import { all, one } from '#lib/server/db.ts';
import { requireFeature } from '#lib/server/features.ts';
import { listItems } from '#lib/server/items.ts';
import { hushWords } from '#lib/server/quotes.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const finding = await one<{
		id: string;
		statement: string;
		certainty: string;
		note: string;
		status: string;
		collection_id: string;
		updated_at: number;
		slug: string;
		title: string;
	}>(
		db,
		`SELECT finding.*, collection.slug, collection.title FROM finding
		 JOIN collection ON collection.id = finding.collection_id WHERE finding.id = ?`,
		[params.id]
	);
	if (!finding || (finding.status !== 'published' && !isSteward(viewer, finding.collection_id))) {
		error(404, 'We could not find that.');
	}
	await requireFeature(db, finding.collection_id, 'findings');
	const record = recordClause(viewer, 'item');
	const file = fileClause(viewer, 'item');
	// A quote comes from the file itself, so it follows file access.
	const found = await all<{
		id: string;
		item_id: string;
		page: number | null;
		quote: string | null;
		support: string;
		accession: string;
		item_title: string;
		date_text: string;
	}>(
		db,
		`SELECT evidence.id, evidence.item_id, evidence.page, evidence.support,
			CASE WHEN ${file.sql} THEN evidence.quote END AS quote,
			item.accession, item.title AS item_title, item.date_text
		 FROM evidence JOIN item ON item.id = evidence.item_id
		 WHERE evidence.finding_id = ? AND ${record.sql}`,
		[...file.params, finding.id, ...record.params]
	);
	const evidence = (isSteward(viewer, finding.collection_id) ? found : await hushWords(db, found, ['quote'])).map(({ item_id: _item, ...row }) => row);
	const items = await listItems(db, viewer, { ids: found.map((row) => row.item_id), limit: 100 });
	// The page says when published evidence is restricted. Drafts and withdrawn items are not counted.
	const total = await one<{ n: number }>(
		db,
		`SELECT COUNT(*) AS n FROM evidence JOIN item ON item.id = evidence.item_id
		 WHERE evidence.finding_id = ? AND item.status = 'published'`,
		[finding.id]
	);
	const looks = Object.fromEntries(items.map((item) => [item.accession, { thumb: item.thumb, kind: item.kind, noted: Boolean(item.noted) }]));
	return inTheirLanguage({ locals, url }, { finding, evidence, looks, hidden: Math.max(0, (total?.n ?? 0) - evidence.length) });
};
