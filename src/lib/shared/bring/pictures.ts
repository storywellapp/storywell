/**
 * Turns a folder of pictures, with no list, into one. Pictures of the same
 * thing are put together by their names, and the words inside them fill the
 * boxes. The grouping is a guess that the person sees and can change.
 */
import { inOrder } from '../match-files.ts';
import type { Sheet, SheetRow } from '../csv.ts';
import type { PhotoWords } from './photo-words.ts';

export type Together = 'guess' | 'apart' | 'folders';

export interface Named {
	/** Folders and name. */
	path: string;
}

const nameOf = (path: string) => path.split('/').pop() ?? path;
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
const stemOf = (path: string) => nameOf(path).replace(/\.[a-z0-9]{1,5}$/i, '');

const SIDES = 'front|back|recto|verso|obverse|reverse|side|top|bottom|base|left|right|inside|outside|cover|spine|detail|overall|label|signature|mark|edited|crop|cropped';
const SIDE = new RegExp(`^(.*?[^\\s_-])[\\s_-]+(?:${SIDES})[\\s_-]?\\d*$`, 'i');
const PAGE = /^(.*?[^\s_-])[\s_-]+(?:p|pg|page|pages)[\s_-]?\d+$/i;
const NUMBERED = /^(.*?[^\s_-])(?:[\s_-]+(\d{1,4})|\s*\((\d{1,3})\))$/;
/** The names that cameras, phones and scanners give. What follows only counts pictures. */
const BY_MACHINE = /^(img|dsc|dscn|dscf|dscn?|pict|p|pxl|mvc|cimg|imgp|gopr|dji|sam|hpim|kif|scan|scanned|scan\d*|image|images?|photo|photos?|picture|pictures?|pic|file|doc|document|untitled|new|copy|screenshot|wp|epson|canon|brother|scn|crw|_mg|mg)$/i;
/** 1994.12.3 and the like: a number a museum gave. */
const OBJECT_NUMBER = /^(?:[a-z]{1,6}[\s._-]?)?(?:19|20)\d{2}[.\-_]\d+(?:[.\-]\d+){0,4}[a-z]?$/i;

export const madeByMachine = (path: string) => {
	const stem = stemOf(path).replace(/[\s_-]*\(?\d+\)?/g, '').trim();
	return stem === '' || BY_MACHINE.test(stem);
};

/** The name without what only says which side or page it is. */
function baseOf(path: string): { base: string; sure: boolean } {
	const stem = stemOf(path);
	const side = stem.match(SIDE) ?? stem.match(PAGE);
	if (side) return { base: side[1], sure: true };
	const numbered = stem.match(NUMBERED);
	if (!numbered || madeByMachine(path)) return { base: stem, sure: true };
	// "1994.12.3-002" is the second picture of 1994.12.3. "picnic 2" could be the second of forty different ones.
	return { base: numbered[1], sure: /\d/.test(numbered[1]) || /^0/.test(numbered[2] ?? '') };
}

/** Past this many, "picnic 1" to "picnic 40" are more likely forty photographs than one thing. */
const FEW = 6;

/** Which pictures belong together, as lists of positions in `files`. Every picture is in exactly one. */
export function groupPictures(files: Named[], together: Together = 'guess'): number[][] {
	const groups = new Map<string, number[]>();
	const order = files.map((_, index) => index).sort((a, b) => natural.compare(files[a].path, files[b].path));
	const add = (key: string, index: number) => (groups.has(key) ? groups.get(key)!.push(index) : groups.set(key, [index]));
	if (together === 'folders') {
		for (const index of order) {
			const folder = folderOf(files[index].path);
			// Loose pictures at the top, beside other folders, stand alone.
			add(folder.includes('/') || !files.some((file) => folderOf(file.path).startsWith(`${folder}/`)) ? folder : `${folder}/${index}`, index);
		}
	} else if (together === 'apart') for (const index of order) add(String(index), index);
	else {
		const key = (path: string, base: string) => `${folderOf(path)}/${base}`.toLowerCase();
		const loose = new Map<string, number>();
		const stems = new Set(files.map((file) => key(file.path, stemOf(file.path))));
		for (const file of files) {
			const { base, sure } = baseOf(file.path);
			if (!sure) loose.set(key(file.path, base), (loose.get(key(file.path, base)) ?? 0) + 1);
		}
		for (const index of order) {
			const { path } = files[index];
			const { base, sure } = baseOf(path);
			const shared = key(path, base);
			const joins = sure || stems.has(shared) || (loose.get(shared) ?? 0) <= FEW;
			add(joins ? shared : key(path, stemOf(path)), index);
		}
	}
	return [...groups.values()].map((group) => {
		const names = group.map((index) => {
			const stem = stemOf(files[index].path);
			return { index, name: nameOf(files[index].path), listed: -1, view: stem.slice(baseOf(files[index].path).base.length).replace(/[\s_()-]+/g, ' ').trim().toLowerCase() };
		});
		return inOrder(names).map((one) => one.index);
	});
}

const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export interface PictureChoices {
	/** Whether the folder names become the series. */
	folders: boolean;
	/** Whether the day the camera wrote is the date of the thing. True for photographs, false for pictures of paintings or objects. */
	cameraDates: boolean;
	/** The kind of thing a file is, when its own kind says so. Nothing for a picture, which could be of anything. */
	kindOf?: (path: string) => string;
}

const tidyName = (stem: string) => {
	const words = stem.replace(/[_]+/g, ' ').replace(/(?<=\D)-(?=\D)/g, ' ').replace(/\s+/g, ' ').trim();
	return words ? words[0].toUpperCase() + words.slice(1) : 'Untitled';
};

const firstSentence = (text: string) => {
	const line = text.split('\n')[0];
	const stop = line.search(/[.?!](\s|$)/);
	const sentence = stop === -1 ? line : line.slice(0, stop);
	return sentence.length <= 160 ? sentence.trim() : '';
};

const HEADINGS = ['Your object number', 'Title', 'Description', 'Made by', 'Date', 'Rights', 'Subjects', 'Series, album or box', 'Kind of thing'];

/** One row for each group. The words of the first picture that has any are used, and the others add what is missing. */
export function picturesSheet(files: Named[], groups: number[][], words: PhotoWords[], choices: PictureChoices): Sheet {
	const top = commonFolder(files.map((file) => folderOf(file.path)));
	const rows = groups.map((group, index): SheetRow => {
		const first = files[group[0]];
		const all = group.map((one) => words[one]);
		const say = (key: 'title' | 'caption' | 'creator' | 'date' | 'taken' | 'rights') => all.map((one) => one[key]).find(Boolean) ?? '';
		const base = group.length > 1 ? baseOf(first.path).base : stemOf(first.path);
		const number = OBJECT_NUMBER.test(base) ? base : '';
		const captions = [...new Set(all.map((one) => one.caption).filter(Boolean))];
		const named = say('title');
		const caption = captions[0] ? firstSentence(captions[0]) : '';
		const title = named || caption || (number ? '' : tidyName(madeByMachine(first.path) ? stemOf(first.path) : base));
		const description = captions.join('\n\n');
		const folder = folderOf(first.path).slice(top.length).replace(/^\//, '');
		return {
			n: index + 1,
			files: group.map((one) => files[one].path),
			cells: [
				number,
				title,
				description.replace(/\.$/, '') === title ? '' : description,
				say('creator'),
				say('date') || (choices.cameraDates ? say('taken') : ''),
				say('rights'),
				[...new Set(all.flatMap((one) => one.keywords))].map((word) => word.replaceAll(';', ',')).join('; '),
				choices.folders ? folder.replaceAll('/', ' / ') : '',
				choices.kindOf?.(first.path) ?? ''
			]
		};
	});
	return { headings: HEADINGS, rows, notes: [] };
}

/** The folder that every picture is in, which says nothing about any one of them. */
export function commonFolder(folders: string[]): string {
	if (folders.length === 0) return '';
	const parts = folders[0].split('/');
	let shared = parts.length;
	for (const folder of folders) {
		const other = folder.split('/');
		while (shared > 0 && parts.slice(0, shared).join('/') !== other.slice(0, shared).join('/')) shared--;
	}
	return parts.slice(0, shared).join('/');
}

/** Words kept beside a picture, such as beach.jpg.json or beach.xmp, and the picture they are about. */
export function sidecarOf(path: string, pictures: Map<string, number>): number | undefined {
	const lower = path.toLowerCase();
	if (lower.endsWith('.xmp')) return pictures.get(lower.slice(0, -4)) ?? pictures.get(`${lower.slice(0, -4)}.*`);
	if (!lower.endsWith('.json')) return undefined;
	// Google cuts long names short: beach.jpg.supplemental-metadata.json, beach.jpg.suppl.json, beach.jpg.json.
	return pictures.get(lower.slice(0, -5)) ?? pictures.get(lower.slice(0, -5).replace(/\.s[a-z-]*$/, ''));
}

