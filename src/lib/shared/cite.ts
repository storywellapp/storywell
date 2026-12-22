import { kindLabel } from './vocab.ts';

/** What a citation can be made from. Empty means not known, and is left out. */
export interface Citable {
	accession: string;
	/** The number the organization itself uses, when it has one. */
	local_id?: string;
	title: string;
	kind: string;
	creator: string;
	date_text: string;
	collection: string;
	archive: string;
	url: string;
}

/** A run of text, set in italics or not. */
export interface Run {
	text: string;
	italic?: boolean;
}

export interface Citation {
	style: string;
	runs: Run[];
}

/** Ends a part with a full stop, unless it already ends a sentence. */
const stop = (text: string) => (/[.?!]["”’']?$/.test(text) ? text : `${text}.`);
/** Puts a title in quotation marks with its full stop inside, as American styles do. */
const quoted = (title: string) => `“${stop(title.replaceAll('“', '‘').replaceAll('”', '’'))}”`;

/**
 * The same facts in the three styles teachers and editors ask for. Names stay
 * exactly as the archive wrote them: turning "Bethel Church" or "Lena Sayles"
 * around would mean guessing which word is a family name.
 */
export function citations(item: Citable): Citation[] {
	const number = [item.local_id, item.accession].filter(Boolean).join(', ');
	const creator = item.creator.trim();
	const date = item.date_text.trim();
	const kind = kindLabel(item.kind);
	// A collection named after the archive would only repeat it.
	const held = item.collection && item.collection !== item.archive ? [item.collection] : [];

	const chicago: Run[] = [
		{ text: [creator && stop(creator), quoted(item.title), date && stop(date), stop(kind), stop([number, ...held, item.archive].join(', ')), `${item.url}.`].filter(Boolean).join(' ') }
	];

	const mla: Run[] = [
		{ text: `${creator ? `${stop(creator)} ` : ''}${quoted(item.title)} ` },
		{ text: item.archive, italic: true },
		{ text: `, ${[...(date ? [date] : []), ...held, number, item.url].join(', ')}.` }
	];

	const written = date ? `(${date}).` : '(n.d.).';
	const place = ` ${stop([...held, item.archive].join(', '))} ${item.url}`;
	const work: Run[] = [
		{ text: item.title, italic: true },
		{ text: ` (${number}) [${kind}].` }
	];
	const apa: Run[] = creator
		? [{ text: `${stop(creator)} ${written} ` }, ...work, { text: place }]
		: [...work, { text: ` ${written}${place}` }];

	return [
		{ style: 'Chicago', runs: chicago },
		{ style: 'MLA', runs: mla },
		{ style: 'APA', runs: apa },
		{ style: 'Link', runs: [{ text: item.url }] }
	];
}

export const plainText = (runs: Run[]): string => runs.map((run) => run.text).join('');

/** One line of credit: who made it, who holds the rights if someone else does, and where it is kept. */
export function creditLine(item: { creator: string; rights_holder: string; collection: string; archive: string }): string {
	const maker = item.creator.trim();
	const holder = item.rights_holder.trim();
	const parts = [maker, holder && holder !== maker ? `Rights: ${holder}` : '', item.collection !== item.archive ? item.collection : '', item.archive];
	return parts.filter(Boolean).map((part) => part.replace(/\.$/, '')).join('. ') + '.';
}
