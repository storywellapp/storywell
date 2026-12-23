/**
 * Sorts what a person chose into lists and pictures. A ZIP is looked into, and
 * nothing in it is unpacked until it is needed.
 */
import { isStray } from '../match-files.ts';
import { cleanPath, listZip, unzipOne, type PackedFile } from './unzip.ts';

export interface Piece {
	/** Folders and name. */
	path: string;
	name: string;
	size: number;
	open(): Promise<File>;
}

export interface Gathered {
	/** Files that may hold the list, the likeliest first. */
	lists: Piece[];
	/** The second file of a database table. */
	beside: Piece[];
	pictures: Piece[];
	/** System files that were left out. */
	strays: number;
}

/** A picture or recording inside a ZIP may be as large as one upload is allowed to be in the browser's memory. */
const LARGEST_INSIDE = 1024 * 1024 * 1024;

const LISTS = ['xlsx', 'csv', 'tsv', 'tab', 'htm', 'html', 'xml', 'dbf', 'json', 'jsonl', 'ndjson', 'mrc', 'marcxml', 'mer', 'xls', 'docx', 'txt'];
const endingOf = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
const nameOf = (path: string) => path.split('/').pop() ?? path;

export const pieceOf = (file: File, path = file.webkitRelativePath || file.name): Piece => ({ path: cleanPath(path), name: file.name, size: file.size, open: async () => file });

/** People put ZIP files inside ZIP files. Past this many, one is kept as it is. */
const DEEPEST = 3;

/** Looks inside every ZIP, and inside any ZIP in there. A workbook is a ZIP too, and stays whole. */
export async function openZips(pieces: Piece[], deep = 0): Promise<Piece[]> {
	const all: Piece[] = [];
	for (const piece of pieces) {
		if (endingOf(piece.name) !== 'zip') {
			all.push(piece);
			continue;
		}
		const zip = await piece.open();
		let last: { packed: PackedFile; file: Promise<File> } | null = null;
		for (const packed of await listZip(zip)) {
			if (packed.path.startsWith('__MACOSX/')) continue;
			const name = nameOf(packed.path);
			const open = () => {
				// One at a time stays unpacked, so that a large ZIP does not fill the memory.
				if (last?.packed !== packed) last = { packed, file: unzipOne(zip, packed, LARGEST_INSIDE).then((blob) => new File([blob], name)) };
				return last.file;
			};
			const inside: Piece = { path: deep ? `${piece.path.replace(/\.zip$/i, '')}/${packed.path}` : packed.path, name, size: packed.size, open };
			if (endingOf(name) === 'zip' && !name.startsWith('.') && packed.size > 0 && deep + 1 < DEEPEST) all.push(...(await openZips([inside], deep + 1)));
			else all.push(inside);
		}
	}
	return all;
}

const kept = (pieces: Piece[]) => pieces.filter((piece) => !isStray(piece.name) && !piece.path.split('/').some((part) => part.startsWith('.') || part === '__MACOSX'));

/** Everything is a picture, or a recording or paper, except the small notes kept beside them. */
export async function gatherPictures(chosen: Piece[]): Promise<{ pictures: Piece[]; sidecars: Piece[]; strays: number; empty: Piece[] }> {
	const all = await openZips(chosen);
	const isNote = (piece: Piece) => /\.(xmp|json)$/i.test(piece.name);
	const real = kept(all).filter((piece) => !isNote(piece));
	const pictures = real.filter((piece) => piece.size > 0);
	// There is nothing in these to keep, and a draft for one would only puzzle people.
	const empty = real.filter((piece) => piece.size === 0);
	const sidecars = all.filter((piece) => isNote(piece) && !piece.name.startsWith('.'));
	return { pictures, sidecars, strays: all.length - real.length - sidecars.length, empty };
}

export async function gather(chosen: Piece[]): Promise<Gathered> {
	const all = await openZips(chosen);
	const real = kept(all);
	const beside = real.filter((piece) => ['dbt', 'fpt', 'cdx', 'mdx', 'ndx'].includes(endingOf(piece.name)));
	const isList = (piece: Piece) => LISTS.includes(endingOf(piece.name)) && !/^(read ?me|licen[sc]e|manifest)/i.test(piece.name);
	const rank = (piece: Piece) => LISTS.indexOf(endingOf(piece.name)) + piece.path.split('/').length * 0.1;
	const lists = real.filter(isList).sort((a, b) => rank(a) - rank(b) || b.size - a.size);
	const rest = real.filter((piece) => !lists.includes(piece) && !beside.includes(piece));
	// One file of an unknown kind is most likely meant as the list, and the reader explains what to do with it.
	if (lists.length === 0 && all.length === 1 && chosen.length === 1 && chosen[0] === all[0]) return { lists: rest, beside, pictures: [], strays: 0 };
	return { lists, beside, pictures: rest, strays: all.length - real.length };
}
