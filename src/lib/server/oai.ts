import { all, one, run } from './db.ts';
import { xml, type CatalogRow } from './catalog.ts';
import { publicFieldsFor, type OwnFact } from './fields.ts';
import { publicFiles, type PublicFile } from './public-files.ts';
import { showsInViewer } from './iiif.ts';
import type { Site } from './site.ts';
import { publicLinksFor, type LinkedItem } from './links.ts';
import { citations, plainText } from '../shared/cite.ts';
import { dcmiType, exactDate } from '../shared/describe.ts';
import { FIELD_TERMS, NEEDS_LABEL } from '../shared/dublin-core.js';
import { isLicense, kindLabel, rightsUri } from '../shared/vocab.ts';

/**
 * OAI-PMH 2.0, the protocol statewide and national libraries use to collect
 * records: http://www.openarchives.org/OAI/openarchivesprotocol.html
 *
 * A record is announced as deleted when it was public and no longer is: taken
 * down, closed to the public, sent back to draft, taken off the public lists,
 * or removed for good. The announcement is its number and a date, nothing
 * else. The table `harvested` holds the numbers that were handed out, and
 * `item.public_at` says when anyone could first see an item, so nothing that
 * was never public is ever mentioned.
 */

const PAGE = 100;
const VERBS: Record<string, { needs: string[]; may: string[] }> = {
	Identify: { needs: [], may: [] },
	ListMetadataFormats: { needs: [], may: ['identifier'] },
	ListSets: { needs: [], may: ['resumptionToken'] },
	GetRecord: { needs: ['identifier', 'metadataPrefix'], may: [] },
	ListIdentifiers: { needs: ['metadataPrefix'], may: ['from', 'until', 'set', 'resumptionToken'] },
	ListRecords: { needs: ['metadataPrefix'], may: ['from', 'until', 'set', 'resumptionToken'] }
};

const FORMATS: Record<string, { schema: string; namespace: string }> = {
	oai_dc: { schema: 'http://www.openarchives.org/OAI/2.0/oai_dc.xsd', namespace: 'http://www.openarchives.org/OAI/2.0/oai_dc/' },
	oai_qdc: { schema: 'http://worldcat.org/xmlschemas/qdc/1.0/qdc-1.0.xsd', namespace: 'http://worldcat.org/xmlschemas/qdc-1.0/' }
};

const LIVE = `item.status = 'published' AND item.record_access = 'public' AND collection.listed = 1`;
const TAKEN_DOWN = `item.status = 'withdrawn' AND item.record_access = 'public' AND item.public_at IS NOT NULL AND collection.listed = 1`;
const OF_COLLECTION = 'FROM item JOIN collection ON collection.id = item.collection_id';

/** Every record a harvester should know of, one row each, with the date it last changed. */
const FEED = `feed AS (
	SELECT item.id, item.accession, item.collection_id, MAX(item.updated_at, COALESCE(seen.back_at, 0)) AS stamp, item.status = 'withdrawn' AS deleted
	${OF_COLLECTION} LEFT JOIN harvested seen ON seen.item_id = item.id WHERE (${LIVE}) OR (${TAKEN_DOWN})
	UNION ALL
	SELECT harvested.item_id, harvested.accession, harvested.collection_id, harvested.gone_at, 1 FROM harvested
	WHERE harvested.gone_at IS NOT NULL AND NOT EXISTS (SELECT 1 ${OF_COLLECTION} WHERE item.id = harvested.item_id AND ((${LIVE}) OR (${TAKEN_DOWN})))
)`;

interface FeedRow {
	id: string;
	accession: string;
	stamp: number;
	deleted: number;
	slug: string | null;
}

class Refusal extends Error {
	code: string;
	constructor(code: string, message: string) {
		super(message);
		this.code = code;
	}
}

const utc = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Reads a date the way the protocol writes it. Both ends of a range are included. */
function parseDate(value: string | null, end: boolean): number | null {
	if (value === null) return null;
	const day = /^\d{4}-\d{2}-\d{2}$/.test(value);
	const stamp = day || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) ? Date.parse(day ? `${value}T00:00:00Z` : value) : NaN;
	if (Number.isNaN(stamp) || !utc(stamp).startsWith(value)) throw new Refusal('badArgument', 'Dates must look like 2026-01-31 or 2026-01-31T09:00:00Z.');
	return end ? stamp + (day ? 86400000 : 1000) - 1 : stamp;
}

/** Where a long list left off. It holds nothing secret, and is checked when it comes back. */
interface Token {
	after: string;
	cursor: number;
	total: number;
	prefix: string;
	from: number | null;
	until: number | null;
	set: string | null;
}

const writeToken = (token: Token) => btoa(JSON.stringify(token)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

function readToken(value: string): Token {
	try {
		const token = JSON.parse(atob(value.replaceAll('-', '+').replaceAll('_', '/')));
		const number = (part: unknown) => part === null || Number.isSafeInteger(part);
		if (
			typeof token.after === 'string' &&
			token.prefix in FORMATS &&
			Number.isSafeInteger(token.cursor) &&
			token.cursor > 0 &&
			Number.isSafeInteger(token.total) &&
			number(token.from) &&
			number(token.until) &&
			(token.set === null || typeof token.set === 'string')
		) {
			return token;
		}
	} catch {
		// Falls through to the refusal below.
	}
	throw new Refusal('badResumptionToken', 'That token is not one this archive gave out.');
}

/** Notes which records stopped being public since they were handed out, and which came back. */
async function noticeChanges(db: D1Database) {
	const live = `EXISTS (SELECT 1 ${OF_COLLECTION} WHERE item.id = harvested.item_id AND ${LIVE})`;
	await db.batch([
		db.prepare(`UPDATE harvested SET gone_at = ? WHERE gone_at IS NULL AND NOT ${live}`).bind(Date.now()),
		db.prepare(`UPDATE harvested SET gone_at = NULL, back_at = ? WHERE gone_at IS NOT NULL AND ${live}`).bind(Date.now())
	]);
}

async function remember(db: D1Database, ids: string[]) {
	if (ids.length === 0) return;
	await run(
		db,
		`INSERT INTO harvested (item_id, accession, collection_id)
		 SELECT id, accession, collection_id FROM item WHERE id IN (SELECT value FROM json_each(?)) ON CONFLICT DO NOTHING`,
		[JSON.stringify(ids)]
	);
}

export async function answerOai(db: D1Database, site: Site, origin: string, params: URLSearchParams): Promise<string> {
	const given = [...params.keys()];
	let attributes = given.map((key) => ` ${key}="${xml(params.get(key) ?? '')}"`).join('');
	let body: string;
	try {
		body = await answer(db, site, origin, params, given);
	} catch (problem) {
		if (!(problem instanceof Refusal)) throw problem;
		// The protocol asks for a bare request element when the question itself was wrong.
		if (problem.code === 'badVerb' || problem.code === 'badArgument') attributes = '';
		body = `<error code="${problem.code}">${xml(problem.message)}</error>`;
	}
	return `<?xml version="1.0" encoding="UTF-8"?>
<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/ http://www.openarchives.org/OAI/2.0/OAI-PMH.xsd"><responseDate>${utc(Date.now())}</responseDate><request${attributes}>${xml(origin)}/oai</request>${body}</OAI-PMH>`;
}

async function answer(db: D1Database, site: Site, origin: string, params: URLSearchParams, given: string[]): Promise<string> {
	const host = new URL(origin).hostname;
	const verb = params.get('verb') ?? '';
	const rule = Object.hasOwn(VERBS, verb) ? VERBS[verb] : null;
	if (!rule || params.getAll('verb').length > 1) throw new Refusal('badVerb', 'That verb is not one OAI-PMH defines.');
	if (new Set(given).size !== given.length) throw new Refusal('badArgument', 'An argument was given twice.');
	const known = ['verb', ...rule.needs, ...rule.may];
	const strange = given.find((key) => !known.includes(key));
	if (strange) throw new Refusal('badArgument', `${verb} does not take the argument "${strange.slice(0, 40)}".`);
	const resuming = params.get('resumptionToken');
	if (resuming !== null) {
		if (given.length > 2) throw new Refusal('badArgument', 'A resumptionToken is sent on its own.');
	} else {
		const absent = rule.needs.find((key) => !params.get(key));
		if (absent) throw new Refusal('badArgument', `${verb} needs the argument "${absent}".`);
	}

	const identifier = (accession: string) => `oai:${host}:${accession}`;
	const accessionOf = (value: string) => (value.startsWith(`oai:${host}:`) ? value.slice(`oai:${host}:`.length) : '');
	const header = (row: FeedRow) =>
		`<header${row.deleted ? ' status="deleted"' : ''}><identifier>${xml(identifier(row.accession))}</identifier><datestamp>${utc(row.stamp)}</datestamp>${row.slug ? `<setSpec>${xml(row.slug)}</setSpec>` : ''}</header>`;
	const feedRow = (accession: string) =>
		one<FeedRow>(
			db,
			`WITH ${FEED} SELECT feed.id, feed.accession, feed.stamp, feed.deleted, collection.slug FROM feed
			 LEFT JOIN collection ON collection.id = feed.collection_id AND collection.listed = 1 WHERE feed.accession = ? ORDER BY feed.deleted, feed.stamp DESC LIMIT 1`,
			[accession]
		);
	const records = async (rows: FeedRow[], prefix: string) => {
		const live = rows.filter((row) => !row.deleted).map((row) => row.id);
		const metadata = await describe(db, live, prefix, origin, site.name);
		await remember(db, live);
		return rows.map((row) => `<record>${header(row)}${row.deleted ? '' : `<metadata>${metadata.get(row.id) ?? ''}</metadata>`}</record>`).join('');
	};

	if (verb === 'Identify') {
		const earliest = await one<{ at: number | null }>(
			db,
			`WITH ${FEED} SELECT MIN(MIN(feed.stamp), COALESCE(MIN(item.published_at), MIN(feed.stamp))) AS at FROM feed LEFT JOIN item ON item.id = feed.id`
		);
		const sample = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/i.test(host) ? await one<{ accession: string }>(db, `SELECT item.accession ${OF_COLLECTION} WHERE ${LIVE} ORDER BY item.id LIMIT 1`) : null;
		return `<Identify><repositoryName>${xml(site.name)}</repositoryName><baseURL>${xml(origin)}/oai</baseURL><protocolVersion>2.0</protocolVersion><adminEmail>${xml(/^\S+@\S+\.\S+$/.test(site.contact) ? site.contact : `stewards@${host}`)}</adminEmail><earliestDatestamp>${utc(earliest?.at ?? Date.now())}</earliestDatestamp><deletedRecord>persistent</deletedRecord><granularity>YYYY-MM-DDThh:mm:ssZ</granularity>${
			sample
				? `<description><oai-identifier xmlns="http://www.openarchives.org/OAI/2.0/oai-identifier" xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/oai-identifier http://www.openarchives.org/OAI/2.0/oai-identifier.xsd"><scheme>oai</scheme><repositoryIdentifier>${xml(host)}</repositoryIdentifier><delimiter>:</delimiter><sampleIdentifier>${xml(identifier(sample.accession))}</sampleIdentifier></oai-identifier></description>`
				: ''
		}</Identify>`;
	}

	if (verb === 'ListMetadataFormats') {
		const asked = params.get('identifier');
		if (asked !== null) {
			const row = await feedRow(accessionOf(asked));
			if (!row || row.deleted) throw new Refusal('idDoesNotExist', 'No such record.');
		}
		return `<ListMetadataFormats>${Object.entries(FORMATS)
			.map(([prefix, format]) => `<metadataFormat><metadataPrefix>${prefix}</metadataPrefix><schema>${format.schema}</schema><metadataNamespace>${format.namespace}</metadataNamespace></metadataFormat>`)
			.join('')}</ListMetadataFormats>`;
	}

	if (verb === 'ListSets') {
		// The whole list always fits in one answer, so no token is ever given out.
		if (resuming !== null) throw new Refusal('badResumptionToken', 'That token is not one this archive gave out.');
		const sets = await all<{ slug: string; title: string; summary: string }>(db, 'SELECT slug, title, summary FROM collection WHERE listed = 1 ORDER BY title');
		if (sets.length === 0) throw new Refusal('noSetHierarchy', 'There are no collections to list.');
		return `<ListSets>${sets
			.map(
				(set) =>
					`<set><setSpec>${xml(set.slug)}</setSpec><setName>${xml(set.title)}</setName>${set.summary ? `<setDescription>${wrap('oai_dc', field('dc:description', set.summary))}</setDescription>` : ''}</set>`
			)
			.join('')}</ListSets>`;
	}

	if (verb === 'GetRecord') {
		const prefix = params.get('metadataPrefix')!;
		if (!Object.hasOwn(FORMATS, prefix)) throw new Refusal('cannotDisseminateFormat', 'This archive offers oai_dc and oai_qdc.');
		await noticeChanges(db);
		const row = await feedRow(accessionOf(params.get('identifier')!));
		if (!row) throw new Refusal('idDoesNotExist', 'No such record.');
		return `<GetRecord>${await records([row], prefix)}</GetRecord>`;
	}

	let token: Token;
	if (resuming !== null) {
		token = readToken(resuming);
	} else {
		const prefix = params.get('metadataPrefix')!;
		if (!Object.hasOwn(FORMATS, prefix)) throw new Refusal('cannotDisseminateFormat', 'This archive offers oai_dc and oai_qdc.');
		const [first, last] = [params.get('from'), params.get('until')];
		if (first && last && first.length !== last.length) throw new Refusal('badArgument', 'Write both dates the same way, with or without a time.');
		const from = parseDate(first, false);
		const until = parseDate(last, true);
		if (from !== null && until !== null && from > until) throw new Refusal('badArgument', 'The first date is after the last one.');
		token = { after: '', cursor: 0, total: 0, prefix, from, until, set: params.get('set') };
		await noticeChanges(db);
	}

	const where = ['1 = 1'];
	const values: (string | number)[] = [];
	if (token.from !== null) {
		where.push('feed.stamp >= ?');
		values.push(token.from);
	}
	if (token.until !== null) {
		where.push('feed.stamp <= ?');
		values.push(token.until);
	}
	if (token.set !== null) {
		where.push('collection.slug = ?');
		values.push(token.set);
	}
	const source = `FROM feed LEFT JOIN collection ON collection.id = feed.collection_id AND collection.listed = 1 WHERE ${where.join(' AND ')}`;
	if (token.cursor === 0) {
		token.total = (await one<{ n: number }>(db, `WITH ${FEED} SELECT COUNT(*) AS n ${source}`, values))?.n ?? 0;
		if (token.total === 0) throw new Refusal('noRecordsMatch', 'Nothing matches.');
	}
	// Going on from the last id, and not from a count, means that a record
	// published or taken down halfway through never makes another be skipped.
	const rows = await all<FeedRow>(
		db,
		`WITH ${FEED} SELECT feed.id, feed.accession, feed.stamp, feed.deleted, collection.slug ${source} AND feed.id > ? ORDER BY feed.id LIMIT ?`,
		[...values, token.after, PAGE + 1]
	);
	if (rows.length === 0) throw new Refusal('badResumptionToken', 'There is nothing after that token.');
	const page = rows.slice(0, PAGE);
	let list: string;
	if (verb === 'ListIdentifiers') {
		await remember(db, page.filter((row) => !row.deleted).map((row) => row.id));
		list = page.map(header).join('');
	} else {
		list = await records(page, token.prefix);
	}
	const size = `completeListSize="${Math.max(token.total, token.cursor + rows.length)}" cursor="${token.cursor}"`;
	const more = rows.length > PAGE;
	const next = more
		? `<resumptionToken ${size}>${writeToken({ ...token, after: page[page.length - 1].id, cursor: token.cursor + PAGE })}</resumptionToken>`
		: token.cursor > 0
			? `<resumptionToken ${size}/>`
			: '';
	return `<${verb}>${list}${next}</${verb}>`;
}

const field = (name: string, value: string | null | undefined) => (value ? `<${name}>${xml(value)}</${name}>` : '');

function wrap(prefix: string, fields: string): string {
	const dc = 'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';
	const { schema, namespace } = FORMATS[prefix];
	return prefix === 'oai_dc'
		? `<oai_dc:dc xmlns:oai_dc="${namespace}" ${dc} xsi:schemaLocation="${namespace} ${schema}">${fields}</oai_dc:dc>`
		: `<oai_qdc:qualifieddc xmlns:oai_qdc="${namespace}" xmlns:dcterms="http://purl.org/dc/terms/" ${dc} xsi:schemaLocation="${namespace} ${schema}">${fields}</oai_qdc:qualifieddc>`;
}

export type Described = CatalogRow & { description: string; rights_holder: string; rights_note: string; embed_sites: string };

/** The metadata of many public records at once, with as few questions to the database as possible. */
async function describe(db: D1Database, ids: string[], prefix: string, origin: string, archive: string): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	if (ids.length === 0) return out;
	const list = JSON.stringify(ids);
	const [rows, subjects, files, own, links] = await Promise.all([
		all<Described>(
			db,
			`SELECT item.*, collection.slug, collection.title AS collection_title, collection.embed_sites ${OF_COLLECTION}
			 WHERE item.id IN (SELECT value FROM json_each(?)) AND ${LIVE}`,
			[list]
		),
		all<{ item_id: string; subject: string; uri: string }>(db, 'SELECT item_id, subject, uri FROM item_subject WHERE item_id IN (SELECT value FROM json_each(?)) ORDER BY subject', [list]),
		publicFiles(db, ids),
		publicFieldsFor(db, ids),
		publicLinksFor(db, ids)
	]);
	const words = new Map<string, string[]>();
	const uris = new Map<string, string[]>();
	for (const { item_id, subject, uri } of subjects) {
		words.set(item_id, [...(words.get(item_id) ?? []), subject]);
		if (uri) uris.set(item_id, [...(uris.get(item_id) ?? []), uri]);
	}
	for (const row of rows) out.set(row.id, wrap(prefix, dublinCore(row, words.get(row.id) ?? [], files.get(row.id) ?? [], own.get(row.id) ?? [], prefix, origin, archive, { links: links.get(row.id), terms: uris.get(row.id) })));
	return out;
}

/** The fifteen words of simple Dublin Core. Each finer one falls under one of them. */
const SIMPLE: Record<string, string> = {
	medium: 'format', extent: 'format', temporal: 'coverage', spatial: 'coverage', isPartOf: 'relation', hasPart: 'relation', isReferencedBy: 'relation',
	accessRights: 'rights', provenance: 'description', bibliographicCitation: 'description'
};
const BASE = new Set(['contributor', 'description', 'identifier', 'relation', 'source']);

/** A fact from one of the collection's own fields, under the word that means it. */
function ownElement(fact: OwnFact, prefix: string): string {
	const term = FIELD_TERMS[fact.standard || fact.key] ?? 'dcterms:description';
	const name = term.slice('dcterms:'.length);
	const plain = prefix === 'oai_dc' ? (SIMPLE[name] ?? name) : name;
	// Where many kinds of fact share a word, each says which it is.
	const value = NEEDS_LABEL.has(term) || (plain === 'description' && name !== 'description') ? `${fact.label}: ${fact.value}` : fact.value;
	return field(prefix === 'oai_dc' || BASE.has(plain) ? `dc:${plain}` : `dcterms:${plain}`, value);
}

function linkElement(link: LinkedItem, prefix: string, origin: string): string {
	const name = link.dc.slice('dcterms:'.length);
	return field(prefix === 'oai_dc' || name === 'relation' ? 'dc:relation' : `dcterms:${name}`, `${origin}/i/${link.accession}`);
}

/**
 * One public record in Dublin Core. `own` must come from `publicFieldsFor`, which never returns a private field,
 * and `more.links` from `publicLinksFor`, which never names an item that is closed.
 */
export function dublinCore(
	row: Described,
	subjects: string[],
	files: PublicFile[],
	own: OwnFact[],
	prefix: string,
	origin: string,
	archive: string,
	more: { links?: LinkedItem[]; terms?: string[] } = {}
): string {
	const url = `${origin}/i/${row.accession}`;
	const originals = files.filter((file) => !file.thumb);
	const thumb = files.find((file) => file.thumb);
	const thumbUrl = thumb ? `${origin}/file/${thumb.id}/${encodeURIComponent(thumb.name)}` : null;
	const formats = [...new Set(originals.map((file) => file.mime))];
	const type = dcmiType(row.kind, formats);
	const date = exactDate(row.date_text) ?? row.date_text;
	const shared = [
		field('dc:title', row.title),
		field('dc:creator', row.creator),
		...subjects.map((subject) => field('dc:subject', subject)),
		field('dc:description', row.summary),
		row.description !== row.summary ? field('dc:description', row.description) : '',
		...own.map((fact) => ownElement(fact, prefix)),
		field('dc:publisher', row.publisher)
	];
	const links = (more.links ?? []).map((link) => linkElement(link, prefix, origin));
	if (prefix === 'oai_dc') {
		return [
			...shared,
			field('dc:date', date),
			field('dc:type', type),
			...formats.map((mime) => field('dc:format', mime)),
			field('dc:identifier', url),
			field('dc:identifier', row.local_id),
			field('dc:source', row.source),
			field('dc:language', row.language),
			field('dc:relation', row.collection_title),
			field('dc:relation', row.series),
			field('dc:relation', thumbUrl),
			...links,
			field('dc:coverage', row.place),
			field('dc:rights', rightsUri(row.rights)),
			field('dc:rights', row.rights_note)
		].join('');
	}
	const [chicago] = citations({ ...row, collection: row.collection_title, archive, url });
	return [
		...shared,
		field('dcterms:created', date),
		field('dc:type', type),
		own.some((fact) => (fact.standard || fact.key) === 'medium') ? '' : field('dcterms:medium', kindLabel(row.kind).toLowerCase()),
		...(more.terms ?? []).map((uri) => field('dc:subject', uri)),
		...formats.map((mime) => field('dc:format', mime)),
		field('dc:identifier', url),
		field('dcterms:identifier', row.accession),
		field('dcterms:identifier', row.local_id),
		field('dcterms:bibliographicCitation', plainText(chicago.runs)),
		field('dc:source', row.source),
		field('dc:language', row.language),
		field('dcterms:spatial', row.place),
		field('dcterms:isPartOf', row.collection_title),
		field('dcterms:isPartOf', row.series),
		...links,
		field('dcterms:provenance', archive),
		field('dcterms:hasFormat', thumbUrl),
		showsInViewer(row.embed_sites, files) ? field('dcterms:isReferencedBy', `${origin}/iiif/${row.accession}/manifest.json`) : '',
		field('dc:rights', rightsUri(row.rights)),
		field('dc:rights', row.rights_note),
		isLicense(row.rights) ? field('dcterms:license', rightsUri(row.rights)) : '',
		field('dcterms:rightsHolder', row.rights_holder)
	].join('');
}
