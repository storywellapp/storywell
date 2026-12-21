import { error } from '@sveltejs/kit';
import { ANONYMOUS, canSeeEntity, recordClause, type EntityAccess } from './access.ts';
import { all, one } from './db.ts';
import type { ItemRow } from './items.ts';
import { pictureSize, recordingLength, type Length, type Size } from './measure.ts';
import { allowsAnySite, openFileClause, publicFiles, readerFor, type PublicFile } from './public-files.ts';
import { creditLine } from '../shared/cite.ts';
import { exactDate } from '../shared/describe.ts';
import { kindLabel, rightsLabel, rightsUri } from '../shared/vocab.ts';

/**
 * IIIF Presentation API 3.0, https://iiif.io/api/presentation/3.0/
 *
 * The rule: a collection's manifests exist only while its stewards let every
 * website show it (embed_sites holds "*"), because a viewer can be anywhere.
 * Otherwise the address answers like any other missing page. Every answer is
 * what a visitor who has not signed in may see, whoever asks.
 */

const CONTEXT = 'http://iiif.io/api/presentation/3/context.json';
const PER_PAGE = 100;
/** Pictures heavier than this are shown from their web-size copy, with the original as a link. */
const HEAVY = 24 * 1024 * 1024;
const PICTURES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

const en = (text: string) => ({ en: [text] });
/** Words from the archive's own records, whose language nobody has stated. */
const asWritten = (...texts: string[]) => ({ none: texts });

export interface Place {
	origin: string;
	archive: string;
}

export function iiifJson(body: object): Response {
	return new Response(JSON.stringify(body), {
		headers: {
			'Content-Type': `application/ld+json;profile="${CONTEXT}"`,
			'Access-Control-Allow-Origin': '*',
			// Checked every time, so that taking something down works at once.
			'Cache-Control': 'no-cache',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}

const missing = (): never => error(404, 'We could not find that.');

const provider = ({ origin, archive }: Place) => [
	{
		id: `${origin}/`,
		type: 'Agent',
		label: asWritten(archive),
		homepage: [{ id: `${origin}/`, type: 'Text', label: asWritten(archive), format: 'text/html' }]
	}
];

const fileUrl = (origin: string, file: PublicFile, web = false) =>
	`${origin}/iiif/file/${file.id}/${encodeURIComponent(web && file.web ? file.web.name : file.name)}${web && file.web ? '?size=web' : ''}`;

/** A file with what was learned about its size or length. */
export type Measured = PublicFile & { picture: Size | null; recording: Length | null };

export interface ManifestFacts {
	item: Pick<
		ItemRow,
		'accession' | 'title' | 'title_as_found' | 'kind' | 'summary' | 'description' | 'creator' | 'publisher' | 'date_text' | 'place' | 'source' | 'series' | 'rights' | 'rights_holder' | 'rights_note' | 'content_note' | 'alt_text'
	>;
	collection: { slug: string; title: string; listed: number };
	subjects: string[];
	/** Facts the organization keeps and has chosen to show. */
	fields: { label: string; value: string }[];
	files: Measured[];
	/** Recordings with a transcript that anyone may read. */
	captioned: string[];
}

/** Null when there is nothing a viewer could show. */
export function buildManifest(facts: ManifestFacts, place: Place): object | null {
	const { item, collection } = facts;
	const { origin } = place;
	const id = `${origin}/iiif/${item.accession}/manifest.json`;
	const base = `${origin}/iiif/${item.accession}`;
	const originals = facts.files.filter((file) => !file.thumb);
	const thumb = facts.files.find((file) => file.thumb);

	const pictures = originals.filter((file) => file.picture);
	const canvases: object[] = [];
	const painted = new Set<string>();
	const canvas = (file: Measured, shape: object, body: object, label: object, more: object = {}) => {
		const canvasId = `${base}/canvas/${file.id}`;
		painted.add(file.id);
		canvases.push({
			id: canvasId,
			type: 'Canvas',
			label,
			...shape,
			...more,
			items: [
				{
					id: `${canvasId}/page`,
					type: 'AnnotationPage',
					items: [{ id: `${canvasId}/annotation`, type: 'Annotation', motivation: 'painting', body, target: canvasId }]
				}
			]
		});
	};

	for (const file of originals) {
		if (file.picture) {
			const plain = PICTURES.includes(file.mime) && (file.size <= HEAVY || !file.web);
			const number = pictures.indexOf(file) + 1;
			const body = plain
				? { id: fileUrl(origin, file), type: 'Image', format: file.mime, ...file.picture }
				: { id: fileUrl(origin, file, true), type: 'Image', format: file.web!.mime, width: file.web!.width, height: file.web!.height };
			canvas(file, file.picture, body, pictures.length > 1 ? en(`Picture ${number} of ${pictures.length}`) : asWritten(item.title), {
				...(item.alt_text && number === 1 ? { summary: asWritten(item.alt_text) } : {}),
				...(file.web && plain ? { thumbnail: [{ id: fileUrl(origin, file, true), type: 'Image', format: file.web.mime, width: file.web.width, height: file.web.height }] } : {}),
				...(plain ? {} : { rendering: [link(origin, file)] })
			});
		} else if (file.recording) {
			const { seconds, width, height } = file.recording;
			const video = file.mime.startsWith('video/');
			const shape = video ? { width, height, duration: seconds } : { duration: seconds };
			const canvasId = `${base}/canvas/${file.id}`;
			canvas(file, shape, { id: fileUrl(origin, file), type: video ? 'Video' : 'Sound', format: file.mime, ...shape }, asWritten(item.title), {
				...(facts.captioned.includes(file.id)
					? {
							annotations: [
								{
									id: `${canvasId}/transcript`,
									type: 'AnnotationPage',
									items: [
										{
											id: `${canvasId}/transcript/annotation`,
											type: 'Annotation',
											motivation: 'supplementing',
											body: { id: `${base}/captions/${file.id}`, type: 'Text', format: 'text/vtt', label: en('Transcript') },
											target: canvasId
										}
									]
								}
							]
						}
					: {})
			});
		}
	}

	// A document with nothing else to show stands behind a picture of its first page, and says so.
	const document = originals.find((file) => file.mime === 'application/pdf');
	if (canvases.length === 0 && document && thumb?.picture) {
		canvas(thumb, thumb.picture, { id: fileUrl(origin, thumb), type: 'Image', format: thumb.mime, ...thumb.picture }, en('First page, small copy. Open the document to read it.'));
	}
	if (canvases.length === 0) return null;

	const rest = originals.filter((file) => !painted.has(file.id));
	const small = thumb?.picture ? { file: thumb, web: false, size: thumb.picture } : null;
	const facet = (label: string, ...values: string[]) => (values.some(Boolean) ? [{ label: en(label), value: asWritten(...values.filter(Boolean)) }] : []);
	const date = exactDate(item.date_text);

	return {
		'@context': CONTEXT,
		id,
		type: 'Manifest',
		label: asWritten(item.title),
		...(item.summary || item.content_note ? { summary: asWritten(...[item.content_note, item.summary].filter(Boolean)) } : {}),
		metadata: [
			...facet('Before you look', item.content_note),
			...facet('Number', item.accession),
			...facet('Kind', kindLabel(item.kind)),
			...facet('By', item.creator),
			...facet('Date', item.date_text),
			...facet('Publisher', item.publisher),
			...facet('Place', item.place),
			...facet('Title as found', item.title_as_found),
			...facet('Series', item.series),
			...facet('Description', item.description),
			...facet('Subjects', ...facts.subjects),
			...facts.fields.flatMap((field) => (field.value ? [{ label: asWritten(field.label), value: asWritten(field.value) }] : [])),
			...facet('Where it came from', item.source),
			...facet('Collection', collection.title),
			...facet('Rights', rightsLabel(item.rights), item.rights_holder, item.rights_note)
		],
		rights: rightsUri(item.rights),
		requiredStatement: {
			label: en('Credit'),
			value: asWritten(creditLine({ creator: item.creator, rights_holder: item.rights_holder, collection: collection.title, archive: place.archive }))
		},
		provider: provider(place),
		homepage: [{ id: `${origin}/i/${item.accession}`, type: 'Text', label: asWritten(item.title), format: 'text/html' }],
		...(small ? { thumbnail: [{ id: fileUrl(origin, small.file), type: 'Image', format: small.file.mime, ...small.size }] } : {}),
		...(date && !date.includes('/') ? { navDate: `${date.padEnd(10, '-01').slice(0, 10)}T00:00:00Z` } : {}),
		...(rest.length ? { rendering: rest.map((file) => link(origin, file)) } : {}),
		...(collection.listed
			? {
					seeAlso: [
						{
							id: `${origin}/oai?verb=GetRecord&metadataPrefix=oai_dc&identifier=${encodeURIComponent(`oai:${new URL(origin).hostname}:${item.accession}`)}`,
							type: 'Dataset',
							label: en('This record in Dublin Core'),
							format: 'text/xml',
							profile: 'http://www.openarchives.org/OAI/2.0/oai_dc/'
						}
					]
				}
			: {}),
		partOf: [{ id: `${origin}/iiif/collection/${collection.slug}`, type: 'Collection', label: asWritten(collection.title) }],
		items: canvases
	};
}

const link = (origin: string, file: PublicFile) => ({
	id: fileUrl(origin, file),
	type: file.mime.startsWith('image/') ? 'Image' : file.mime.startsWith('audio/') ? 'Sound' : file.mime.startsWith('video/') ? 'Video' : file.mime === 'application/pdf' || file.mime.startsWith('text/') ? 'Text' : 'Dataset',
	label: asWritten(file.name),
	format: file.mime
});

async function measure(env: Env, file: PublicFile): Promise<Measured> {
	const read = readerFor(env, file.sha256, file.size);
	if (file.mime.startsWith('image/') && file.mime !== 'image/svg+xml') {
		if (!PICTURES.includes(file.mime) && !file.web) return { ...file, picture: null, recording: null };
		const known = file.width && file.height ? { width: file.width, height: file.height } : null;
		const picture = known ?? (await pictureSize(read)) ?? (file.web ? { width: file.web.width, height: file.web.height } : null);
		return { ...file, picture, recording: null };
	}
	if (/^(audio|video)\//.test(file.mime)) {
		const recording = await recordingLength(read, file.size);
		return { ...file, picture: null, recording: file.mime.startsWith('video/') && !recording?.width ? null : recording };
	}
	return { ...file, picture: null, recording: null };
}

export async function itemManifest(env: Env, accession: string, place: Place): Promise<object> {
	const db = env.DB;
	const open = recordClause(ANONYMOUS, 'item');
	const item = await one<ItemRow & { slug: string; collection_title: string; listed: number; embed_sites: string }>(
		db,
		`SELECT item.*, collection.slug, collection.title AS collection_title, collection.listed, collection.embed_sites
		 FROM item JOIN collection ON collection.id = item.collection_id WHERE item.accession = ? AND ${open.sql}`,
		[accession, ...open.params]
	);
	if (!item || !allowsAnySite(item.embed_sites)) return missing();
	const [files, subjects, fields, captioned] = await Promise.all([
		publicFiles(db, [item.id]).then((found) => Promise.all((found.get(item.id) ?? []).map((file) => measure(env, file)))),
		all<{ subject: string }>(db, 'SELECT subject FROM item_subject WHERE item_id = ? ORDER BY subject', [item.id]),
		all<{ label: string; value: string }>(
			db,
			'SELECT field.label, item_field.value FROM item_field JOIN field ON field.id = item_field.field_id WHERE item_field.item_id = ? AND field.shown = 1 ORDER BY field.sort, field.label',
			[item.id]
		),
		all<{ file_id: string }>(db, 'SELECT DISTINCT file_id FROM cue WHERE item_id = ? AND restricted = 0', [item.id])
	]);
	const manifest = buildManifest(
		{
			item,
			collection: { slug: item.slug, title: item.collection_title, listed: item.listed },
			subjects: subjects.map((row) => row.subject),
			fields,
			files,
			captioned: captioned.map((row) => row.file_id)
		},
		place
	);
	return manifest ?? missing();
}

/** Whether an item page may point to a manifest. */
export async function hasManifest(db: D1Database, itemId: string): Promise<boolean> {
	const shown = showableClause();
	const record = recordClause(ANONYMOUS, 'item');
	const row = await one<{ embed_sites: string }>(
		db,
		`SELECT collection.embed_sites FROM item JOIN collection ON collection.id = item.collection_id
		 WHERE item.id = ? AND ${record.sql} AND ${shown.sql}`,
		[itemId, ...record.params, ...shown.params]
	);
	return row !== null && allowsAnySite(row.embed_sites);
}

/** The same answer for files already read. */
export const showsInViewer = (embedSites: string, files: PublicFile[]): boolean =>
	allowsAnySite(embedSites) &&
	files.some(
		(file) =>
			!file.thumb &&
			(/^(audio|video)\//.test(file.mime) ||
				PICTURES.includes(file.mime) ||
				(file.mime.startsWith('image/') && file.web !== null) ||
				(file.mime === 'application/pdf' && files.some((other) => other.thumb)))
	);

/** SQL for an item with at least one open file that a viewer can show. */
function showableClause() {
	const open = openFileClause();
	return {
		sql: `EXISTS (SELECT 1 FROM file LEFT JOIN access_copy copy ON copy.file_id = file.id
			JOIN blob ON blob.sha256 = COALESCE(copy.sha256, file.sha256)
			WHERE file.item_id = item.id AND file.role = 'original'
			AND (blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%' OR blob.mime IN (${PICTURES.map((mime) => `'${mime}'`).join(', ')})
				OR (blob.mime LIKE 'image/%' AND EXISTS (SELECT 1 FROM rendition WHERE rendition.file_id = file.id))
				OR (blob.mime = 'application/pdf' AND item.thumb_file_id IS NOT NULL))
			AND ${open.sql})`,
		params: open.params
	};
}

interface ListedManifest {
	id: string;
	accession: string;
	title: string;
}

async function manifestLinks(db: D1Database, rows: ListedManifest[], origin: string) {
	const files = await publicFiles(db, rows.map((row) => row.id));
	return rows.map((row) => {
		const thumb = files.get(row.id)?.find((file) => file.thumb);
		return {
			id: `${origin}/iiif/${row.accession}/manifest.json`,
			type: 'Manifest',
			label: asWritten(row.title),
			homepage: [{ id: `${origin}/i/${row.accession}`, type: 'Text', label: asWritten(row.title), format: 'text/html' }],
			...(thumb ? { thumbnail: [{ id: fileUrl(origin, thumb), type: 'Image', format: thumb.mime, ...(thumb.width && thumb.height ? { width: thumb.width, height: thumb.height } : {}) }] } : {})
		};
	});
}

/**
 * Every public item a viewer can show, in order of number. A large collection
 * opens as a list of smaller ones, a hundred items each, because the
 * specification has no pages of its own.
 */
export async function collectionList(db: D1Database, slug: string, page: number | null, place: Place): Promise<object> {
	const collection = await one<{ id: string; slug: string; title: string; summary: string; embed_sites: string }>(
		db,
		'SELECT id, slug, title, summary, embed_sites FROM collection WHERE slug = ?',
		[slug]
	);
	if (!collection || !allowsAnySite(collection.embed_sites)) return missing();
	const record = recordClause(ANONYMOUS, 'item');
	const shown = showableClause();
	const where = `item.collection_id = ? AND ${record.sql} AND ${shown.sql}`;
	const params = [collection.id, ...record.params, ...shown.params];
	const total = (await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM item WHERE ${where}`, params))?.n ?? 0;
	const pages = Math.ceil(total / PER_PAGE);
	const home = `${place.origin}/iiif/collection/${collection.slug}`;
	const about = {
		...(collection.summary ? { summary: asWritten(collection.summary) } : {}),
		provider: provider(place),
		homepage: [{ id: `${place.origin}/c/${collection.slug}`, type: 'Text', label: asWritten(collection.title), format: 'text/html' }]
	};
	const range = (number: number) => en(`${collection.title}, items ${(number - 1) * PER_PAGE + 1} to ${Math.min(total, number * PER_PAGE)} of ${total}`);

	if (page === null && pages > 1) {
		return {
			'@context': CONTEXT,
			id: home,
			type: 'Collection',
			label: asWritten(collection.title),
			...about,
			items: Array.from({ length: pages }, (_, index) => ({ id: `${home}/${index + 1}`, type: 'Collection', label: range(index + 1) }))
		};
	}
	if (page !== null && (page < 1 || page > pages)) return missing();
	const rows = await all<ListedManifest>(
		db,
		`SELECT item.id, item.accession, item.title FROM item WHERE ${where} ORDER BY item.accession LIMIT ? OFFSET ?`,
		[...params, PER_PAGE, ((page ?? 1) - 1) * PER_PAGE]
	);
	return {
		'@context': CONTEXT,
		id: page === null ? home : `${home}/${page}`,
		type: 'Collection',
		label: page === null ? asWritten(collection.title) : range(page),
		...about,
		...(page === null ? {} : { partOf: [{ id: home, type: 'Collection', label: asWritten(collection.title) }] }),
		items: await manifestLinks(db, rows, place.origin)
	};
}

/** The items of one public exhibit, in the order they are shown. */
export async function exhibitList(db: D1Database, slug: string, exhibitSlug: string, place: Place): Promise<object> {
	const exhibit = await one<EntityAccess & { id: string; title: string; subtitle: string; summary: string; embed_sites: string }>(
		db,
		`SELECT exhibit.id, exhibit.title, exhibit.subtitle, exhibit.summary, exhibit.collection_id, exhibit.status, exhibit.access, exhibit.circle_id, collection.embed_sites
		 FROM exhibit JOIN collection ON collection.id = exhibit.collection_id WHERE collection.slug = ? AND exhibit.slug = ?`,
		[slug, exhibitSlug]
	);
	if (!exhibit || !canSeeEntity(ANONYMOUS, exhibit) || !allowsAnySite(exhibit.embed_sites)) return missing();
	const record = recordClause(ANONYMOUS, 'item');
	const shown = showableClause();
	const rows = await all<ListedManifest>(
		db,
		`SELECT item.id, item.accession, item.title FROM exhibit_block
		 JOIN exhibit_entry ON exhibit_entry.block_id = exhibit_block.id JOIN item ON item.id = exhibit_entry.item_id
		 WHERE exhibit_block.exhibit_id = ? AND item.collection_id = ? AND ${record.sql} AND ${shown.sql}
		 GROUP BY item.id ORDER BY MIN(exhibit_block.sort * 1000 + exhibit_entry.sort) LIMIT 1000`,
		[exhibit.id, exhibit.collection_id, ...record.params, ...shown.params]
	);
	if (rows.length === 0) return missing();
	const summary = [exhibit.subtitle, exhibit.summary].filter(Boolean);
	return {
		'@context': CONTEXT,
		id: `${place.origin}/iiif/exhibit/${slug}/${exhibitSlug}`,
		type: 'Collection',
		label: asWritten(exhibit.title),
		...(summary.length ? { summary: asWritten(...summary) } : {}),
		provider: provider(place),
		homepage: [{ id: `${place.origin}/c/${slug}`, type: 'Text', label: asWritten(exhibit.title), format: 'text/html' }],
		items: await manifestLinks(db, rows, place.origin)
	};
}
