export const KINDS = [
	['document', 'Document'],
	['letter', 'Letter'],
	['record', 'Official record'],
	['report', 'Report'],
	['newspaper', 'Newspaper or clipping'],
	['book', 'Book'],
	['article', 'Article'],
	['thesis', 'Thesis or paper'],
	['photograph', 'Photograph'],
	['print', 'Print or negative'],
	['contact-sheet', 'Contact sheet'],
	['album', 'Album or scrapbook'],
	['artwork', 'Artwork'],
	['poster', 'Poster or flyer'],
	['chart', 'Chart or drawing'],
	['map', 'Map'],
	['oral-history', 'Oral history'],
	['audio', 'Audio'],
	['music', 'Music'],
	['video', 'Video'],
	['object', 'Object'],
	['sculpture', 'Sculpture'],
	['textile', 'Textile or clothing'],
	['other', 'Other']
] as const;

export type Kind = (typeof KINDS)[number][0];

/** The same kinds, in groups, for choosing from a list. Every kind is in one group. */
export const KIND_GROUPS: readonly { label: string; kinds: readonly Kind[] }[] = [
	{ label: 'Papers', kinds: ['document', 'letter', 'record', 'report', 'newspaper', 'book', 'article', 'thesis'] },
	{ label: 'Pictures', kinds: ['photograph', 'print', 'contact-sheet', 'album', 'artwork', 'poster', 'chart', 'map'] },
	{ label: 'Sound and film', kinds: ['oral-history', 'audio', 'music', 'video'] },
	{ label: 'Things', kinds: ['object', 'sculpture', 'textile', 'other'] }
];

export const isKind = (value: unknown): value is Kind => KINDS.some(([key]) => key === value);

export const kindLabel = (kind: string): string =>
	KINDS.find(([value]) => value === kind)?.[1] ?? 'Item';

const DCMI: Partial<Record<Kind, string>> = {
	photograph: 'StillImage',
	print: 'StillImage',
	'contact-sheet': 'StillImage',
	artwork: 'StillImage',
	chart: 'StillImage',
	poster: 'StillImage',
	map: 'StillImage',
	'oral-history': 'Sound',
	audio: 'Sound',
	music: 'Sound',
	video: 'MovingImage',
	object: 'PhysicalObject',
	sculpture: 'PhysicalObject',
	textile: 'PhysicalObject'
};

/** The broad type that library catalogs share. Null when a kind could be more than one. */
export const dcmiType = (kind: string): string | null =>
	DCMI[kind as Kind] ?? (kind === 'other' || kind === 'album' || !isKind(kind) ? null : 'Text');

/** The twelve standard statements from RightsStatements.org, for a collection that keeps something. */
export const RIGHTS = [
	['CNE', 'Copyright not evaluated', 'CNE'],
	['UND', 'Copyright undetermined', 'UND'],
	['NKC', 'No known copyright', 'NKC'],
	['InC', 'In copyright', 'InC'],
	['InC-EDU', 'In copyright, educational use permitted', 'InC-EDU'],
	['InC-NC', 'In copyright, non-commercial use permitted', 'InC-NC'],
	['InC-RUU', 'In copyright, rights holder cannot be found', 'InC-RUU'],
	['InC-OW-EU', 'In copyright, orphan work in the European Union', 'InC-OW-EU'],
	['NoC-US', 'No copyright in the United States', 'NoC-US'],
	['NoC-NC', 'No copyright, non-commercial use only', 'NoC-NC'],
	['NoC-CR', 'No copyright, contractual restrictions', 'NoC-CR'],
	['NoC-OKLR', 'No copyright, other legal restrictions', 'NoC-OKLR']
] as const;

/**
 * Creative Commons licenses. A statement says what the archive knows; a license
 * is a promise, so only the person who owns the rights can give one.
 */
export const LICENSES = [
	['CC-BY', 'CC BY 4.0: use it freely, with credit', 'licenses/by/4.0/'],
	['CC-BY-SA', 'CC BY-SA 4.0: with credit, and share changes the same way', 'licenses/by-sa/4.0/'],
	['CC-BY-NC', 'CC BY-NC 4.0: with credit, not for profit', 'licenses/by-nc/4.0/'],
	['CC-BY-NC-SA', 'CC BY-NC-SA 4.0: with credit, not for profit, share changes the same way', 'licenses/by-nc-sa/4.0/'],
	['CC-BY-ND', 'CC BY-ND 4.0: with credit, unchanged', 'licenses/by-nd/4.0/'],
	['CC-BY-NC-ND', 'CC BY-NC-ND 4.0: with credit, unchanged, not for profit', 'licenses/by-nc-nd/4.0/'],
	['CC0', 'CC0 1.0: given to everyone, no credit needed', 'publicdomain/zero/1.0/']
] as const;

export const isLicense = (code: string): boolean => LICENSES.some(([value]) => value === code);
export const isRights = (code: string): boolean => isLicense(code) || RIGHTS.some(([value]) => value === code);

export const rightsLabel = (code: string): string =>
	[...RIGHTS, ...LICENSES].find(([value]) => value === code)?.[1] ?? 'Copyright not evaluated';

/** The address machines compare. Both sites publish theirs with http, and IIIF asks for exactly that. */
export const rightsUri = (code: string): string => {
	const license = LICENSES.find(([value]) => value === code);
	if (license) return `http://creativecommons.org/${license[2]}`;
	return `http://rightsstatements.org/vocab/${RIGHTS.some(([v]) => v === code) ? code : 'CNE'}/1.0/`;
};

/** Statements and licenses under which nobody has to ask the archive, whatever the use. */
const OPEN = ['NKC', 'NoC-US', 'CC0', 'CC-BY', 'CC-BY-SA'];
export const freeToUse = (code: string): boolean => OPEN.includes(code);

export const ACCESS_LABEL: Record<string, string> = {
	public: 'Anyone',
	circle: 'Chosen circles',
	stewards: 'Stewards only',
	none: 'Not online'
};

export const CERTAINTY = [
	['established', 'Established', 'Several independent records agree.'],
	['likely', 'Likely', 'The evidence points this way, with gaps.'],
	['uncertain', 'Uncertain', 'A lead. Not yet supported well enough to rely on.'],
	['disputed', 'Disputed', 'Records or people disagree.']
] as const;

export const SUPPORT_LABEL: Record<string, string> = {
	supports: 'Supports this',
	contradicts: 'Contradicts this',
	context: 'Gives context'
};

/** Answered before anything is published. */
export const CHECKLIST = [
	{
		key: 'rights',
		title: 'Rights',
		text: 'We know who holds the rights, and showing this is allowed.'
	},
	{
		key: 'people',
		title: 'People',
		text: 'No living person is exposed without their consent.'
	},
	{
		key: 'harm',
		title: 'Harm',
		text: 'This does not reveal burial locations, home addresses or anything else that could bring harm.'
	},
	{
		key: 'accuracy',
		title: 'Accuracy',
		text: 'The description says only what the record supports, and doubts are marked.'
	}
] as const;

export const REQUEST_LABEL: Record<string, string> = {
	access: 'Asking for access',
	use: 'Asking to use something',
	rights: 'Says this is theirs',
	correction: 'Correction',
	removal: 'Removal request',
	note: 'Something to add'
};
