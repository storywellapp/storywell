import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { leftOver, planFiles, planTexts, readManifest, safePath, seal, VISITOR_LIST, visitorList, wrongFolder, type Sealed } from '../src/lib/shared/copy/bag.ts';
import { readCopy } from '../src/lib/shared/copy/fetch.ts';
import { readFonts } from '../src/lib/shared/copy/look.ts';
import { EXTENSIONS } from '../src/lib/shared/copy/names.ts';
import { csv } from '../src/lib/shared/copy/texts.ts';

const USAGE = `node storywell.mjs export --from URL --key KEY --to FOLDER
node storywell.mjs export --from URL --key KEY --to FOLDER --public yes
node storywell.mjs verify FOLDER`;

function args(list: string[]): Record<string, string> {
	const options: Record<string, string> = {};
	for (let i = 0; i < list.length; i++) if (list[i].startsWith('--')) options[list[i].slice(2)] = list[++i] ?? '';
	return options;
}

async function hashFile(path: string): Promise<string> {
	const hash = createHash('sha256');
	await pipeline(createReadStream(path), hash);
	return hash.digest('hex');
}
const hashText = (text: string) => createHash('sha256').update(text).digest('hex');
const sizeOf = async (path: string) => (await stat(path).catch(() => null))?.size ?? null;

async function exportArchive({ from, key, to, public: open }: Record<string, string>) {
	if (!from || !key || !to) {
		console.error(`Usage: ${USAGE}`);
		process.exit(2);
	}
	const scope = open ? 'public' : 'everything';
	const origin = from.replace(/\/$/, '');
	const headers = { Authorization: `Bearer ${key}` };
	const get = async <T>(path: string): Promise<T> => {
		const response = await fetch(origin + path, { headers });
		if (!response.ok) throw new Error(`The archive said no (${response.status}). The key may have expired.`);
		return response.json() as Promise<T>;
	};
	console.log(`Reading the catalog from ${origin}`);
	const copy = await readCopy(get, scope);
	const files = planFiles(copy);

	// What an earlier copy in this folder held. A file that has not changed is not fetched again.
	const listed = (name: string) => readFile(join(to, name), 'utf8').catch(() => null);
	const lists = { bag: await listed('manifest-sha256.txt'), visitors: await listed(VISITOR_LIST) };
	const wrong = wrongFolder(scope, { bag: lists.bag !== null, visitorList: lists.visitors !== null });
	if (wrong) throw new Error(wrong);
	const before = readManifest((scope === 'public' ? lists.visitors : lists.bag) ?? '').filter((one) => one.safe);
	// Written first as well, so that a copy that is cut short still knows everything that is in the folder.
	if (scope === 'public') {
		await mkdir(to, { recursive: true });
		await writeFile(join(to, VISITOR_LIST), visitorList([...before, ...files.filter((file) => safePath(file.path)).map((file) => ({ path: file.path, sha256: String(file.sha256) }))]));
	}
	const known = new Map(before.map((one) => [one.path, one.sha256]));
	const have = new Map<string, string>();
	const entries: Sealed[] = [];
	let fetched = 0;
	for (const [index, file] of files.entries()) {
		const sha256 = String(file.sha256);
		// The list comes from a server. It must never choose where files land.
		if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('The archive sent a file name that is not a fingerprint.');
		if (!safePath(file.path)) throw new Error('The archive sent a file name that would leave the folder.');
		const path = join(to, file.path);
		await mkdir(dirname(path), { recursive: true });
		const size = await sizeOf(path);
		if (size === null || size !== Number(file.size) || (await hashFile(path)) !== sha256) {
			// Copies made before files kept their names have them under their fingerprints.
			const old = join(to, 'data', 'files', sha256.slice(0, 2), `${sha256}.${EXTENSIONS[String(file.mime)] ?? /\.([a-z0-9]{1,8})$/i.exec(String(file.name))?.[1].toLowerCase() ?? 'bin'}`);
			const same = have.get(sha256);
			if (same) copyFileSync(same, path);
			else if ((await sizeOf(old)) === Number(file.size) && (await hashFile(old)) === sha256) await rename(old, path);
			else {
				await download(`${origin}/api/export/file/${sha256}`, headers, path, sha256);
				fetched++;
			}
		}
		have.set(sha256, path);
		entries.push({ path: file.path, sha256, size: Number(file.size) });
		process.stdout.write(`\r${index + 1} of ${files.length} files checked`);
	}
	if (files.length) process.stdout.write('\n');

	const texts = planTexts(copy, files, await readFonts(copy, (path) => fetch(new URL(path, from))));
	const gone = [];
	for (const one of scope === 'everything' ? leftOver(before, files) : []) {
		const size = await sizeOf(join(to, one.path));
		if (size !== null) gone.push({ ...one, size });
	}
	if (gone.length) {
		texts.push({ path: 'data/catalog/left-over-files.csv', text: csv(['file', 'sha256'], gone.map((one) => [one.path, one.sha256])) });
		entries.push(...gone);
	}
	for (const one of texts) {
		await mkdir(dirname(join(to, one.path)), { recursive: true });
		await writeFile(join(to, one.path), one.text);
		entries.push({ path: one.path, sha256: hashText(one.text), size: Buffer.byteLength(one.text) });
	}
	if (scope === 'everything') {
		// Spreadsheets of an earlier copy that this one did not write again are out of date.
		for (const [path] of known) if (!path.startsWith('data/files/') && !entries.some((one) => one.path === path)) await rm(join(to, path), { force: true });
		for (const one of await seal(copy, entries, hashText)) await writeFile(join(to, one.path), one.text);
	}
	let removed = 0;
	if (scope === 'public') {
		// What visitors can no longer see comes out, or it would go back on the web with the folder.
		for (const one of before) {
			if (one.path === VISITOR_LIST || entries.some((entry) => entry.path === one.path) || (await sizeOf(join(to, one.path))) === null) continue;
			await rm(join(to, one.path));
			await rmdir(dirname(join(to, one.path))).catch(() => {});
			removed++;
		}
		await writeFile(join(to, VISITOR_LIST), visitorList(entries));
	}
	console.log(`Saved ${(copy.items as unknown[]).length} items and ${files.length} files to ${to}. ${fetched} files were new. Every file matched its fingerprint.`);
	if (gone.length) console.log(`${gone.length} files here are no longer in the archive. They were left alone, and are listed in data/catalog/left-over-files.csv.`);
	if (removed) console.log(`${removed} files were taken out, because visitors can no longer see them or they are no longer needed.`);
	if (scope === 'public') console.log(`Open ${join(to, 'index.html')} to see it, or upload the folder to any web host. If an older one is there, delete that one first.`);
	else console.log(`Open ${join(to, 'START-HERE.html')} to read it. This copy includes restricted material. Keep it somewhere safe.`);
}

async function download(url: string, headers: Record<string, string>, path: string, sha256: string) {
	const result = await fetch(url, { headers });
	if (!result.ok || !result.body) throw new Error(`Could not fetch ${sha256} (${result.status}).`);
	const hash = createHash('sha256');
	const temporary = `${path}.part`;
	await pipeline(
		Readable.fromWeb(result.body as Parameters<typeof Readable.fromWeb>[0]),
		new Transform({
			transform(chunk, _encoding, callback) {
				hash.update(chunk);
				callback(null, chunk);
			}
		}),
		createWriteStream(temporary)
	);
	if (hash.digest('hex') !== sha256) {
		await rm(temporary);
		throw new Error(`File ${sha256} arrived damaged. Run the export again.`);
	}
	await rename(temporary, path);
}

async function verifyArchive(folder: string | undefined) {
	if (!folder) {
		console.error('Usage: node storywell.mjs verify FOLDER');
		process.exit(2);
	}
	let failures = 0;
	let checked = 0;
	for (const name of ['manifest-sha256.txt', 'tagmanifest-sha256.txt']) {
		for (const one of readManifest(await readFile(join(folder, name), 'utf8'))) {
			if (!one.safe) {
				failures++;
				console.error(`REFUSED ${one.path}`);
				continue;
			}
			const actual = await hashFile(join(folder, one.path)).catch(() => null);
			checked++;
			if (actual !== one.sha256) {
				failures++;
				console.error(`${actual ? 'CHANGED' : 'MISSING'} ${one.path}`);
			}
		}
	}
	if (failures) {
		console.error(`${failures} of ${checked} files failed.`);
		process.exit(1);
	}
	console.log(`All ${checked} files are intact.`);
}

const [command, ...rest] = process.argv.slice(2);
const actions: Record<string, () => Promise<void>> = {
	export: () => exportArchive(args(rest)),
	verify: () => verifyArchive(rest[0])
};

if (!Object.hasOwn(actions, command ?? '')) {
	console.log(USAGE);
	process.exit(command ? 2 : 0);
}
actions[command]().catch((error: Error) => {
	console.error(error.message);
	process.exit(1);
});
