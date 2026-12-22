/**
 * One item in Dublin Core, the short list of words that libraries share, as
 * columns of a spreadsheet: https://www.dublincore.org/specifications/dublin-core/dcmi-terms/.
 * The headings are the ones Omeka S matches by itself. A column with several
 * values has " | " between them, which its importer can split on.
 *
 * Plain JavaScript with plain rows coming in, so that the website and the
 * private copy use the same one. Whoever calls it chooses what may be shown.
 *
 * @typedef {object} DcRow A row of the item table.
 * @property {string} accession
 * @property {string} title
 * @property {string} [title_as_found]
 * @property {string} [creator]
 * @property {string} [publisher]
 * @property {string} [summary]
 * @property {string} [description]
 * @property {string} [date_text]
 * @property {string} [language]
 * @property {string} [place]
 * @property {string} [source]
 * @property {string} [series]
 * @property {string} [local_id]
 * @property {string} [rights]
 * @property {string} [rights_holder]
 * @property {string} [rights_note]
 *
 * @typedef {object} DcExtras
 * @property {string} [url] The item's own page.
 * @property {string} [collection]
 * @property {string} [type] A DCMI type, such as StillImage.
 * @property {string} [kind] The kind of thing in plain words.
 * @property {string[]} [subjects]
 * @property {string[]} [formats] Kinds of file, such as image/jpeg.
 * @property {{ label: string, value: string, standard?: string }[]} [facts] The collection's own fields.
 * @property {{ dc: string, url: string }[]} [links] Other items it belongs with.
 */

/**
 * The Dublin Core word for each standard field. Fields that never leave the archive have none.
 * @type {Readonly<Record<string, string>>}
 */
export const FIELD_TERMS = {
	medium: 'dcterms:medium',
	dimensions: 'dcterms:extent',
	extent: 'dcterms:extent',
	inscription: 'dcterms:description',
	culture_or_period: 'dcterms:temporal',
	place_made: 'dcterms:spatial',
	years_covered: 'dcterms:temporal',
	contributors: 'dcterms:contributor',
	other_numbers: 'dcterms:identifier',
	provenance: 'dcterms:provenance',
	credit_line: 'dcterms:provenance',
	holding_institution: 'dcterms:provenance',
	holder_number: 'dcterms:identifier',
	related_items: 'dcterms:relation',
	published_in: 'dcterms:isReferencedBy',
	access_note: 'dcterms:accessRights',
	cite_as: 'dcterms:bibliographicCitation',
	description_note: 'dcterms:description',
	scanned_from: 'dcterms:source',
	running_time: 'dcterms:extent',
	recorded_on: 'dcterms:medium',
	edition: 'dcterms:description',
	signature: 'dcterms:description',
	exhibited: 'dcterms:description',
	project: 'dcterms:isPartOf',
	funder: 'dcterms:contributor',
	narrator_background: 'dcterms:description'
};

/** In these columns the words need their label, or nobody could tell a signature from an edition. */
export const NEEDS_LABEL = new Set(['dcterms:description', 'dcterms:provenance']);

/** Every column, always in this order. */
export const DC_COLUMNS = [
	'dcterms:identifier', 'dcterms:title', 'dcterms:alternative', 'dcterms:creator', 'dcterms:contributor', 'dcterms:created', 'dcterms:temporal',
	'dcterms:type', 'dcterms:format', 'dcterms:medium', 'dcterms:extent', 'dcterms:abstract', 'dcterms:description', 'dcterms:subject', 'dcterms:spatial',
	'dcterms:language', 'dcterms:publisher', 'dcterms:source', 'dcterms:provenance', 'dcterms:isPartOf', 'dcterms:hasPart', 'dcterms:relation',
	'dcterms:isReferencedBy', 'dcterms:rights', 'dcterms:license', 'dcterms:rightsHolder', 'dcterms:accessRights', 'dcterms:bibliographicCitation'
];

/**
 * The address of a rights statement or a license, from the code Storywell keeps.
 * @param {string | undefined} code
 */
export function rightsAddress(code) {
	if (code === 'CC0') return 'http://creativecommons.org/publicdomain/zero/1.0/';
	if (code?.startsWith('CC-')) return `http://creativecommons.org/licenses/${code.slice(3).toLowerCase()}/4.0/`;
	return `http://rightsstatements.org/vocab/${code || 'CNE'}/1.0/`;
}

/**
 * One item as a row: a value for each heading that has one.
 * @param {DcRow} row
 * @param {DcExtras} [extras]
 * @returns {Record<string, string>}
 */
export function toDublinCore(row, extras = {}) {
	/** @type {Map<string, string[]>} */
	const terms = new Map();
	/** @param {string} term @param {(string | null | undefined)[]} values */
	const add = (term, ...values) => {
		for (const value of values) {
			// The bar is what separates values, so one inside a value has to give way.
			const clean = (value ?? '').replaceAll('|', '/').trim();
			const list = terms.get(term) ?? [];
			if (clean && !list.includes(clean)) terms.set(term, [...list, clean]);
		}
	};
	const licensed = row.rights?.startsWith('CC') ?? false;
	add('dcterms:identifier', extras.url, row.accession, row.local_id);
	add('dcterms:title', row.title);
	add('dcterms:alternative', row.title_as_found);
	add('dcterms:creator', row.creator);
	add('dcterms:created', row.date_text);
	add('dcterms:type', extras.type, extras.kind);
	add('dcterms:format', ...(extras.formats ?? []));
	add('dcterms:abstract', row.summary);
	add('dcterms:description', row.description === row.summary ? '' : row.description);
	add('dcterms:subject', ...(extras.subjects ?? []));
	add('dcterms:spatial', row.place);
	add('dcterms:language', row.language);
	add('dcterms:publisher', row.publisher);
	add('dcterms:source', row.source);
	add('dcterms:isPartOf', extras.collection, row.series);
	add('dcterms:rights', rightsAddress(row.rights), row.rights_note);
	if (licensed) add('dcterms:license', rightsAddress(row.rights));
	add('dcterms:rightsHolder', row.rights_holder);
	for (const { dc, url } of extras.links ?? []) add(dc, url);
	for (const { label, value, standard } of extras.facts ?? []) {
		const term = FIELD_TERMS[standard ?? ''] ?? 'dcterms:description';
		add(term, value && NEEDS_LABEL.has(term) ? `${label}: ${value}` : value);
	}
	return Object.fromEntries([...terms].map(([term, values]) => [term, values.join(' | ')]));
}

/** @param {string} value */
const cell = (value) => {
	// A leading =, + , - or @ runs as a formula when a spreadsheet opens the file.
	const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
	return `"${safe.replaceAll('"', '""')}"`;
};

/**
 * Rows from toDublinCore as one CSV file. A column nobody uses is left out.
 * @param {Record<string, string>[]} rows
 */
export function dublinCoreCsv(rows) {
	const columns = DC_COLUMNS.filter((column) => column === 'dcterms:title' || rows.some((row) => row[column]));
	return [columns.join(','), ...rows.map((row) => columns.map((column) => cell(row[column] ?? '')).join(','))].join('\r\n') + '\r\n';
}
