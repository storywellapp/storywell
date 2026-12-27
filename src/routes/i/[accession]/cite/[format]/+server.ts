import { error } from '@sveltejs/kit';
import { canSeeRecord, loadItemCircles } from '#lib/server/access.ts';
import { one } from '#lib/server/db.ts';
import type { ItemRow } from '#lib/server/items.ts';
import { creditOf } from '#lib/shared/basis.ts';
import { toBibtex, toCsl, toRis, type CiteSource } from '#lib/shared/cite-files.ts';
import { rightsLabel, rightsUri } from '#lib/shared/vocab.ts';
import type { RequestHandler } from './$types';

const FORMATS: Record<string, { mime: string; write: (item: CiteSource) => string }> = {
	ris: { mime: 'application/x-research-info-systems', write: toRis },
	bib: { mime: 'application/x-bibtex', write: toBibtex },
	json: { mime: 'application/vnd.citationstyles.csl+json', write: (item) => JSON.stringify([toCsl(item)], null, 2) }
};

/** The citation of one item as a file, for whoever may read its record. It holds what the page says and nothing else. */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	const format = FORMATS[params.format];
	const item = format && (await one<ItemRow>(locals.db, 'SELECT * FROM item WHERE accession = ?', [params.accession]));
	if (!item || !canSeeRecord(locals.viewer, item, await loadItemCircles(locals.db, item.id)) || item.status === 'withdrawn') error(404, 'We could not find that.');
	const collection = await one<{ title: string }>(locals.db, 'SELECT title FROM collection WHERE id = ?', [item.collection_id]);
	const body = format.write({
		accession: item.accession,
		local_id: item.local_id,
		title: item.title,
		kind: item.kind,
		creator: item.creator,
		date_text: item.date_text,
		collection: collection?.title ?? '',
		archive: locals.site.name,
		url: `${url.origin}/i/${item.accession}`,
		summary: item.summary,
		language: item.language,
		place: item.place,
		publisher: item.publisher,
		rights: `${rightsLabel(item.rights)}, ${rightsUri(item.rights)}`,
		credit: creditOf(item, collection?.title ?? '', locals.site.name)
	});
	return new Response(body, {
		headers: {
			'Content-Type': `${format.mime}; charset=utf-8`,
			'Content-Disposition': `attachment; filename="${item.accession.replace(/[^A-Za-z0-9.-]/g, '-')}.${params.format}"`,
			'Cache-Control': 'private, no-cache'
		}
	});
};
