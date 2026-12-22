#!/usr/bin/env node
// Copies a Storywell archive to your computer, and checks a copy. It has no
// dependencies, so it keeps working long after the app around it has changed.
// Every archive hands out this file, at /storywell.mjs.
//
//   node storywell.mjs export --from https://archive.example --key KEY --to my-archive
//   node storywell.mjs verify my-archive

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
	'text/plain': 'txt'
};

/** What the file is, or what it was called, so that a double click opens it. */
function extensionOf(file) {
	return EXTENSIONS[file.mime] ?? /\.([a-z0-9]{1,8})$/i.exec(file.name ?? '')?.[1].toLowerCase() ?? 'bin';
}

const ROLES = { original: 'original', thumb: 'small picture', access_copy: 'public copy', web_copy: 'web copy', consent: 'consent form' };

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
		console.error('Usage: node storywell.mjs export --from URL --key KEY --to FOLDER');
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
		const path = join(data, 'files', sha256.slice(0, 2), `${sha256}.${extensionOf(file)}`);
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
	// Files are named by their fingerprints, so this says which item each one belongs to and what it was called.
	const titles = new Map(manifest.items.map((item) => [item.id, item.title]));
	const listed = manifest.files.map((file) => ({
		item: numbers.get(file.item_id),
		title: titles.get(file.item_id),
		name: file.name,
		what: ROLES[file.role] ?? file.role,
		saved_as: `files/${file.sha256.slice(0, 2)}/${file.sha256}.${extensionOf(unique.get(file.sha256))}`,
		type: file.mime,
		bytes: file.size
	}));
	await writeFile(join(catalog, 'files.csv'), toCsv(listed));
	const own = (manifest.item_fields ?? []).map((row) => ({
		item: numbers.get(row.item_id),
		field: fields.get(row.field_id)?.label,
		visitors_can_see: fields.get(row.field_id)?.shown ? 'yes' : 'no',
		value: row.value
	}));
	await writeFile(join(catalog, 'own-fields.csv'), toCsv(own));
	await writeFile(join(catalog, 'history.jsonl'), manifest.events.map((event) => JSON.stringify(event)).join('\n') + '\n');

	await saveExhibits(manifest, data);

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

const html = (value) =>
	String(value ?? '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');

/**
 * Each exhibit twice: as JSON with everything it names spelled out, and as one
 * plain page that opens in any browser and uses the files saved beside it.
 */
async function saveExhibits(manifest, data) {
	if (!manifest.exhibits?.length) return;
	const folder = join(data, 'exhibits');
	await mkdir(folder, { recursive: true });
	const items = new Map(manifest.items.map((item) => [item.id, item]));
	const places = new Map((manifest.places ?? []).map((place) => [place.id, place]));
	const files = Map.groupBy(manifest.files, (file) => file.item_id);
	const used = new Set();
	const fileOf = (item) => {
		const own = files.get(item.id) ?? [];
		const file = own.find((one) => one.role === 'original' && /^(image|audio|video)\//.test(one.mime)) ?? own.find((one) => one.role === 'thumb') ?? own[0];
		return file && { path: `../files/${file.sha256.slice(0, 2)}/${file.sha256}.${EXTENSIONS[file.mime] ?? 'bin'}`, mime: file.mime };
	};

	for (const exhibit of manifest.exhibits) {
		const blocks = manifest.exhibit_blocks
			.filter((block) => block.exhibit_id === exhibit.id)
			.sort((a, b) => a.sort - b.sort)
			.map(({ id, exhibit_id: _exhibit, sort: _sort, ...block }) => ({
				...block,
				entries: manifest.exhibit_entries
					.filter((entry) => entry.block_id === id)
					.sort((a, b) => a.sort - b.sort)
					.map((entry) => {
						const item = items.get(entry.item_id);
						const place = places.get(entry.place_id);
						if (item) return { item: item.accession, title: item.title, caption: entry.caption, file: fileOf(item) ?? null };
						return { place: place?.name ?? null, lat: place?.lat ?? null, lng: place?.lng ?? null, caption: entry.caption };
					})
			}));
		// The address comes from a server, so it is made safe before it names a file.
		const base = String(exhibit.slug).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 80) || 'exhibit';
		let name = base;
		for (let n = 2; used.has(name); n++) name = `${base}-${n}`;
		used.add(name);
		const { title, subtitle, summary, credits, look, access, status, published_at } = exhibit;
		const cover = items.get(exhibit.cover_item_id)?.accession ?? null;
		await writeFile(join(folder, `${name}.json`), JSON.stringify({ title, subtitle, summary, credits, look, access, status, published_at, cover, blocks }, null, '\t'));

		const time = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
		const words = (text) => (text ? `<p>${html(text)}</p>` : '');
		const entry = (one) => {
			if (!('item' in one)) return `<li>${html(one.place)}${one.lat === null ? '' : ` (${html(one.lat)}, ${html(one.lng)})`}${one.caption ? `. ${html(one.caption)}` : ''}</li>`;
			const { file } = one;
			const shown = !file
				? ''
				: file.mime.startsWith('image/')
					? `<img src="${html(file.path)}" alt="${html(one.title)}">`
					: /^(audio|video)\//.test(file.mime)
						? `<${file.mime.slice(0, 5)} controls src="${html(file.path)}"></${file.mime.slice(0, 5)}>`
						: `<a href="${html(file.path)}">Open the file</a>`;
			return `<figure>${shown}<figcaption>${html(one.item)}. ${html(one.title)}${one.caption ? `. ${html(one.caption)}` : ''}</figcaption></figure>`;
		};
		const body = blocks.map((block) => {
			const heading = block.kind === 'section' ? `<h2>${html(block.title)}</h2>` : block.title ? `<h3>${html(block.title)}</h3>` : '';
			const text = block.kind === 'quote' ? `<blockquote>${words(block.body)}<p>${html(block.attribution)}</p></blockquote>` : words(block.body);
			const from = block.start_s === null && block.end_s === null ? '' : `<p>From ${time(block.start_s ?? 0)}${block.end_s === null ? '' : ` to ${time(block.end_s)}`}</p>`;
			const list = block.entries.map(entry).join('\n');
			return [heading, text, from, block.kind === 'map' ? `<ul>${list}</ul>` : list].filter(Boolean).join('\n');
		});
		await writeFile(
			join(folder, `${name}.html`),
			`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${html(title)}</title>
<style>body{max-width:44rem;margin:2rem auto;padding:0 1rem;font:1.1rem/1.6 Georgia,serif}p{white-space:pre-line}img,video{max-width:100%}audio{width:100%}figure{margin:2rem 0}figcaption{font-size:.9rem}</style>
<h1>${html(title)}</h1>
${subtitle ? `<p>${html(subtitle)}</p>` : ''}
${words(summary)}
${status === 'published' && access === 'public' ? '' : '<p><strong>This exhibit was not open to everyone when this copy was made.</strong></p>'}
${body.join('\n')}
${credits ? `<h2>Credits</h2>${words(credits)}` : ''}
</html>
`
		);
	}
}

async function verifyArchive(folder) {
	if (!folder) {
		console.error('Usage: node storywell.mjs verify FOLDER');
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
	console.log('node storywell.mjs export --from URL --key KEY --to FOLDER\nnode storywell.mjs verify FOLDER');
	process.exit(command ? 2 : 0);
}
actions[command]().catch((error) => {
	console.error(error.message);
	process.exit(1);
});
