/**
 * The parts of a guide to a collection, which archivists call a finding aid.
 * Ten of them are what the American standard, DACS, asks of every one. The rest
 * help when there is something to say. Plain JavaScript, because the program
 * that keeps a private copy reads the same list.
 *
 * @typedef {object} GuidePart
 * @property {string} key The column it is kept in.
 * @property {string} label
 * @property {string} help One line, with an example.
 * @property {boolean} required One of the ten.
 * @property {number} rows How tall the box is. 1 is a single line.
 * @property {number} limit
 * @property {string} group
 */

const LINE = 300;
const LONG = 12000;

/** @type {readonly GuidePart[]} */
export const GUIDE_PARTS = [
	{ key: 'title', label: 'Title', help: 'For example Moss family papers. Left empty, it is the name of the collection.', required: true, rows: 1, limit: LINE, group: 'The ten parts every guide needs' },
	{ key: 'reference_code', label: 'Reference number', help: 'The number people quote to ask for this collection, for example MSS 1010.', required: true, rows: 1, limit: 100, group: 'The ten parts every guide needs' },
	{ key: 'repository', label: 'Who keeps it', help: 'The organization or person, for example Harbor Street Coalition.', required: true, rows: 1, limit: LINE, group: 'The ten parts every guide needs' },
	{ key: 'dates', label: 'Dates', help: 'The first and last years of the material, for example 1893-1947. If nobody knows, write undated.', required: true, rows: 1, limit: 120, group: 'The ten parts every guide needs' },
	{ key: 'extent', label: 'How much there is', help: 'Start with a number, for example 48 photographs, or 2.5 linear feet.', required: true, rows: 1, limit: LINE, group: 'The ten parts every guide needs' },
	{ key: 'creator', label: 'Who made or gathered it', help: 'The person, family or group whose papers these are, for example Moss family.', required: true, rows: 1, limit: LINE, group: 'The ten parts every guide needs' },
	{ key: 'scope', label: 'What is in it', help: 'What kinds of things there are, what they are about, and what is missing.', required: true, rows: 6, limit: LONG, group: 'The ten parts every guide needs' },
	{ key: 'access', label: 'Who may see it', help: 'For example open to anyone, except letters that name living people.', required: true, rows: 2, limit: LONG, group: 'The ten parts every guide needs' },
	{ key: 'languages', label: 'Languages', help: 'The languages the material is in, for example English, with some letters in Yoruba.', required: true, rows: 1, limit: LINE, group: 'The ten parts every guide needs' },
	{ key: 'description_rights', label: 'Who may reuse this guide', help: 'The guide’s own words, not the collection. For example anyone may copy and share this guide (CC0).', required: true, rows: 1, limit: 1000, group: 'The ten parts every guide needs' },
	{ key: 'repository_place', label: 'Where it is kept', help: 'A city, or a full address if visitors may come. Leave out any address that should stay private.', required: false, rows: 1, limit: LINE, group: 'About the collection' },
	{ key: 'abstract', label: 'In one or two sentences', help: 'What someone reads first. Left empty, it is the summary of the collection.', required: false, rows: 2, limit: 1000, group: 'About the collection' },
	{ key: 'history', label: 'History of the person or group', help: 'Who they were, where and when, and what they did.', required: false, rows: 5, limit: LONG, group: 'About the collection' },
	{ key: 'arrangement', label: 'How it is arranged', help: 'For example in four series, by year. Say if you kept the order it came in.', required: false, rows: 2, limit: LONG, group: 'About the collection' },
	{ key: 'custody', label: 'Who had it before', help: 'Where it was kept, and by whom, before it came here.', required: false, rows: 2, limit: LONG, group: 'How it came here' },
	{ key: 'received', label: 'How it was received', help: 'For example given by the family in 1994. Name a giver only if they agreed.', required: false, rows: 2, limit: LONG, group: 'How it came here' },
	{ key: 'appraisal', label: 'What was kept and what was not', help: 'For example duplicate receipts were returned to the family.', required: false, rows: 2, limit: LONG, group: 'How it came here' },
	{ key: 'accruals', label: 'Whether more is expected', help: 'For example interviews are added each spring.', required: false, rows: 1, limit: 1000, group: 'How it came here' },
	{ key: 'use_terms', label: 'Copying and using it', help: 'Who holds the rights, and how to ask.', required: false, rows: 2, limit: LONG, group: 'Using it' },
	{ key: 'equipment', label: 'Equipment needed', help: 'For example a cassette player, or a reader for large maps.', required: false, rows: 1, limit: 1000, group: 'Using it' },
	{ key: 'cite', label: 'How to cite it', help: 'The words you would like people to use, for example Moss family papers, Harbor Street Archive.', required: false, rows: 2, limit: 1000, group: 'Using it' },
	{ key: 'originals', label: 'Where the originals are', help: 'If what you have are copies.', required: false, rows: 2, limit: LONG, group: 'Other places to look' },
	{ key: 'copies', label: 'Where there are other copies', help: 'For example on microfilm at the county library.', required: false, rows: 2, limit: LONG, group: 'Other places to look' },
	{ key: 'related', label: 'Related collections', help: 'Things here or elsewhere that belong beside it.', required: false, rows: 3, limit: LONG, group: 'Other places to look' },
	{ key: 'publications', label: 'Books and articles about it', help: 'Anything that uses or pictures this material.', required: false, rows: 3, limit: LONG, group: 'Other places to look' },
	{ key: 'processing', label: 'Who wrote this guide', help: 'Names and dates, and anything you changed, for example old captions kept in the title as found.', required: false, rows: 2, limit: LONG, group: 'About this guide' }
];

/**
 * What a part says when nobody has written it, taken from what Storywell already knows.
 * @param {{ title: string, prefix: string, summary?: string }} collection
 * @param {string} archive
 * @returns {Record<string, string>}
 */
export const guideDefaults = (collection, archive) => ({
	title: collection.title,
	reference_code: collection.prefix,
	repository: archive,
	abstract: collection.summary ?? ''
});

/**
 * The required parts that have no words and nothing to stand in for them.
 * @param {Record<string, unknown> | null | undefined} guide
 * @param {Record<string, string>} defaults
 * @returns {GuidePart[]}
 */
export const missingParts = (guide, defaults) => GUIDE_PARTS.filter((part) => part.required && !guide?.[part.key] && !defaults[part.key]);
