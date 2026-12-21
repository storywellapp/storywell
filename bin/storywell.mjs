#!/usr/bin/env node
// Storywell's command line. It has no dependencies, so it keeps working long
// after the app around it has changed.
//
//   storywell export --from https://archive.example --key KEY --to ./my-archive
//   storywell verify ./my-archive

import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';

function args(list) {
	const options = {};
	for (let i = 0; i < list.length; i++) {
		if (list[i].startsWith('--')) options[list[i].slice(2)] = list[++i];
	}
	return options;
}

async function hashFile(path) {
	const hash = createHash('sha256');
	await pipeline(createReadStream(path), hash);
	return hash.digest('hex');
}

async function* walk(directory) {
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) yield* walk(path);
		else yield path;
	}
}

const EXTENSIONS = {
	'application/pdf': 'pdf',
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/tiff': 'tif',
	'audio/mpeg': 'mp3',
	'audio/wav': 'wav',
	'video/mp4': 'mp4',
	'text/plain': 'txt'
};

function csvCell(value) {
	const text = value === null || value === undefined ? '' : String(value);
	const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
	return `"${safe.replaceAll('"', '""')}"`;
}

function toCsv(rows) {
	if (rows.length === 0) return '';
	const columns = Object.keys(rows[0]);
	return [columns.join(','), ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(','))].join('\n') + '\n';
}

async function exportArchive({ from, key, to }) {
	if (!from || !key || !to) {
		console.error('Usage: storywell export --from URL --key KEY --to FOLDER');
		process.exit(2);
	}
	const origin = from.replace(/\/$/, '');
	const headers = { Authorization: `Bearer ${key}` };
	console.log(`Reading the catalog from ${origin}`);
	const response = await fetch(`${origin}/api/export/manifest`, { headers });
	if (!response.ok) throw new Error(`The archive said no (${response.status}). The key may have expired.`);
	const manifest = await response.json();

	const data = join(to, 'data');
	await mkdir(join(data, 'files'), { recursive: true });
	await mkdir(join(data, 'catalog'), { recursive: true });

	const unique = new Map(manifest.files.map((file) => [file.sha256, file]));
	let done = 0;
	let verified = 0;
	for (const [sha256, file] of unique) {
		// The manifest comes from a server. Never let it choose a path.
		if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error('The archive sent a file name that is not a fingerprint.');
		const extension = EXTENSIONS[file.mime] ?? 'bin';
		const path = join(data, 'files', sha256.slice(0, 2), `${sha256}.${extension}`);
		await mkdir(dirname(path), { recursive: true });
		const existing = await stat(path).catch(() => null);
		if (!existing || (await hashFile(path)) !== sha256) {
			const result = await fetch(`${origin}/api/export/file/${sha256}`, { headers });
			if (!result.ok) throw new Error(`Could not fetch ${sha256} (${result.status}).`);
			const hash = createHash('sha256');
			const temporary = `${path}.part`;
			await pipeline(
				Readable.fromWeb(result.body),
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
		verified++;
		done++;
		process.stdout.write(`\r${done} of ${unique.size} files checked`);
	}
	if (unique.size) process.stdout.write('\n');

	const catalog = join(data, 'catalog');
	await writeFile(join(catalog, 'storywell-export.json'), JSON.stringify(manifest, null, '\t'));
	await writeFile(join(catalog, 'items.csv'), toCsv(manifest.items));
	await writeFile(join(catalog, 'findings.csv'), toCsv(manifest.findings));
	await writeFile(join(catalog, 'people.csv'), toCsv(manifest.people));
	// The organization's own fields, one line for each thing written on each item.
	const fields = new Map((manifest.fields ?? []).map((field) => [field.id, field]));
	const numbers = new Map(manifest.items.map((item) => [item.id, item.accession]));
	const own = (manifest.item_fields ?? []).map((row) => ({
		item: numbers.get(row.item_id),
		field: fields.get(row.field_id)?.label,
		visitors_can_see: fields.get(row.field_id)?.shown ? 'yes' : 'no',
		value: row.value
	}));
	await writeFile(join(catalog, 'own-fields.csv'), toCsv(own));
	await writeFile(join(catalog, 'history.jsonl'), manifest.events.map((event) => JSON.stringify(event)).join('\n') + '\n');

	const entries = [];
	let bytes = 0;
	for await (const path of walk(data)) {
		entries.push(`${await hashFile(path)}  ${relative(to, path).replaceAll('\\', '/')}`);
		bytes += (await stat(path)).size;
	}
	await writeFile(join(to, 'manifest-sha256.txt'), entries.sort().join('\n') + '\n');
	await writeFile(join(to, 'bagit.txt'), 'BagIt-Version: 1.0\nTag-File-Character-Encoding: UTF-8\n');
	await writeFile(
		join(to, 'bag-info.txt'),
		[
			`Source-Organization: ${String(manifest.collection?.title ?? 'Storywell archive').replace(/[\r\n]+/g, ' ')}`,
			`External-Identifier: ${origin}`,
			`Bagging-Date: ${new Date().toISOString().slice(0, 10)}`,
			`Payload-Oxum: ${bytes}.${entries.length}`,
			'Bag-Software-Agent: storywell export',
			`Internal-Sender-Description: Full export. ${manifest.items.length} items. Includes restricted material.`
		].join('\n') + '\n'
	);
	const tags = [];
	for (const name of ['bagit.txt', 'bag-info.txt', 'manifest-sha256.txt']) {
		tags.push(`${await hashFile(join(to, name))}  ${name}`);
	}
	await writeFile(join(to, 'tagmanifest-sha256.txt'), tags.join('\n') + '\n');
	console.log(`Saved ${manifest.items.length} items and ${verified} files to ${to}. Every file matched its fingerprint.`);
	console.log('This copy includes restricted material. Keep it somewhere safe.');
}

async function verifyArchive(folder) {
	if (!folder) {
		console.error('Usage: storywell verify FOLDER');
		process.exit(2);
	}
	let failures = 0;
	let checked = 0;
	for (const name of ['manifest-sha256.txt', 'tagmanifest-sha256.txt']) {
		const lines = (await readFile(join(folder, name), 'utf8')).trim().split('\n');
		for (const line of lines) {
			const [expected, ...rest] = line.split('  ');
			const path = rest.join('  ');
			if (path.split('/').includes('..')) {
				failures++;
				console.error(`REFUSED ${path}`);
				continue;
			}
			const actual = await hashFile(join(folder, path)).catch(() => null);
			checked++;
			if (actual !== expected) {
				failures++;
				console.error(`${actual ? 'CHANGED' : 'MISSING'} ${path}`);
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
const actions = {
	export: () => exportArchive(args(rest)),
	verify: () => verifyArchive(rest[0])
};

if (!actions[command]) {
	console.log('storywell export --from URL --key KEY --to FOLDER\nstorywell verify FOLDER');
	process.exit(command ? 2 : 0);
}
actions[command]().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
