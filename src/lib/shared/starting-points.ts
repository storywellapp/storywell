import { FEATURES, type Features } from './features.ts';
import { standardField } from './standard-fields.ts';
import { KIND_GROUPS, KINDS, type Kind } from './vocab.ts';

/**
 * Different people keep different things. A starting point sets the first
 * choices and the advice a collection opens with. It never limits what the
 * collection can do, and every promise Storywell makes is the same for all.
 */

export const STARTING_KEYS = ['community', 'group', 'museum', 'oral-history', 'artist', 'family'] as const;
export type StartingKey = (typeof STARTING_KEYS)[number];

export interface SuggestedField {
	key: string;
	label: string;
	help: string;
	/** Whether visitors can see it. Anything that could cause harm starts private. */
	shown: boolean;
	/** The standard field it is, so that feeds and spreadsheets know it by any name. */
	standard?: string;
}

/** Text to change, never to keep as it is. The words in square brackets are for the stewards to fill in. */
export interface CharterExamples {
	statement: string;
	answers_to: string;
	collects: string;
	declines: string;
	decides: string;
}

export interface StartingPoint {
	key: StartingKey;
	label: string;
	hint: string;
	features: Features;
	/** Whether to ask, at the start, if one person may publish alone. */
	mayPublishAlone: boolean;
	/** Why publishing takes two people, in words that fit. */
	twoPeople: string;
	examples: CharterExamples;
	fields: SuggestedField[];
	/** Kinds of item to offer first. */
	kinds: Kind[];
	/** What a visitor sees as the name for a group of items. */
	seriesWord: string;
	/** Who looks after it, for the public About page. */
	keepers: string;
}

const only = (...off: (typeof FEATURES)[number][]): Features =>
	Object.fromEntries(FEATURES.map((key) => [key, !off.includes(key)])) as Features;

/** Fields from the standard library, with other words where a starting point has better ones. */
const standard = (...wanted: (string | [string, Partial<Pick<SuggestedField, 'label' | 'help'>>])[]): SuggestedField[] =>
	wanted.map((one) => {
		const [key, words] = typeof one === 'string' ? [one, {}] : one;
		const { label, help, shown } = standardField(key)!;
		return { key, label, help, shown, ...words, standard: key };
	});

export const STARTING_POINTS: Record<StartingKey, StartingPoint> = {
	community: {
		key: 'community',
		label: 'The records of a community',
		hint: 'For a descendants’ group, a neighborhood, a congregation or a cohort looking after its own history.',
		features: only(),
		mayPublishAlone: false,
		twoPeople:
			'Publishing takes two people. One sends something, and another approves it, so nobody decides alone what the public sees about a community.',
		examples: {
			statement:
				'This collection holds the records of [the community and the years]. It was started in [year] by [who started it], so that [what you hope it does].',
			answers_to: '[The name of your group], which meets [when and where]. The stewards report what they have published and removed at each meeting.',
			collects:
				'Records of [the place, families or events] from [year] to [year]: letters, photographs, church and work records, and interviews with descendants.',
			declines:
				'Photographs of the dead. Records that name living people without their consent. The exact location of graves. Anything a family has asked us not to share, and [anything else you decline].',
			decides:
				'Two stewards agree before anything is published. Any steward can take something down at once. If we disagree, we bring it to [the group or person who settles it], and the decision is written down.'
		},
		fields: standard(
			['lent_by', { label: 'Lent or given by', help: 'The family or person this came from.' }],
			['original_location', { label: 'Where the original is kept', help: 'For example, with the family, or in the church office.' }],
			'holding_institution',
			'holder_number',
			'scanned_from',
			'access_note',
			'cite_as',
			'description_note'
		),
		kinds: ['photograph', 'document', 'letter', 'record', 'oral-history', 'newspaper'],
		seriesWord: 'Series',
		keepers: 'Stewards chosen by the community. Their names are not listed here, to protect them.'
	},
	group: {
		key: 'group',
		label: 'What our group is doing now',
		hint: 'For a program, a study circle, an organizing group or a campaign that keeps its own record as it goes.',
		features: only('names', 'findings'),
		mayPublishAlone: false,
		twoPeople:
			'Publishing takes two people. One sends something, and another looks at it with fresh eyes before anyone outside sees it: who is in the picture, what it says, and whether now is the time.',
		examples: {
			statement:
				'This is the record of [the name of your group], which has been [what you do together] in [place] since [year]. We keep what we did, what we learned and what we still want to know, so that [who it is for] can build on it.',
			answers_to: '[The name of your group], at [its regular meeting]. The stewards say there what they have shared and what they have taken down.',
			collects: 'Photographs, recordings, flyers, notes and handouts from [your meetings, actions, classes or events], and what people said they learned.',
			declines:
				'Pictures of faces without a yes from the people in them. Sign-in sheets and lists of who was there. Home addresses and phone numbers. Plans that are not public yet. Anything that could be used against someone, and [anything else you leave out].',
			decides:
				'What we add is seen by stewards only until two of us agree to share it, first with the group and then more widely. Anyone who is in something can have it taken down at once by [how to reach you], and does not have to say why.'
		},
		fields: standard(
			['project', { label: 'Program or campaign' }],
			['contributors', { label: 'Who made it', help: 'Only people who said they want to be named.' }],
			['funder', { label: 'Grant or funder' }],
			'access_note'
		),
		kinds: ['photograph', 'video', 'audio', 'poster', 'document', 'report', 'oral-history', 'artwork'],
		seriesWord: 'Series',
		keepers: 'People the group has chosen. Their names are not listed here, to protect them.'
	},
	museum: {
		key: 'museum',
		label: 'A museum or library collection',
		hint: 'For an organization with a catalog, object numbers or a spreadsheet to bring in.',
		features: only('gatherings', 'names', 'findings'),
		mayPublishAlone: false,
		twoPeople:
			'Publishing takes two people, as in most museums. One person prepares a record, and a colleague checks it before the public sees it.',
		examples: {
			statement: '[The name of the museum] collects and cares for [what the collection covers]. These records are [all of it, or the part that is online so far].',
			answers_to: 'The [board or committee] of [the name of the museum], which reviews what has been published [how often].',
			collects: '[Kinds of material] that show [the subject of the museum], mainly from [year] to [year].',
			declines:
				'Objects we cannot care for properly. Objects without a clear history of ownership. Human remains. Records that name living people without their consent. [Anything else your collections policy declines.]',
			decides:
				'The [job title] prepares each record and a second member of staff approves it. Requests to change or remove something go to [who decides], who answers within [number] days.'
		},
		fields: standard(
			['medium', { label: 'Medium' }],
			['dimensions', { label: 'Dimensions' }],
			'credit_line',
			'lent_by',
			['accession_method', { label: 'How it was acquired' }],
			['acquired_date', { label: 'Date it was acquired' }],
			'provenance',
			['location', { label: 'Location in the building', help: 'Room, shelf and box.' }],
			'condition',
			['insurance_value', { label: 'Insurance value' }]
		),
		kinds: ['object', 'photograph', 'artwork', 'document', 'textile', 'poster', 'newspaper', 'print'],
		seriesWord: 'Series',
		keepers: 'Staff and volunteers of the organization. Their names are not listed here.'
	},
	'oral-history': {
		key: 'oral-history',
		label: 'Oral histories',
		hint: 'For a project that records interviews, with or without a grant.',
		features: only('gatherings', 'findings'),
		mayPublishAlone: false,
		twoPeople:
			'Publishing takes two people, and an interview also waits for the narrator’s own approval. That way nobody’s words are made public on one person’s say.',
		examples: {
			statement:
				'[The name of the project] records interviews with [who you are recording] about [the subject]. It is [paid for by the name of the grant or funder] and runs from [year] to [year].',
			answers_to: 'The people we interview, first. The project is run by [the name of the organization] and reports to [the funder, board or community group].',
			collects: 'Interviews with [who], and the photographs and papers they choose to share with them.',
			declines:
				'Recordings made without the speaker’s knowledge. Interviews where we cannot show that the narrator agreed. Stories about living people that could put them at risk. [Anything else you decline.]',
			decides:
				'Each narrator reads or hears their interview and decides what may be shared. Then two people from the project check it before it is published. A narrator can take an interview back at any time by [how to reach you].'
		},
		fields: [
			...standard(
				'project',
				['funder', { label: 'Grant or funder' }],
				'contributors',
				'years_covered',
				'running_time',
				'recorded_on',
				'access_note',
				'narrator_background',
				'release_form'
			),
			{ key: 'interview_number', label: 'Interview number', help: 'The number your project already uses.', shown: true }
		],
		kinds: ['oral-history', 'audio', 'video', 'photograph', 'document', 'letter'],
		seriesWord: 'Series',
		keepers: 'The people who run the project. Their names are not listed here.'
	},
	artist: {
		key: 'artist',
		label: 'My own work',
		hint: 'For a photographer or an artist keeping their own pictures, prints and papers.',
		features: only('gatherings', 'places', 'interviews', 'names', 'findings'),
		mayPublishAlone: true,
		twoPeople:
			'With two people, one sends a work and the other approves it before anyone sees it. You will need to invite the second person before you can publish.',
		examples: {
			statement: 'I am [your name], [what you make, and where]. This archive holds my work from [year] to now, with the notes, prints and papers around it.',
			answers_to: 'Me, [your name]. If I can no longer look after this archive, [the name of a person or organization] will.',
			collects: 'My own [photographs, paintings or other work], and the contact sheets, posters and papers that belong with it.',
			declines: 'Work by other people, unless I have their permission. Pictures of people who asked me not to show them. [Anything else you leave out.]',
			decides: 'I choose what is shown. If you are in one of these pictures and would like it taken down, write to me at [how to reach you] and I will answer.'
		},
		fields: standard(
			['medium', { label: 'Medium', help: 'For example, gelatin silver print, or acrylic on board.' }],
			['dimensions', { label: 'Dimensions', help: 'Height and width, with the unit.' }],
			'edition',
			'signature',
			'contributors',
			'exhibited',
			'published_in',
			['original_location', { help: 'For example, flat file 2, or sold to a collector.' }],
			'provenance',
			'price'
		),
		kinds: ['photograph', 'artwork', 'print', 'contact-sheet', 'poster', 'video', 'music'],
		seriesWord: 'Bodies of work',
		keepers: 'The artist, and anyone they have asked to help.'
	},
	family: {
		key: 'family',
		label: 'A family’s papers and photographs',
		hint: 'For letters, albums and recordings kept by relatives, for relatives.',
		features: only('exhibits', 'gatherings', 'findings'),
		mayPublishAlone: true,
		twoPeople:
			'With two people, one relative sends something and another approves it before it is shared. You will need to invite the second person before you can publish.',
		examples: {
			statement: 'These are the papers, photographs and recordings of the [family name] family of [place], kept for the people who come after us.',
			answers_to: 'The [family name] family. We talk about it at [a reunion, a holiday or a regular call].',
			collects: 'Letters, photographs, recipes, recordings and documents from [the branches of the family you mean].',
			declines: 'Medical and money matters of living relatives. Photographs of children without a parent’s consent. [Anything else you would rather keep off.]',
			decides: '[Who looks after it] adds things and asks the people in them first. Any relative can ask for something to be taken down, and it comes down while we talk.'
		},
		fields: standard(
			['original_location', { label: 'Who has the original', help: 'The relative who keeps it.' }],
			['inscription', { label: 'Written on the back', help: 'Word for word, even if you are not sure of it.' }],
			'lent_by',
			'scanned_from'
		),
		kinds: ['photograph', 'album', 'letter', 'document', 'oral-history', 'video', 'object'],
		seriesWord: 'Series',
		keepers: 'Members of the family, and anyone they have asked to help.'
	}
};

export const isStartingKey = (value: unknown): value is StartingKey => STARTING_KEYS.includes(value as StartingKey);

/** An unknown kind, perhaps from a newer version, gets the plainest advice. */
export const startingPoint = (kind: string | null | undefined): StartingPoint =>
	STARTING_POINTS[isStartingKey(kind) ? kind : 'community'];

/** All the kinds of item, grouped, with the likeliest groups and kinds first. */
export function kindGroups(kind: string | null | undefined) {
	const first = startingPoint(kind).kinds;
	const rank = (value: Kind) => (first.includes(value) ? first.indexOf(value) : first.length + KINDS.findIndex(([key]) => key === value));
	const label = (value: Kind) => KINDS.find(([key]) => key === value)![1];
	return KIND_GROUPS.map((group) => ({
		label: group.label,
		kinds: [...group.kinds].sort((a, b) => rank(a) - rank(b)).map((value) => ({ value, label: label(value) }))
	})).sort((a, b) => rank(a.kinds[0].value) - rank(b.kinds[0].value));
}

const BLANKS = new Set(
	STARTING_KEYS.flatMap((key) => Object.values(STARTING_POINTS[key].examples).flatMap((text) => text.match(/\[[^\]]+\]/g) ?? []))
);

/**
 * The first blank from an example that nobody has filled in yet. Every example
 * has at least one, so an example can never be saved exactly as it came.
 */
export function unfilledBlank(text: string): string | null {
	return (text.match(/\[[^\]]+\]/g) ?? []).find((blank) => BLANKS.has(blank)) ?? null;
}
