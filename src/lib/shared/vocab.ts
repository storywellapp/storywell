export const KINDS = [
	['document', 'Document'],
	['thesis', 'Thesis or paper'],
	['article', 'Article'],
	['book', 'Book'],
	['letter', 'Letter'],
	['report', 'Report'],
	['record', 'Official record'],
	['photograph', 'Photograph'],
	['map', 'Map'],
	['audio', 'Audio'],
	['video', 'Video'],
	['oral-history', 'Oral history'],
	['object', 'Object'],
	['other', 'Other']
] as const;

export const kindLabel = (kind: string): string =>
	KINDS.find(([value]) => value === kind)?.[1] ?? 'Item';

/** Standard labels from RightsStatements.org. */
export const RIGHTS = [
	['CNE', 'Copyright not evaluated', 'CNE'],
	['UND', 'Copyright undetermined', 'UND'],
	['NKC', 'No known copyright', 'NKC'],
	['InC', 'In copyright', 'InC'],
	['InC-EDU', 'In copyright, educational use permitted', 'InC-EDU'],
	['InC-NC', 'In copyright, non-commercial use permitted', 'InC-NC'],
	['InC-RUU', 'In copyright, rights holder cannot be found', 'InC-RUU'],
	['NoC-US', 'No copyright in the United States', 'NoC-US'],
	['NoC-NC', 'No copyright, non-commercial use only', 'NoC-NC'],
	['NoC-CR', 'No copyright, contractual restrictions', 'NoC-CR'],
	['NoC-OKLR', 'No copyright, other legal restrictions', 'NoC-OKLR']
] as const;

export const rightsLabel = (code: string): string =>
	RIGHTS.find(([value]) => value === code)?.[1] ?? 'Copyright not evaluated';

export const rightsUri = (code: string): string =>
	`http://rightsstatements.org/vocab/${RIGHTS.some(([v]) => v === code) ? code : 'CNE'}/1.0/`;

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
	correction: 'Correction',
	removal: 'Removal request',
	note: 'Something to add'
};
