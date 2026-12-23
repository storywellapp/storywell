import { exhibitTexts } from './exhibits.ts';
import { lookCss, type Font } from './look.ts';
import { withPaths } from './names.ts';
import { readerData, readerPage } from './reader.ts';
import { roomFrom } from './room.ts';
import { standardTexts } from './standards.ts';
import { allFiles, rows, type Copy, type Row } from './tables.ts';
import { catalogTexts, type Placed, type Text } from './texts.ts';

/**
 * A copy is a folder in the BagIt format, which the Library of Congress and
 * others use to hand digital collections from one place to another:
 *
 *   START-HERE.html          opens the whole archive in a browser, offline
 *   READ-ME.txt              what this is, for someone who has never seen it
 *   data/files/…             every file, by item, with its own name
 *   data/catalog/…           spreadsheets, and storywell-export.json to bring it back
 *   data/text/…              transcripts and page text
 *   manifest-sha256.txt …    a fingerprint for each file
 *
 * What the public can see is the same thing without the wrapping, with an
 * index.html, so that the folder can be put on any web host as it is.
 */
export interface Plan {
	/** The archive's files, with where each goes, counted from the top of the copy. */
	files: Placed[];
	/** Everything the copy writes itself, except the fingerprints. */
	texts: Text[];
}

export function planFiles(copy: Copy): Placed[] {
	const top = copy.scope === 'public' ? '' : 'data/';
	return withPaths(allFiles(copy), rows(copy, 'items')).map((file) => ({ ...file, path: top + file.path }));
}

export function planTexts(copy: Copy, files: Placed[], fonts: Font[] = []): Text[] {
	const top = copy.scope === 'public' ? '' : 'data/';
	const inside = files.map((file) => ({ ...file, path: file.path.slice(top.length) }));
	const title = String(copy.collection.title ?? 'Archive');
	const room = roomFrom(copy, inside, top);
	return [
		{ path: copy.scope === 'public' ? 'index.html' : 'START-HERE.html', text: readerPage(title, `${top}reading%20room/`) },
		{ path: `${top}reading room/look.css`, text: lookCss(copy, fonts) },
		{ path: `${top}reading room/archive.js`, text: readerData(room) },
		...[...catalogTexts(copy, inside), ...standardTexts(copy), ...exhibitTexts(copy, inside)].map((one) => ({ path: top + one.path, text: one.text })),
		{ path: 'READ-ME.txt', text: readMe(copy) }
	];
}

export const plan = (copy: Copy): Plan => {
	const files = planFiles(copy);
	return { files, texts: planTexts(copy, files) };
};

function readMe(copy: Copy): string {
	const title = String(copy.collection.title ?? 'an archive');
	const day = copy.exported_at.slice(0, 10);
	const from = `${copy.site.name} (${copy.site.address})`;
	if (copy.scope === 'public') {
		return `${title.toUpperCase()}

This folder is a small website. It holds what any visitor could see of
"${title}" on ${day}, from ${from}.

Open index.html to read it. To put it online, upload the whole folder to
any web host. It needs no database, no program and no account with us.

If an older one is there already, delete that one first. Otherwise things
that were closed since would still be on the web.
`;
	}
	return `${title.toUpperCase()}

This folder is a complete copy of "${title}",
made on ${day} from ${from}.

TO READ IT
Open START-HERE.html. It opens in any web browser and does not need the
internet.

WHAT IS HERE
data/files     every photograph, recording and document, with the name it
               arrived with, in a folder for each item
data/catalog   everything written about them, as spreadsheets
data/text      transcripts and page text, as plain text

For another archive: data/catalog/dublin-core.csv is the catalog in Dublin
Core, and guide-ead.xml, when it is there, is the guide to the collection
in EAD. ArchivesSpace, Omeka and most library systems read one or both.

KEEP IT PRIVATE
It includes things that were not open to everyone. Keep it where only the
people who look after this archive can reach it.

TO CHECK IT
The files named manifest-sha256.txt and tagmanifest-sha256.txt hold a
fingerprint for every file here. Any tool that reads BagIt can compare
them. Or, with Node.js installed and storywell.mjs beside this folder:
    node storywell.mjs verify "THE NAME OF THIS FOLDER"

TO PUT IT BACK ONLINE
Set up a new Storywell archive (free, from https://storywell.app). In its
settings, choose "Bring in a copy" and pick this folder.
`;
}

/** BagIt writes these three characters as codes, because a name could hold a line break. */
export const encodePath = (path: string) => path.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
export const decodePath = (path: string) => path.replace(/%0A/gi, '\n').replace(/%0D/gi, '\r').replaceAll('%25', '%');

/**
 * The list a copy for visitors keeps of its own files, so that the next one made
 * in the same folder takes out whatever has been closed since. The folder goes
 * on the web, and a file nobody lists there can still be opened.
 */
export const VISITOR_LIST = 'list-of-files.txt';
export const visitorList = (entries: { path: string; sha256: string }[]) => fingerprintLines(entries);

/** Why a copy of this kind cannot go into a folder that has the other kind, or null. */
export const wrongFolder = (scope: Copy['scope'], has: { bag: boolean; visitorList: boolean }): string | null =>
	scope === 'public' && has.bag
		? 'That folder holds a complete copy, with private things in it. Choose another place for the copy that visitors may see.'
		: scope !== 'public' && has.visitorList
			? 'That folder holds a copy for visitors, which may be on the web. Choose another place for the complete copy.'
			: null;

const fingerprintLines = (list: { path: string; sha256: string }[]) =>
	list.map((one) => `${one.sha256}  ${encodePath(one.path)}`).sort((a, b) => (a.slice(66) < b.slice(66) ? -1 : 1)).join('\n') + '\n';

export interface Sealed {
	path: string;
	sha256: string;
	size: number;
}

/** The files that make the folder a bag. `hash` gives the SHA-256 of some text. */
export async function seal(copy: Copy, entries: Sealed[], hash: (text: string) => Promise<string> | string, made = new Date()): Promise<Text[]> {
	const lines = fingerprintLines;
	const payload = entries.filter((one) => one.path.startsWith('data/'));
	const tags = entries.filter((one) => !one.path.startsWith('data/'));
	const bytes = payload.reduce((sum, one) => sum + one.size, 0);
	const texts: Text[] = [
		{ path: 'bagit.txt', text: 'BagIt-Version: 1.0\nTag-File-Character-Encoding: UTF-8\n' },
		{
			path: 'bag-info.txt',
			text:
				[
					`Source-Organization: ${oneLine(copy.collection.title ?? copy.site.name)}`,
					`External-Identifier: ${oneLine(copy.site.address)}`,
					`Bagging-Date: ${made.toISOString().slice(0, 10)}`,
					`Payload-Oxum: ${bytes}.${payload.length}`,
					'Bag-Software-Agent: Storywell',
					`Internal-Sender-Description: Full copy. ${rows(copy, 'items').length} items. Includes restricted material.`
				].join('\n') + '\n'
		},
		{ path: 'manifest-sha256.txt', text: lines(payload) }
	];
	const sealed = [...tags, ...(await Promise.all(texts.map(async (one) => ({ path: one.path, sha256: await hash(one.text) }))))];
	return [...texts, { path: 'tagmanifest-sha256.txt', text: lines(sealed) }];
}

const oneLine = (value: unknown) => String(value ?? '').replace(/[\r\n]+/g, ' ');

/** Reads a list of fingerprints. A path that would leave the folder is refused. */
export function readManifest(text: string): { path: string; sha256: string; safe: boolean }[] {
	return text
		.split(/\r?\n/)
		.filter(Boolean)
		.map((line) => {
			const [, sha256 = '', path = ''] = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line) ?? [];
			const plain = decodePath(path);
			return { path: plain, sha256: sha256.toLowerCase(), safe: Boolean(sha256) && safePath(plain) };
		});
}

export const safePath = (path: string) => path !== '' && !/^([/\\]|[a-z]:)/i.test(path) && !path.split(/[/\\]/).some((part) => part === '..' || part === '.' || part === '');

/** Files from an earlier copy in the same folder that the archive no longer has. */
export const leftOver = (before: { path: string; sha256: string }[], now: Row[] | Placed[]): { path: string; sha256: string }[] => {
	const kept = new Set((now as Placed[]).map((file) => file.path));
	return before.filter((one) => one.path.startsWith('data/files/') && !kept.has(one.path));
};
