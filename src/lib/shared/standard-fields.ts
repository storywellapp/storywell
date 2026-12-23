import type { StartingKey } from './starting-points.ts';

/**
 * The details that museums, libraries, archives and artists write down most,
 * ready to switch on one at a time. A collection starts with a few of them and
 * its stewards add the ones they need, so nobody faces forty empty boxes.
 *
 * A field that is switched on remembers which of these it is, even when a
 * steward gives it another name. That is how the feeds and downloads know what
 * to call it, and how a spreadsheet finds it.
 */
export interface StandardField {
	key: string;
	label: string;
	/** One line of help with an example. */
	help: string;
	group: string;
	/** Whether visitors may see it from the start. Anything that could cause harm starts private. */
	shown: boolean;
	/** Its name in Dublin Core, the words libraries share. Null for things that never leave the archive. */
	dc: string | null;
	/** The starting points it is offered to first. */
	on_for: StartingKey[];
	/** What other programs and hand-made sheets call it. */
	headings: string[];
}

export const STANDARD_GROUPS = ['The thing itself', 'Its history', 'Access and use', 'Keeping it safe', 'Scanning', 'Sound and film', 'Artwork', 'Oral history'] as const;

export const STANDARD_FIELDS: readonly StandardField[] = [
	{
		key: 'medium',
		label: 'What it is made of',
		help: 'The material and how it was made, for example oil on canvas, or gelatin silver print.',
		group: 'The thing itself',
		shown: true,
		dc: 'dcterms:medium',
		on_for: ['museum', 'artist'],
		headings: ['medium', 'media', 'material', 'materials', 'technique', 'medium/technique', 'materials/techniques', 'original format', 'physical medium']
	},
	{
		key: 'dimensions',
		label: 'Size',
		help: 'Height, width and depth with the unit, for example 9.75 x 7.75 in.',
		group: 'The thing itself',
		shown: true,
		dc: 'dcterms:extent',
		on_for: ['museum', 'artist'],
		headings: ['dimensions', 'dimension details', 'dimnotes', 'physical dimension', 'physical dimensions', 'dimension override', 'size', 'measurements', 'overall dimensions', 'image size', 'imagesize', 'sheet size', 'frame size', 'framesize', 'dimension notes', 'item dimensions', 'height', 'width', 'depth']
	},
	{
		key: 'extent',
		label: 'How much there is',
		help: 'A count of pages, pictures, boxes or feet, for example 1 album with 48 photographs.',
		group: 'The thing itself',
		shown: true,
		dc: 'dcterms:extent',
		on_for: [],
		headings: ['extent', 'quantity', 'count', 'number of items', 'number of pages', 'page count', 'physical extent', 'extent number', 'container summary', 'size/extent', 'extent/quantity']
	},
	{
		key: 'inscription',
		label: 'Written or marked on it',
		help: 'Copy the words exactly and say where they are, for example on the back in pencil: “Easter 1947”.',
		group: 'The thing itself',
		shown: false,
		dc: 'dcterms:description',
		on_for: ['museum', 'family'],
		headings: ['inscription', 'inscriptions', 'inscription text', 'inscrtext', 'marks', 'markings', 'marks/labels', 'written on the back', 'written on back', 'verso', 'maker mark', 'mmark', 'written on the back of it']
	},
	{
		key: 'culture_or_period',
		label: 'People or period it comes from',
		help: 'The people, style or era that made it, for example Yoruba, or Harlem Renaissance.',
		group: 'The thing itself',
		shown: true,
		dc: 'dcterms:temporal',
		on_for: [],
		headings: ['culture', 'cultural group', 'culture/period', 'period', 'style', 'movement', 'school', 'era']
	},
	{
		key: 'place_made',
		label: 'Where it was made',
		help: 'The place it was made, if that differs from the place it is about, for example Gee’s Bend, Alabama.',
		group: 'The thing itself',
		shown: true,
		dc: 'dcterms:spatial',
		on_for: [],
		headings: ['place made', 'place of origin', 'origin', 'place of creation', 'place created', 'where made', 'publication place', 'pubplace']
	},
	{
		key: 'years_covered',
		label: 'Years it is about',
		help: 'The years the content covers, if they differ from when it was made, for example an interview about 1940 to 1965.',
		group: 'The thing itself',
		shown: true,
		dc: 'dcterms:temporal',
		on_for: ['oral-history'],
		headings: ['years covered', 'time period', 'temporal coverage', 'coverage temporal', 'topical date range', 'period covered', 'dates of content', 'temporal']
	},
	{
		key: 'contributors',
		label: 'Other people who worked on it',
		help: 'Name each person and what they did, for example printed by Ama Reed, camera by Joe Hill.',
		group: 'The thing itself',
		shown: true,
		dc: 'dcterms:contributor',
		on_for: ['artist', 'oral-history'],
		headings: ['contributor', 'contributors', 'artist 2', 'creator2', 'artist 3', 'creator3', 'printer', 'editor', 'director', 'camera', 'credits', 'collaborator', 'collaborators', 'interviewer', 'interviewr', 'interviewed by']
	},
	{
		key: 'other_numbers',
		label: 'Other numbers it has had',
		help: 'Old or second numbers, so nobody loses track, for example 74-22.',
		group: 'The thing itself',
		shown: false,
		dc: 'dcterms:identifier',
		on_for: [],
		headings: ['old#', 'old number', 'oldno', 'other #', 'other number', 'otherno', 'other numbers', 'previous number', 'former number', 'alternate id', 'alternate number']
	},
	{
		key: 'accession_method',
		label: 'How it came to us',
		help: 'Gift, purchase, loan, transfer or bequest, for example gift.',
		group: 'Its history',
		shown: false,
		dc: null,
		on_for: ['museum'],
		headings: ['accession method', 'acquisition method', 'acquisition type', 'accession_acquisition_type', 'received as', 'recas', 'how acquired', 'how it was acquired', 'method of acquisition']
	},
	{
		key: 'acquired_date',
		label: 'Date it came to us',
		help: 'The day, month or year it was received, for example June 1994.',
		group: 'Its history',
		shown: false,
		dc: null,
		on_for: ['museum'],
		headings: ['received date', 'recdate', 'accession date', 'accession_accession_date', 'acquisition date', 'date acquired', 'date received', 'donation date', 'accession date received']
	},
	{
		key: 'lent_by',
		label: 'Given or lent by',
		help: 'The person or family it came from, for example Ruth Allen.',
		group: 'Its history',
		shown: false,
		dc: null,
		on_for: ['community', 'museum', 'family'],
		headings: ['donor', 'donor name', 'donated by', 'gift of', 'given by', 'lent by', 'lent or given by', 'lender', 'recfrom', 'received from', 'vendor', 'seller', 'immediate source of acquisition', 'acquisition information', 'donor/lender', 'source of acquisition', 'acquired from']
	},
	{
		key: 'provenance',
		label: 'Who had it before',
		help: 'The chain of owners with dates, for example the artist, then a private owner to 1988, then us.',
		group: 'Its history',
		shown: false,
		dc: 'dcterms:provenance',
		on_for: ['museum', 'artist'],
		headings: ['provenance', 'provenance info', 'ownership history', 'owned', 'custodial history', 'custodial', 'archival history', 'accession_provenance', 'chain of ownership', 'provenance notes']
	},
	{
		key: 'credit_line',
		label: 'Credit line',
		help: 'The words that must appear beside it, for example Gift of the Allen family, 1994.',
		group: 'Its history',
		shown: true,
		dc: 'dcterms:provenance',
		on_for: ['museum', 'artist'],
		headings: ['credit line', 'credit', 'creditline', 'courtesy', 'courtesy of', 'courtesy line', 'acknowledgement']
	},
	{
		key: 'original_location',
		label: 'Where the original is',
		help: 'For example flat file 2, with the family, or in the church office.',
		group: 'Its history',
		shown: false,
		dc: null,
		on_for: ['community', 'family', 'artist'],
		headings: ['location of originals', 'originals', 'original location', 'where the original is kept', 'where the original is', 'who has the original', 'current location name', 'original held by', 'who has the original now']
	},
	{
		key: 'holding_institution',
		label: 'Held by',
		help: 'The library, archive or museum that keeps the original, for example Atlanta History Center.',
		group: 'Its history',
		shown: true,
		dc: 'dcterms:provenance',
		on_for: ['community'],
		headings: ['holding institution', 'repository', 'contributing institution', 'held by', 'holding repository', 'owning institution', 'institution', 'data provider']
	},
	{
		key: 'holder_number',
		label: 'The holder’s number for it',
		help: 'The number to quote when asking the holder for it, for example MSS 83, box 2, folder 5.',
		group: 'Its history',
		shown: true,
		dc: 'dcterms:identifier',
		on_for: ['community'],
		headings: ['call number', 'shelfmark', 'component unique identifier', 'unit_id', 'refcode', 'reference code', 'manuscript number', 'collection number', 'box and folder']
	},
	{
		key: 'related_items',
		label: 'Related things kept elsewhere',
		help: 'Things in another place that belong with it, for example the church minutes at the Atlanta History Center. For two items in this collection, use Links on the item’s own page.',
		group: 'Its history',
		shown: true,
		dc: 'dcterms:relation',
		on_for: [],
		headings: ['relation', 'related', 'related items', 'related materials', 'related resources', 'related archival materials', 'related units of description', 'separated materials']
	},
	{
		key: 'published_in',
		label: 'Written about in',
		help: 'Books, reviews, articles or catalogs that discuss or picture it, for example Art Papers, March 2015, page 22.',
		group: 'Its history',
		shown: true,
		dc: 'dcterms:isReferencedBy',
		on_for: ['artist'],
		headings: ['related publications', 'pubnotes', 'publication note', 'publication history', 'bibliography', 'references', 'press', 'literature', 'reviews', 'isreferencedby']
	},
	{
		key: 'access_note',
		label: 'Seeing it in person',
		help: 'Who may see it and how to ask, for example open to anyone by appointment.',
		group: 'Access and use',
		shown: true,
		dc: 'dcterms:accessRights',
		on_for: ['community', 'oral-history'],
		headings: ['access conditions', 'access', 'conditions governing access', 'access restrictions', 'accession_access_restrictions_note', 'n_accessrestrict', 'restriction conditions', 'interview restrictions', 'intvrest', 'accessrights']
	},
	{
		key: 'cite_as',
		label: 'How to cite it',
		help: 'The exact words the holder asks for, for example Courtesy, Georgia Archives, RG 50-2-33, mmg18-1752d.',
		group: 'Access and use',
		shown: true,
		dc: 'dcterms:bibliographicCitation',
		on_for: ['community'],
		headings: ['cite as', 'citation', 'preferred citation', 'bibliographic citation', 'n_prefercite', 'suggested citation', 'how to cite', 'bibliographiccitation']
	},
	{
		key: 'description_note',
		label: 'About this description',
		help: 'Who wrote this description, what was changed and which old words were kept, for example title copied from the 1888 poster.',
		group: 'Access and use',
		shown: true,
		dc: 'dcterms:description',
		on_for: ['community'],
		headings: ['processing note', 'processing information', 'n_processinfo', 'description control', 'description note', 'archivist notes', 'archnotes', 'cataloger note', 'sources of description', 'revision note']
	},
	{
		key: 'giver_conditions',
		label: 'What the giver asked for',
		help: 'Any promise made when it came, for example do not lend, or show the family before publishing.',
		group: 'Access and use',
		shown: false,
		dc: null,
		on_for: [],
		headings: ['donor restrictions', 'gift restrictions', 'deed of gift', 'deed of gift terms', 'donor conditions', 'legal status', 'legal', 'terms of gift', 'accession_restrictions_apply']
	},
	{
		key: 'condition',
		label: 'Condition',
		help: 'What you saw and the date you looked, for example torn at the top left, 3 May 2026.',
		group: 'Keeping it safe',
		shown: false,
		dc: null,
		on_for: ['museum'],
		headings: ['condition', 'condition notes', 'condnotes', 'condition status', 'condition description', 'accession_condition_description', 'condition report', 'condition details']
	},
	{
		key: 'location',
		label: 'Where it is kept',
		help: 'Building, room, shelf and box, for example store 2, shelf B, box 14.',
		group: 'Keeping it safe',
		shown: false,
		dc: null,
		on_for: ['museum'],
		headings: ['location', 'storage location', 'home location', 'homeloc', 'location/building', 'temploc', 'temporary location', 'shelf', 'shelf location', 'box', 'top container', 'top container [indicator]', 'container', 'physloc', 'n_physloc', 'current location', 'storage', 'where it is stored']
	},
	{
		key: 'insurance_value',
		label: 'Value',
		help: 'The amount and the date it was set, for example $1,200, March 2024.',
		group: 'Keeping it safe',
		shown: false,
		dc: null,
		on_for: ['museum'],
		headings: ['insurance value', 'insured value', 'insvalue', 'value', 'valuation', 'appraised value', 'appraisal value', 'curvalue', 'current value', 'acquisition value', 'acqvalue', 'fair market value', 'replacement value']
	},
	{
		key: 'scanned_from',
		label: 'Scanned from',
		help: 'What was on the scanner, for example the original print, a copy negative, or a photocopy.',
		group: 'Scanning',
		shown: true,
		dc: 'dcterms:source',
		on_for: ['community', 'family'],
		headings: ['scanned from', 'source of scan', 'digitized from', 'original source', 'physical source', 'source material']
	},
	{
		key: 'scanned_by',
		label: 'Scanned by, and when',
		help: 'The person or company and the date, for example library volunteer, 12 April 2026.',
		group: 'Scanning',
		shown: false,
		dc: null,
		on_for: [],
		headings: ['scanned by', 'digitized by', 'digitizer', 'digitizer name', 'digitised by', 'scan operator', 'date scanned', 'scan date', 'date digitized', 'digitization date', 'date digital', 'date of digitization', 'scanned on']
	},
	{
		key: 'scan_settings',
		label: 'Scanner and settings',
		help: 'The machine, the detail and any changes made after, for example Epson V600, 600 dpi, cropped.',
		group: 'Scanning',
		shown: false,
		dc: null,
		on_for: [],
		headings: ['scanner', 'scan settings', 'resolution', 'scan resolution', 'dpi', 'bit depth', 'digitization specifications', 'technical metadata', 'capture device', 'image manipulation']
	},
	{
		key: 'running_time',
		label: 'Running time',
		help: 'Hours, minutes and seconds, for example 01:12:40.',
		group: 'Sound and film',
		shown: true,
		dc: 'dcterms:extent',
		on_for: ['oral-history', 'artist'],
		headings: ['duration', 'running time', 'run time', 'runtime', 'length of interview', 'intvlength', 'recording length', 'time length', 'total running time', 'trt', 'instantiationduration']
	},
	{
		key: 'recorded_on',
		label: 'What it was recorded on',
		help: 'The first recording, for example audio cassette, 16 mm film, or phone video.',
		group: 'Sound and film',
		shown: true,
		dc: 'dcterms:medium',
		on_for: ['oral-history'],
		headings: ['recording format', 'original recording media type', 'recording media', 'tape format', 'carrier', 'media type', 'original recording format', 'recording equipment', 'instantiationphysical', 'physical carrier']
	},
	{
		key: 'edition',
		label: 'Edition',
		help: 'The number, the size of the edition and any proofs, for example 3 of 12, with 2 artist’s proofs.',
		group: 'Artwork',
		shown: true,
		dc: 'dcterms:description',
		on_for: ['artist'],
		headings: ['edition', 'edition number', 'edition size', 'edition: number', 'edition: total pieces', 'edition: proof', 'edition/state', 'print run']
	},
	{
		key: 'signature',
		label: 'Signed',
		help: 'Whether and where it is signed, for example signed and dated lower right, 2015.',
		group: 'Artwork',
		shown: true,
		dc: 'dcterms:description',
		on_for: ['artist'],
		headings: ['signed', 'signature', 'signature notes', 'signed name', 'signedname', 'signature location', 'sig loc', 'signloc', 'signed/dated']
	},
	{
		key: 'exhibited',
		label: 'Where it has been shown',
		help: 'Each show with its place and years, for example Gravity, MOCA GA, Atlanta, 2014 to 2015.',
		group: 'Artwork',
		shown: true,
		dc: 'dcterms:description',
		on_for: ['artist', 'museum'],
		headings: ['exhibition history', 'exhibitions', 'exhibited', 'exhibit history', 'shown at', 'exhibition', 'exhibition/loan history', 'where it has been shown']
	},
	{
		key: 'price',
		label: 'Price and whether it is for sale',
		help: 'For your own records, for example $4,000, on hold.',
		group: 'Artwork',
		shown: false,
		dc: null,
		on_for: ['artist'],
		headings: ['price', 'retail price', 'wholesale price', 'sale price', 'list price', 'status', 'availability', 'for sale', 'sale status']
	},
	{
		key: 'project',
		label: 'Project',
		help: 'The project or series this interview was made for, for example Westside Voices.',
		group: 'Oral history',
		shown: true,
		dc: 'dcterms:isPartOf',
		on_for: ['oral-history'],
		headings: ['project', 'project name', 'project title', 'name of group of interviews', 'oral history project', 'interview series']
	},
	{
		key: 'funder',
		label: 'Paid for by',
		help: 'The credit your funder asks for, in their words, for example Supported by Georgia Humanities.',
		group: 'Oral history',
		shown: true,
		dc: 'dcterms:contributor',
		on_for: ['oral-history'],
		headings: ['funder', 'sponsor', 'grant', 'grant or funder', 'funded by', 'sponsor/funder name', 'funding', 'funding note', 'grant number']
	},
	{
		key: 'narrator_background',
		label: 'About the narrator',
		help: 'A few lines they have approved, for example born in Vine City, taught school for 30 years.',
		group: 'Oral history',
		shown: false,
		dc: 'dcterms:description',
		on_for: ['oral-history'],
		headings: ['narrator biography', 'interviewee biography', 'interviewee biographical history info', 'biographical note', 'bio', 'about the narrator', 'narrator bio']
	},
	{
		key: 'release_form',
		label: 'Release form',
		help: 'Whether there is a signed one and where it is, for example signed 4 May 1998, in the project file.',
		group: 'Oral history',
		shown: false,
		dc: null,
		on_for: ['oral-history'],
		headings: ['release form', 'existence of release form', 'signed form', 'signedform', 'release', 'consent form', 'legal release', 'release signed', 'deed of gift signed']
	}
];

const BY_KEY = new Map(STANDARD_FIELDS.map((field) => [field.key, field]));

export const standardField = (key: string | null | undefined): StandardField | undefined => BY_KEY.get(key ?? '');

/** Fields in the order and under the headings of the library, with an organization's own at the end. */
export function inGroups<T extends { standard?: string }>(fields: T[], own = 'Your own fields'): { label: string; fields: T[] }[] {
	const groups: { label: string; fields: T[] }[] = STANDARD_GROUPS.map((label) => ({ label, fields: [] }));
	const rest: T[] = [];
	for (const field of fields) {
		const group = standardField(field.standard)?.group;
		(groups.find((one) => one.label === group)?.fields ?? rest).push(field);
	}
	return [...groups, { label: own, fields: rest }].filter((group) => group.fields.length > 0);
}
