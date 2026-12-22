/**
 * Writes a guide to a collection as EAD 2002, the file that archives' own
 * programs exchange: https://www.loc.gov/ead/. Plain JavaScript with nothing
 * but plain rows coming in, so that the website and the private copy use the
 * same one. It holds no rules about who may see what: whoever calls it chooses
 * the rows.
 *
 * ArchivesSpace turns a file away when the collection has no title, number,
 * date, amount, level or language. Its rules, read in December 2026, are in
 * backend/app/converters/ead_converter.rb. Anything missing here gets an
 * honest stand-in, such as "undated", and never a guess.
 *
 * @typedef {object} EadItem
 * @property {string} number
 * @property {string} title
 * @property {string} [date]
 * @property {string} [creator]
 * @property {string} [extent] How much there is, such as "3 pages".
 * @property {string} [dimensions]
 * @property {string} [medium]
 * @property {string} [language]
 * @property {string} [description]
 * @property {string} [access]
 * @property {string} [use]
 * @property {string} [container] Where it is kept. Only for a private copy.
 * @property {string[]} [subjects]
 * @property {string} [url]
 *
 * @typedef {object} EadSeries
 * @property {string} name
 * @property {string} [description]
 * @property {string} [dates]
 * @property {string} [extent]
 * @property {EadItem[]} items
 *
 * @typedef {object} EadGuide
 * @property {Record<string, unknown>} guide A row of finding_aid. Every part may be missing.
 * @property {{ title: string, prefix: string, summary?: string, usual_language?: string }} collection
 * @property {string} archive
 * @property {string} [url] The guide's own address.
 * @property {string} made The day this file was made, such as 2026-12-22.
 * @property {EadSeries[]} series
 * @property {EadItem[]} items Items in no series.
 */
import { GUIDE_PARTS, guideDefaults, missingParts } from './finding-aid.js';

/** @param {unknown} value */
export const escapeXml = (value) =>
	String(value ?? '')
		// XML has no way to write these at all, and half of a pair of surrogates is not a character.
		.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
		.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');

/** Codes from ISO 639-2, by the English name and by the shorter code the item page uses. */
const LANGUAGES = Object.fromEntries(
	'eng English en,spa Spanish es,fre French fr,ger German de,por Portuguese pt,ita Italian it,yor Yoruba yo,ibo Igbo ig,hau Hausa ha,swa Swahili sw,amh Amharic am,ara Arabic ar,chi Chinese zh,kor Korean ko,jpn Japanese ja,vie Vietnamese vi,hat Haitian ht,gul Gullah gul,chr Cherokee chr,mus Muscogee mus,mus Creek mus,lat Latin la,heb Hebrew he,yid Yiddish yi,rus Russian ru,hin Hindi hi,dut Dutch nl,pol Polish pl,gre Greek el,twi Twi tw,wol Wolof wo'
		.split(',')
		.flatMap((line) => {
			const [code, name, short] = line.split(' ');
			return [
				[name.toLowerCase(), code],
				[short, code],
				[code, code]
			];
		})
);

/**
 * "English, with some Yoruba" with each language it knows marked. Words it does
 * not know are kept, and called undetermined.
 * @param {string} words
 */
function languages(words) {
	let found = false;
	const marked = words
		.split(/([\p{L}]+)/u)
		.map((part) => {
			// A short code counts only when it is all there is: "it" and "or" are also words.
			const code = part.length > 3 || part === words.trim() ? LANGUAGES[part.toLowerCase()] : undefined;
			if (!code) return escapeXml(part);
			found = true;
			return `<language langcode="${code}">${escapeXml(part)}</language>`;
		})
		.join('');
	return found ? marked : `<language langcode="und">${escapeXml(words || 'Language not stated')}</language>`;
}

/**
 * The machine's form of a date, or nothing when the words say less than that.
 * @param {string} words
 */
function normalDate(words) {
	const text = words.trim();
	if (/^\d{4}(-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))?$/.test(text)) return `${text}/${text}`;
	const range = text.match(/^(\d{4})\s*(?:-|–|\/|to)\s*(\d{4})$/);
	return range && Number(range[1]) <= Number(range[2]) ? `${range[1]}/${range[2]}` : null;
}

/** @param {string} words */
const unitdate = (words) => {
	const normal = normalDate(words);
	return `<unitdate${normal ? ` type="inclusive" normal="${normal}"` : ''}>${escapeXml(words || 'undated')}</unitdate>`;
};

/** @param {string} text */
const paragraphs = (text) =>
	text
		.split(/\n\s*\n/)
		.map((part) => part.trim())
		.filter(Boolean)
		.map((part) => `<p>${escapeXml(part)}</p>`)
		.join('');

/**
 * @param {string} tag
 * @param {string} head
 * @param {unknown} text
 */
const note = (tag, head, text) => (String(text ?? '').trim() ? [`<${tag}><head>${escapeXml(head)}</head>${paragraphs(String(text))}</${tag}>`] : []);

/** ArchivesSpace reads "48 photographs" as an amount and refuses words with no number. @param {string | undefined} words */
const isAmount = (words) => /^[0-9.]+\s+\S/.test(words ?? '');

/** The part of the guide each EAD element holds, in the order a reader meets them. */
const NOTES = [
	['bioghist', 'history'],
	['scopecontent', 'scope'],
	['arrangement', 'arrangement'],
	['accessrestrict', 'access'],
	['userestrict', 'use_terms'],
	['phystech', 'equipment'],
	['custodhist', 'custody'],
	['acqinfo', 'received'],
	['appraisal', 'appraisal'],
	['accruals', 'accruals'],
	['originalsloc', 'originals'],
	['altformavail', 'copies'],
	['relatedmaterial', 'related'],
	['bibliography', 'publications'],
	['prefercite', 'cite'],
	['processinfo', 'processing']
];
const labelOf = (/** @type {string} */ key) => GUIDE_PARTS.find((part) => part.key === key)?.label ?? key;

/**
 * @param {EadItem} item
 * @param {string} tag
 */
function component(item, tag) {
	const amount = [
		item.extent ? `<extent>${escapeXml(item.extent)}</extent>` : '',
		item.dimensions ? `<dimensions>${escapeXml(item.dimensions)}</dimensions>` : '',
		item.medium ? `<physfacet>${escapeXml(item.medium)}</physfacet>` : ''
	].join('');
	return [
		`<${tag} level="item">`,
		'<did>',
		`<unitid>${escapeXml(item.number)}</unitid>`,
		`<unittitle>${escapeXml(item.title)}</unittitle>`,
		unitdate(item.date ?? ''),
		...(item.creator ? [`<origination label="Creator">${escapeXml(item.creator)}</origination>`] : []),
		...(amount ? [`<physdesc>${amount}</physdesc>`] : []),
		...(item.language ? [`<langmaterial>${languages(item.language)}</langmaterial>`] : []),
		...(item.container ? [`<physloc>${escapeXml(item.container)}</physloc>`] : []),
		...(item.url ? [`<dao xlink:type="simple" xlink:href="${escapeXml(item.url)}" xlink:title="${escapeXml(item.title)}" xlink:show="new" xlink:actuate="onRequest"/>`] : []),
		'</did>',
		...note('scopecontent', 'Description', item.description),
		...note('accessrestrict', 'Who may see it', item.access),
		...note('userestrict', 'Rights', item.use),
		...(item.subjects?.length ? [`<controlaccess>${item.subjects.map((subject) => `<subject>${escapeXml(subject)}</subject>`).join('')}</controlaccess>`] : []),
		`</${tag}>`
	];
}

/**
 * The whole file.
 * @param {EadGuide} input
 * @returns {string}
 */
export function buildEad({ guide, collection, archive, url, made, series, items }) {
	const defaults = guideDefaults(collection, archive);
	/** @param {string} key */
	const part = (key) => String(guide[key] || defaults[key] || '').trim();
	const count = items.length + series.reduce((sum, one) => sum + one.items.length, 0);
	const extent = part('extent');
	const wrap = { person: 'persname', family: 'famname', group: 'corpname' }[String(guide.creator_kind ?? '')];
	const creator = escapeXml(part('creator'));
	const own = languages(collection.usual_language || '');
	const lines = [
		'<ead xmlns="urn:isbn:1-931666-22-9" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:isbn:1-931666-22-9 http://www.loc.gov/ead/ead.xsd">',
		'<eadheader countryencoding="iso3166-1" dateencoding="iso8601" langencoding="iso639-2b" repositoryencoding="iso15511" scriptencoding="iso15924">',
		`<eadid${url ? ` url="${escapeXml(url)}"` : ''}>${escapeXml(part('reference_code'))}</eadid>`,
		'<filedesc>',
		`<titlestmt><titleproper>Guide to ${escapeXml(part('title'))}</titleproper></titlestmt>`,
		'<publicationstmt>',
		`<publisher>${escapeXml(part('repository'))}</publisher>`,
		...(part('repository_place') ? [`<address>${part('repository_place').split(/\n/).map((line) => `<addressline>${escapeXml(line)}</addressline>`).join('')}</address>`] : []),
		`<date normal="${escapeXml(made)}">${escapeXml(made)}</date>`,
		...(part('description_rights') ? [`<p>${escapeXml(part('description_rights'))}</p>`] : []),
		'</publicationstmt>',
		'</filedesc>',
		'<profiledesc>',
		`<creation>Made by Storywell on <date normal="${escapeXml(made)}">${escapeXml(made)}</date></creation>`,
		`<langusage>${own}</langusage>`,
		// Only a guide with all ten parts may say it follows the standard.
		...(missingParts(guide, defaults).length === 0 ? ['<descrules>Describing Archives: A Content Standard</descrules>'] : []),
		'</profiledesc>',
		'</eadheader>',
		'<archdesc level="collection">',
		'<did>',
		`<unittitle>${escapeXml(part('title'))}</unittitle>`,
		`<unitid>${escapeXml(part('reference_code'))}</unitid>`,
		`<repository><corpname>${escapeXml(part('repository'))}</corpname>${part('repository_place') ? `<address>${part('repository_place').split(/\n/).map((line) => `<addressline>${escapeXml(line)}</addressline>`).join('')}</address>` : ''}</repository>`,
		unitdate(part('dates')),
		// The steward's own words come first. Without a number in them, the count of what is described here stands beside them.
		...(extent ? [`<physdesc>${isAmount(extent) ? `<extent>${escapeXml(extent)}</extent>` : escapeXml(extent)}</physdesc>`] : []),
		...(isAmount(extent) ? [] : [`<physdesc><extent>${count} items described online</extent></physdesc>`]),
		...(creator ? [`<origination label="Creator">${wrap ? `<${wrap}>${creator}</${wrap}>` : creator}</origination>`] : []),
		`<langmaterial>${languages(part('languages'))}</langmaterial>`,
		...(part('abstract') ? [`<abstract>${escapeXml(part('abstract'))}</abstract>`] : []),
		'</did>',
		...NOTES.flatMap(([tag, key]) => note(tag, labelOf(key), part(key))),
		...(count + series.length > 0
			? [
					'<dsc type="combined">',
					...series.flatMap((one) => [
						'<c01 level="series">',
						'<did>',
						`<unittitle>${escapeXml(one.name)}</unittitle>`,
						unitdate(one.dates ?? ''),
						...(one.extent ? [`<physdesc>${isAmount(one.extent) ? `<extent>${escapeXml(one.extent)}</extent>` : escapeXml(one.extent)}</physdesc>`] : []),
						'</did>',
						...note('scopecontent', 'What is in it', one.description),
						...one.items.flatMap((item) => component(item, 'c02')),
						'</c01>'
					]),
					...items.flatMap((item) => component(item, 'c01')),
					'</dsc>'
				]
			: []),
		'</archdesc>',
		'</ead>'
	];
	return `<?xml version="1.0" encoding="UTF-8"?>\n${lines.join('\n')}\n`;
}
