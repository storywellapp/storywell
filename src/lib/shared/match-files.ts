/**
 * Works out which scan belongs to which item from its file name. Institutions
 * name files after the object number and add something: 1994.12.3_front.tif,
 * 1994.12.3-002.jpg, 1994.12.3a.jpg. A sure match is made for the person. A
 * guess is shown to them as a guess.
 */

export interface Wanted {
	id: string;
	accession: string;
	local_id: string;
	/** File names the sheet listed for this item, in order. */
	names: string[];
}

export interface FileMatch {
	name: string;
	state: 'matched' | 'doubtful' | 'unmatched';
	itemId: string | null;
	why: string;
	/** Position in the sheet's own list of files, if it was listed there. */
	listed: number;
	/** What follows the number: "front", "002", or nothing. */
	view: string;
}

const IGNORE = /^(\.|~\$|thumbs\.db$|desktop\.ini$)|\.(xmp|ini|tmp|db)$/i;
export const isStray = (name: string) => IGNORE.test(name.split('/').pop() ?? name);

const VIEW =
	/^(\d{1,4}|[a-z]|\d{1,3}[a-z]|[rv]|front|back|verso|recto|obverse|reverse|side|top|bottom|base|left|right|inside|inner|outside|cover|spine|detail|det|overall|full|view|label|signature|mark|open|closed|edited|crop|cropped|master|archive|access|web|scan|copy|final|hires|lores|p|pg|page|img|image|no|of)\d*$/;

const stem = (name: string) => (name.split(/[\\/]/).pop() ?? name).replace(/\.[a-z0-9]{1,5}$/i, '');
const PIECES = /[\s_./,()[\]+–—-]+/;
const pieces = (text: string) => text.toLowerCase().split(PIECES).filter(Boolean);
/** 1994.012.0003 and 1994.12.3 are the same number written two ways. */
const bare = (parts: string[]) => parts.map((part) => part.replace(/^0+(?=\d)/, '')).join('.');

export function matchFiles(names: string[], items: Wanted[]): FileMatch[] {
	const listed = new Map<string, { id: string; at: number }[]>();
	const listedStem = new Map<string, { id: string; at: number }[]>();
	const numbers = new Map<string, Wanted[]>();
	const loose = new Map<string, Wanted[]>();
	const whole = new Map<string, { id: string; at: number }[]>();
	const squeezed = new Map<string, Wanted[]>();
	const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
		const have = map.get(key);
		if (have) have.push(value);
		else map.set(key, [value]);
	};
	for (const item of items) {
		item.names.forEach((path, at) => {
			const name = path.split('/').pop() ?? path;
			// A folder of pictures brought in without a list keeps the folders too, since two may hold the same name.
			if (name !== path) push(whole, path.toLowerCase(), { id: item.id, at });
			push(listed, name.toLowerCase(), { id: item.id, at });
			push(listedStem, stem(name).toLowerCase(), { id: item.id, at });
		});
		for (const number of new Set([item.local_id, item.accession])) {
			const parts = pieces(number);
			if (parts.length === 0) continue;
			push(numbers, parts.join('.'), item);
			push(loose, bare(parts), item);
			if (parts.length > 1) push(squeezed, parts.join(''), item);
		}
	}
	const only = <T extends { id: string }>(found: T[] | undefined) => (found && new Set(found.map((entry) => entry.id)).size === 1 ? found[0] : null);

	return names.map((path): FileMatch => {
		const name = path.split('/').pop() ?? path;
		const base = stem(name);
		const result = (state: FileMatch['state'], itemId: string | null, why = '', view = '', at = -1): FileMatch => ({ name: path, state, itemId, why, view, listed: at });

		const exact = path !== name ? only(whole.get(path.toLowerCase())) : null;
		if (exact) return result('matched', exact.id, 'Your list has the name of this file.', '', exact.at);
		const named = listed.get(name.toLowerCase()) ?? listedStem.get(base.toLowerCase());
		if (named) {
			const one = only(named);
			if (one) return result('matched', one.id, 'Your list has the name of this file.', '', one.at);
			return result('doubtful', named[0].id, 'Your list has the name of this file on more than one row.', '', named[0].at);
		}

		// The sheet names 200322.jpg, and PastPerfect calls the other pictures of the same thing 200322-2.jpg and 200322-3.jpg.
		const further = base.match(/^(.+?)[-_ ](\d{1,3})$/);
		const sibling = further && only(listedStem.get(further[1].toLowerCase()));
		if (sibling) return result('matched', sibling.id, '', further[2]);

		const parts = pieces(base);
		const letters = base.toLowerCase();
		for (let count = parts.length; count > 0; count--) {
			const found = numbers.get(parts.slice(0, count).join('.'));
			if (!found) continue;
			const item = found[0];
			const rest = parts.slice(count);
			const view = rest.join(' ');
			if (!only(found)) return result('doubtful', item.id, 'More than one item has this number.', view);
			if (rest.length === 0) return result('matched', item.id);
			const number = pieces(item.local_id).join('.') === parts.slice(0, count).join('.') ? item.local_id : item.accession;
			// 1994.12.3.4.jpg could be the fourth picture, or object 1994.12.3.4 that is missing from the sheet.
			let from = 0;
			for (const part of parts.slice(0, count)) from = letters.indexOf(part, from) + part.length;
			const between = letters[from] ?? '';
			if (/^\d/.test(rest[0]) && number.includes(between) && !/^0\d/.test(rest[0])) {
				return result('doubtful', item.id, `This could be a picture of ${number}, or a different object that is not in the sheet.`, view);
			}
			if (rest.every((part) => VIEW.test(part)) || pieces(number).length > 1) return result('matched', item.id, '', view);
			return result('doubtful', item.id, `The name begins with ${number}, but the rest may mean something else.`, view);
		}

		// 1994.12.3a.jpg: a letter straight after the number.
		const lettered = letters.match(/^(.*\d)([a-z])$/);
		if (lettered) {
			const one = only(numbers.get(pieces(lettered[1]).join('.')));
			if (one) return result('matched', one.id, '', lettered[2]);
		}

		for (let count = parts.length; count > 0; count--) {
			const one = only(loose.get(bare(parts.slice(0, count))));
			if (one && pieces(one.local_id || one.accession).length > 1) {
				return result('doubtful', one.id, `This looks like ${one.local_id || one.accession}, written with different zeros.`, parts.slice(count).join(' '));
			}
		}
		const run = only(squeezed.get((further?.[1] ?? base).toLowerCase()));
		if (run) return result('doubtful', run.id, `This looks like ${run.local_id || run.accession} without its dots, which is how PastPerfect names pictures.`, further?.[2] ?? '');
		for (let from = 1; from < parts.length; from++) {
			for (let count = parts.length; count > from + 1; count--) {
				const one = only(numbers.get(parts.slice(from, count).join('.')) ?? loose.get(bare(parts.slice(from, count))));
				if (one) return result('doubtful', one.id, `The number ${one.local_id || one.accession} is in the middle of the name.`, parts.slice(count).join(' '));
			}
		}
		return result('unmatched', null);
	});
}

const RANK: [RegExp, number][] = [
	[/^$/, 0],
	[/\b(front|recto|obverse|overall|full|cover|r)\b/, 1],
	[/\b(back|verso|reverse|v)\b/, 3]
];
const rank = (view: string) => RANK.find(([pattern]) => pattern.test(view))?.[1] ?? 2;
const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The order the files of one item are shown in: as the sheet lists them, then front, numbered views, back. */
export function inOrder<T extends Pick<FileMatch, 'name' | 'listed' | 'view'>>(files: T[]): T[] {
	return [...files].sort(
		(a, b) =>
			(a.listed === -1 ? 1 : 0) - (b.listed === -1 ? 1 : 0) || a.listed - b.listed || rank(a.view) - rank(b.view) || natural.compare(a.name, b.name)
	);
}
