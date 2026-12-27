import type { Row } from './tables.ts';

/**
 * Where each file goes in a copy. People open these folders in ten years on
 * computers nobody has met yet, so every file keeps the name it arrived with, in
 * a folder named after its item, and every name is safe on Windows, macOS and
 * Linux.
 *
 *   files/HS-0001/Letter from Martha.tif
 *   files/HS-0001/web copies/Letter from Martha.jpg
 */
export const EXTENSIONS: Record<string, string> = {
	'application/pdf': 'pdf',
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/gif': 'gif',
	'image/avif': 'avif',
	'image/heic': 'heic',
	'image/heif': 'heif',
	'image/tiff': 'tif',
	'audio/mpeg': 'mp3',
	'audio/mp4': 'm4a',
	'audio/x-m4a': 'm4a',
	'audio/aac': 'aac',
	'audio/flac': 'flac',
	'audio/webm': 'webm',
	'audio/ogg': 'ogg',
	'audio/wav': 'wav',
	'audio/x-wav': 'wav',
	'video/mp4': 'mp4',
	'video/webm': 'webm',
	'video/quicktime': 'mov',
	'model/gltf-binary': 'glb',
	'text/plain': 'txt'
};

const FOLDERS: Record<string, string> = {
	original: '',
	thumb: 'small pictures/',
	web_copy: 'web copies/',
	access_copy: 'for visitors/',
	consent: 'consent/',
	letter: 'letters of permission/'
};

export const ROLE_LABEL: Record<string, string> = {
	original: 'The original',
	thumb: 'Small picture',
	access_copy: 'The copy visitors get',
	web_copy: 'Web copy',
	consent: 'Consent form'
};

/** Names Windows keeps for itself, with or without an ending. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

/** One folder or file name that every system accepts. */
export function safeName(value: string, longest = 120): string {
	const plain = value
		.normalize('NFC')
		.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff<>:"/\\|?*]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		// Windows drops dots and spaces at the end, and a dot at the start hides a file.
		.replace(/^\.+/, '')
		.replace(/[. ]+$/, '');
	const ending = /\.[a-z0-9]{1,8}$/i.exec(plain)?.[0] ?? '';
	const stem = [...plain.slice(0, plain.length - ending.length)].slice(0, longest - ending.length).join('').trim();
	const name = (stem || 'file') + ending;
	return RESERVED.test(name) ? `_${name}` : name;
}

/** The name it arrived with, and an ending that opens it if it had none. */
function fileName(file: Row): string {
	const name = safeName(String(file.name ?? ''));
	const ending = EXTENSIONS[String(file.mime ?? '')];
	if (/\.[a-z0-9]{1,8}$/i.test(name) || !ending) return name;
	return `${name}.${ending}`;
}

export const itemFolder = (item: Row | undefined): string => (item ? safeName(String(item.accession ?? ''), 60) : 'other');

/** Adds a `path` to every file, counted from the folder the copy's contents are in. Two files never share one. */
export function withPaths<T extends Row>(files: T[], items: Row[]): (T & { path: string })[] {
	const byId = new Map(items.map((item) => [item.id, item]));
	const used = new Set<string>();
	return files.map((file) => {
		const folder = `files/${file.role === 'letter' ? '' : `${itemFolder(byId.get(file.item_id))}/`}${FOLDERS[String(file.role)] ?? 'other files/'}`;
		const name = fileName(file);
		const ending = /\.[a-z0-9]{1,8}$/i.exec(name)?.[0] ?? '';
		let path = folder + name;
		// Compared in small letters, because Windows and macOS see "A.jpg" and "a.jpg" as one file.
		for (let n = 2; used.has(path.toLowerCase()); n++) path = `${folder}${name.slice(0, name.length - ending.length)} (${n})${ending}`;
		used.add(path.toLowerCase());
		return { ...file, path };
	});
}
