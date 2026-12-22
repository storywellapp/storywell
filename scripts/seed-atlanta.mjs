#!/usr/bin/env node
// Adds a second sample collection made of real records: charts and photographs
// that W. E. B. Du Bois, Atlanta University students and the Atlanta
// photographer Thomas E. Askew sent to the 1900 Paris Exposition. The Library of
// Congress holds them. records.json gives the rights of each one.
//
//   node scripts/seed-atlanta.mjs            into your local archive
//   node scripts/seed-atlanta.mjs --remote   into a published one (set R2_BUCKET and WRANGLER_ARGS)
//   node scripts/seed-atlanta.mjs --remove   takes the collection out again
//
// Descriptions say only what the catalogue record or the picture supports.
// Change samples/atlanta-1900/records.json, not this file, to correct one.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';
import { splitStatements } from '../src/lib/shared/sql.ts';

const REMOTE = process.argv.includes('--remote');
const REMOVE = process.argv.includes('--remove');
const options = process.env.WRANGLER_ARGS?.split(' ').filter(Boolean) ?? [];
const option = (name) => options[options.indexOf(name) + 1];
const FOLDER = fileURLToPath(new URL('../samples/atlanta-1900/', import.meta.url));
const read = (name) => JSON.parse(readFileSync(join(FOLDER, name), 'utf8'));
const records = read('records.json');
const places = read('places.json');
const exhibit = read('exhibit.json');

const COLLECTION = 'atlantacollection001';
const now = Date.now();
const dir = mkdtempSync(join(tmpdir(), 'storywell-atlanta-'));
const sha = (data) => createHash('sha256').update(data).digest('hex');
const q = (value) => (value === null || value === undefined ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`);
const key = (kind, name) => `${kind}${sha(name).slice(0, 14)}`;
const insert = (table, row) => `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(q).join(', ')});`;

const sql = [];
const blobs = [];

function storeBlob(path, mime) {
	const data = readFileSync(path);
	const hash = sha(data);
	if (!blobs.some((blob) => blob.hash === hash)) {
		blobs.push({ hash, path, mime });
		sql.push(`INSERT OR IGNORE INTO blob (sha256, size, mime, created_at) VALUES (${q(hash)}, ${data.length}, ${q(mime)}, ${now});`);
	}
	return hash;
}

// Running this twice replaces the collection. The history of the archive is untouched.
const itemIds = `(SELECT id FROM item WHERE collection_id = ${q(COLLECTION)})`;
sql.push(`DELETE FROM search WHERE item_id IN ${itemIds};`, `DELETE FROM collection WHERE id = ${q(COLLECTION)};`);

if (!REMOVE) {
	sql.push(
		insert('collection', {
			id: COLLECTION,
			slug: 'atlanta-at-paris-1900',
			prefix: 'AP',
			title: 'Atlanta at the Paris Exposition, 1900',
			summary: 'Hand-drawn charts and photographs that Atlanta University sent to Paris in 1900. The records are real and are held by the Library of Congress.',
			statement: `This sample collection is made of real, public-domain records. The originals are in the Prints and Photographs Division of the Library of Congress, and every record here links to the one there.\n\nIn 1900 W. E. B. Du Bois, who taught at Atlanta University, worked with students to draw a series of charts about Black life in Georgia and the United States. They were shown at the Paris Exposition with albums of photographs.\n\nThe collection shows what Storywell can do. The Library of Congress has no part in Storywell.`,
			language_note: 'These records use the word “Negro”, as their makers did in 1900. The original titles are kept exactly in the “title as found” line.',
			answers_to: 'Nobody yet. This is a sample. A real collection names the people its stewards answer to here.',
			collects: 'Records from the exhibit as published by the Library of Congress.',
			kind: 'museum',
			embed_sites: JSON.stringify(['storywell.app', 'www.storywell.app']),
			created_at: now,
			next_number: records.length + 1
		})
	);
	sql.push(`INSERT OR IGNORE INTO collection_role (collection_id, member_id, role, added_at) SELECT ${q(COLLECTION)}, id, 'steward', ${now} FROM member ORDER BY created_at LIMIT 1;`);
	const fields = { held: ['Held by', 1], number: ['Reproduction number', 1] };
	Object.entries(fields).forEach(([name, [label, shown]], sort) => sql.push(insert('field', { id: key('fild', name), collection_id: COLLECTION, key: name, label, shown, sort })));

	const accession = new Map();
	records.forEach((record, index) => {
		const itemId = key('item', record.slug);
		const number = `AP-${String(index + 1).padStart(4, '0')}`;
		accession.set(record.slug, number);
		const thumb = join(FOLDER, 'thumb', `${record.slug}.webp`);
		const thumbId = existsSync(thumb) ? key('thum', record.slug) : null;
		sql.push(
			insert('item', {
				id: itemId,
				collection_id: COLLECTION,
				accession: number,
				title: record.title,
				title_as_found: record.title_as_found,
				kind: record.kind,
				summary: record.description,
				creator: record.creator,
				date_text: record.date_text,
				date_sort: record.date_sort,
				source: record.source,
				source_url: record.source_url,
				rights: record.rights_code,
				rights_note: record.rights,
				local_id: record.call_number,
				series: record.series,
				alt_text: record.alt,
				status: 'published',
				record_access: 'public',
				file_access: 'public',
				created_at: now,
				updated_at: now,
				published_at: now - index * 60000
			})
		);
		record.files.forEach((file, sort) => {
			const audio = file.name.endsWith('.mp3');
			const fileId = key('file', file.name);
			const hash = storeBlob(join(FOLDER, audio ? 'audio' : 'web', file.name), audio ? 'audio/mpeg' : 'image/jpeg');
			sql.push(insert('file', { id: fileId, item_id: itemId, sha256: hash, name: file.name, width: file.width ?? null, height: file.height ?? null, sort, text_state: file.text ? 'transcribed' : 'none', text_source: file.text ? 'typed' : '', created_at: now }));
			if (file.text) {
				sql.push(insert('passage', { id: key('pass', file.name), item_id: itemId, file_id: fileId, page: 1, body: file.text }));
				sql.push(insert('search', { item_id: itemId, page: 1, scope: 'file', title: record.title, body: file.text }));
			}
		});
		if (thumbId) {
			sql.push(insert('file', { id: thumbId, item_id: itemId, sha256: storeBlob(thumb, 'image/webp'), name: `${record.slug}.webp`, role: 'thumb', sort: 999, created_at: now }));
			sql.push(`UPDATE item SET thumb_file_id = ${q(thumbId)} WHERE id = ${q(itemId)};`);
		}
		const values = { held: record.held_by, number: record.reproduction_number };
		for (const [name, value] of Object.entries(values)) if (value) sql.push(insert('item_field', { item_id: itemId, field_id: key('fild', name), value }));
		for (const subject of record.subjects) sql.push(insert('item_subject', { item_id: itemId, subject }));
		const words = [record.title_as_found, record.description, record.creator, record.date_text, number, record.call_number, record.series, ...record.subjects].filter(Boolean).join('\n');
		sql.push(insert('search', { item_id: itemId, page: null, scope: 'record', title: record.title, body: words }));
	});

	for (const place of places) {
		sql.push(insert('place', { id: key('plac', place.name), collection_id: COLLECTION, name: place.name, summary: place.description, lat: place.lat, lng: place.lng, precision: place.precision, access: 'public', status: 'published', created_at: now, updated_at: now }));
		for (const slug of place.records ?? []) sql.push(insert('item_place', { item_id: key('item', slug), place_id: key('plac', place.name) }));
	}

	const exhibitId = key('exhi', exhibit.slug);
	sql.push(
		insert('exhibit', {
			id: exhibitId,
			collection_id: COLLECTION,
			slug: exhibit.slug,
			title: exhibit.title,
			subtitle: exhibit.subtitle,
			summary: exhibit.summary,
			credits: exhibit.credits,
			look: exhibit.look,
			cover_item_id: key('item', exhibit.cover),
			access: 'public',
			status: 'published',
			created_at: now,
			updated_at: now,
			published_at: now
		})
	);
	exhibit.blocks.forEach((block, sort) => {
		const blockId = key('blok', `${exhibit.slug}-${sort}`);
		sql.push(insert('exhibit_block', { id: blockId, exhibit_id: exhibitId, sort, kind: block.kind, layout: block.layout ?? '', title: block.title ?? '', body: block.body ?? '', attribution: block.attribution ?? '', start_s: block.start ?? null, end_s: block.end ?? null }));
		(block.entries ?? []).forEach((entry, at) => {
			if (entry.record && !accession.has(entry.record)) throw new Error(`No record called ${entry.record}`);
			if (entry.place && !places.some((place) => place.name === entry.place)) throw new Error(`No place called ${entry.place}`);
			sql.push(insert('exhibit_entry', { block_id: blockId, sort: at, item_id: entry.record ? key('item', entry.record) : null, place_id: entry.place ? key('plac', entry.place) : null, caption: entry.caption ?? '' }));
		});
	});
}

console.log(`Writing ${sql.length} statements and ${REMOVE ? 0 : blobs.length} files`);
if (REMOTE) {
	const file = join(dir, 'atlanta.sql');
	writeFileSync(file, sql.join('\n') + '\n');
	const bucket = process.env.R2_BUCKET;
	if (!bucket) throw new Error('Set R2_BUCKET to your bucket name to add this to a published archive.');
	// Files first, so no record ever points at a picture that is not there yet.
	for (const blob of REMOVE ? [] : blobs) {
		execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${bucket}/blobs/${blob.hash.slice(0, 2)}/${blob.hash}`, '--file', blob.path, '--content-type', blob.mime, '--remote', ...options], { stdio: ['ignore', 'ignore', 'inherit'] });
	}
	execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--file', file, ...options], { stdio: ['ignore', 'ignore', 'inherit'] });
} else {
	const proxy = await getPlatformProxy({
		configPath: options.includes('--config') ? option('--config') : 'wrangler.jsonc',
		persist: { path: options.includes('--persist-to') ? `${option('--persist-to')}/v3` : '.wrangler/state/v3' },
		// The speech service has no local copy, and loading a sample does not need it.
		remoteBindings: false
	});
	const db = proxy.env.DB;
	await db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)');
	const version = (await db.prepare('SELECT MAX(version) AS version FROM schema_version').first())?.version ?? 0;
	const migrations = new URL('../migrations/', import.meta.url);
	for (const [index, name] of readdirSync(migrations).sort().entries()) {
		if (index + 1 <= version) continue;
		const statements = splitStatements(readFileSync(new URL(name, migrations), 'utf8')).map((text) => db.prepare(text));
		statements.push(db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').bind(index + 1, Date.now()));
		await db.batch(statements);
	}
	for (const statement of sql) await db.prepare(statement).run();
	for (const blob of REMOVE ? [] : blobs) {
		await proxy.env.FILES.put(`blobs/${blob.hash.slice(0, 2)}/${blob.hash}`, readFileSync(blob.path), { httpMetadata: { contentType: blob.mime } });
	}
	await proxy.dispose();
}
rmSync(dir, { recursive: true, force: true });
console.log(REMOVE ? 'The Atlanta sample is gone.' : 'The Atlanta sample is ready at /c/atlanta-at-paris-1900');
