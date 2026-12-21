import { all, one } from '#lib/server/db.ts';
import { collectionForSet, dublinCore, subjectsFor, xml, type CatalogRow } from '#lib/server/catalog.ts';
import { publicFields } from '#lib/server/fields.ts';
import type { RequestHandler } from './$types';

/** OAI-PMH 2.0, the protocol statewide and national libraries use to collect records. */

const PAGE = 100;
const utc = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

function envelope(origin: string, query: string, body: string) {
	return `<?xml version="1.0" encoding="UTF-8"?>
<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/ http://www.openarchives.org/OAI/2.0/OAI-PMH.xsd"><responseDate>${utc(Date.now())}</responseDate><request${query}>${xml(origin)}/oai</request>${body}</OAI-PMH>`;
}

const failure = (code: string, text: string) => `<error code="${code}">${xml(text)}</error>`;

function parseDate(value: string | null, end: boolean): number | null | 'bad' {
	if (!value) return null;
	if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$/.test(value)) return 'bad';
	const stamp = Date.parse(value.length === 10 ? `${value}T${end ? '23:59:59' : '00:00:00'}Z` : value);
	return Number.isNaN(stamp) ? 'bad' : stamp;
}

export const GET: RequestHandler = async ({ url, locals }) => {
	const db = locals.db;
	const origin = url.origin;
	const host = url.hostname;
	const params = url.searchParams;
	const verb = params.get('verb') ?? '';
	const attributes = [...params.entries()]
		.filter(([key]) => ['verb', 'identifier', 'metadataPrefix', 'from', 'until', 'set', 'resumptionToken'].includes(key))
		.map(([key, value]) => ` ${key}="${xml(value)}"`)
		.join('');

	const identifier = (accession: string) => `oai:${host}:${accession}`;
	const header = (row: CatalogRow, deleted: boolean) =>
		`<header${deleted ? ' status="deleted"' : ''}><identifier>${identifier(row.accession)}</identifier><datestamp>${utc(row.updated_at)}</datestamp><setSpec>${xml(row.slug)}</setSpec></header>`;
	const metadata = async (row: CatalogRow) =>
		`<metadata>${dublinCore(row, await subjectsFor(db, row.id), origin, await publicFields(db, row.id))}</metadata>`;

	let body: string;
	if (verb === 'Identify') {
		const earliest = await one<{ at: number | null }>(db, "SELECT MIN(published_at) AS at FROM item WHERE status = 'published'");
		body = `<Identify><repositoryName>${xml(locals.site.name)}</repositoryName><baseURL>${xml(origin)}/oai</baseURL><protocolVersion>2.0</protocolVersion><adminEmail>${xml(locals.site.contact.includes('@') ? locals.site.contact : `stewards@${host}`)}</adminEmail><earliestDatestamp>${utc(earliest?.at ?? Date.now())}</earliestDatestamp><deletedRecord>transient</deletedRecord><granularity>YYYY-MM-DDThh:mm:ssZ</granularity></Identify>`;
	} else if (verb === 'ListMetadataFormats') {
		body = `<ListMetadataFormats><metadataFormat><metadataPrefix>oai_dc</metadataPrefix><schema>http://www.openarchives.org/OAI/2.0/oai_dc.xsd</schema><metadataNamespace>http://www.openarchives.org/OAI/2.0/oai_dc/</metadataNamespace></metadataFormat></ListMetadataFormats>`;
	} else if (verb === 'ListSets') {
		const sets = await all<{ slug: string; title: string }>(db, 'SELECT slug, title FROM collection WHERE listed = 1 ORDER BY title');
		body = `<ListSets>${sets.map((set) => `<set><setSpec>${xml(set.slug)}</setSpec><setName>${xml(set.title)}</setName></set>`).join('')}</ListSets>`;
	} else if (verb === 'GetRecord') {
		const accession = (params.get('identifier') ?? '').replace(`oai:${host}:`, '');
		if (params.get('metadataPrefix') !== 'oai_dc') {
			body = failure('cannotDisseminateFormat', 'Only oai_dc is offered.');
		} else {
			const row = await one<CatalogRow>(
				db,
				`SELECT item.id, item.accession, item.title, item.summary, item.creator, item.publisher, item.date_text, item.kind,
					item.language, item.place, item.source, item.rights, item.local_id, item.series, item.updated_at, item.status,
					collection.slug, collection.title AS collection_title
				 FROM item JOIN collection ON collection.id = item.collection_id
				 WHERE item.accession = ? AND collection.listed = 1 AND item.record_access = 'public' AND item.published_at IS NOT NULL
					AND item.status IN ('published', 'withdrawn')`,
				[accession]
			);
			if (!row) body = failure('idDoesNotExist', 'No such record.');
			else if (row.status === 'withdrawn') body = `<GetRecord><record>${header(row, true)}</record></GetRecord>`;
			else body = `<GetRecord><record>${header(row, false)}${await metadata(row)}</record></GetRecord>`;
		}
	} else if (verb === 'ListRecords' || verb === 'ListIdentifiers') {
		let offset = 0;
		let prefix = params.get('metadataPrefix');
		let from = parseDate(params.get('from'), false);
		let until = parseDate(params.get('until'), true);
		let set = params.get('set');
		const token = params.get('resumptionToken');
		let bad: string | null = null;
		if (token) {
			try {
				const state = JSON.parse(atob(token));
				({ offset, prefix, from, until, set } = state);
			} catch {
				bad = failure('badResumptionToken', 'That token is not valid.');
			}
		}
		if (!bad && prefix !== 'oai_dc') bad = failure('cannotDisseminateFormat', 'Only oai_dc is offered.');
		if (!bad && (from === 'bad' || until === 'bad')) bad = failure('badArgument', 'Dates must look like 2026-01-31.');

		if (bad) {
			body = bad;
		} else {
			const where = ['collection.listed = 1', "item.record_access = 'public'", 'item.published_at IS NOT NULL', "item.status IN ('published', 'withdrawn')"];
			const values: (string | number)[] = [];
			if (typeof from === 'number') {
				where.push('item.updated_at >= ?');
				values.push(from);
			}
			if (typeof until === 'number') {
				where.push('item.updated_at <= ?');
				values.push(until);
			}
			if (set) {
				const collection = await collectionForSet(db, set);
				where.push('item.collection_id = ?');
				values.push(collection?.id ?? 'none');
			}
			const rows = await all<CatalogRow>(
				db,
				`SELECT item.id, item.accession, item.title, item.summary, item.creator, item.publisher, item.date_text, item.kind,
					item.language, item.place, item.source, item.rights, item.local_id, item.series, item.updated_at, item.status,
					collection.slug, collection.title AS collection_title
				 FROM item JOIN collection ON collection.id = item.collection_id
				 WHERE ${where.join(' AND ')} ORDER BY item.id LIMIT ? OFFSET ?`,
				[...values, PAGE + 1, offset]
			);
			if (rows.length === 0 && offset === 0) {
				body = failure('noRecordsMatch', 'Nothing matches.');
			} else {
				const page = rows.slice(0, PAGE);
				const entries = await Promise.all(
					page.map(async (row) => {
						const deleted = row.status === 'withdrawn';
						if (verb === 'ListIdentifiers') return header(row, deleted);
						return `<record>${header(row, deleted)}${deleted ? '' : await metadata(row)}</record>`;
					})
				);
				const next =
					rows.length > PAGE
						? `<resumptionToken>${btoa(JSON.stringify({ offset: offset + PAGE, prefix, from, until, set }))}</resumptionToken>`
						: '';
				body = `<${verb}>${entries.join('')}${next}</${verb}>`;
			}
		}
	} else {
		body = failure('badVerb', 'That verb is not one OAI-PMH defines.');
	}

	return new Response(envelope(origin, attributes, body), {
		headers: { 'Content-Type': 'text/xml; charset=utf-8' }
	});
};
