/** How two items in a collection belong together, read from either side. */
export type LinkKind = 'with' | 'part' | 'copy' | 'answers';

export interface LinkChoice {
	value: string;
	label: string;
	kind: LinkKind;
	/** True when the item being edited is the second of the two: "Has part" is "Part of", seen from the album. */
	back: boolean;
	/** The word library systems use for it. */
	dc: string;
}

export const LINK_CHOICES: readonly LinkChoice[] = [
	{ value: 'with', label: 'Goes with', kind: 'with', back: false, dc: 'dcterms:relation' },
	{ value: 'part', label: 'Part of', kind: 'part', back: false, dc: 'dcterms:isPartOf' },
	{ value: 'whole', label: 'Has part', kind: 'part', back: true, dc: 'dcterms:hasPart' },
	{ value: 'copy', label: 'Another copy of', kind: 'copy', back: false, dc: 'dcterms:relation' },
	{ value: 'answers', label: 'Answers', kind: 'answers', back: false, dc: 'dcterms:relation' },
	{ value: 'answered', label: 'Answered by', kind: 'answers', back: true, dc: 'dcterms:relation' }
];

/** Neither side comes first when two things simply go together. */
export const isMutual = (kind: LinkKind) => kind === 'with' || kind === 'copy';

export const linkChoice = (kind: LinkKind, back: boolean): LinkChoice =>
	LINK_CHOICES.find((choice) => choice.kind === kind && (isMutual(kind) || choice.back === back))!;
