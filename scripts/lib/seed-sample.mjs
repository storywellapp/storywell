// Loads one sample collection from a folder of JSON files and pictures. Used by
// seed-chicago.mjs and seed-auburn.mjs. The folder holds collection.json,
// records.json, places.json, exhibit.json, web/ and thumb/, and may hold tour.json
// and the lines of a recording.
//
//   (nothing)   into your local archive
//   --remote    into a published one (set R2_BUCKET and WRANGLER_ARGS)
//   --remove    takes the collection out again

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openArchive } from './open-archive.mjs';

const MIME = { jpg: 'image/jpeg', webp: 'image/webp', m4a: 'audio/mp4' };

export async function seedSample(FOLDER) {
	const REMOTE = process.argv.includes('--remote');
	const REMOVE = process.argv.includes('--remove');
	const options = process.env.WRANGLER_ARGS?.split(' ').filter(Boolean) ?? [];
	const read = (name) => JSON.parse(readFileSync(join(FOLDER, name), 'utf8'));
	const records = read('records.json');
	const places = read('places.json');
	const exhibit = read('exhibit.json');
	const about = read('collection.json');
	const tour = existsSync(join(FOLDER, 'tour.json')) ? read('tour.json') : null;

	const COLLECTION = about.id;
	const now = Date.now();
	const dir = mkdtempSync(join(tmpdir(), 'storywell-sample-'));
	const sha = (data) => createHash('sha256').update(data).digest('hex');
	const q = (value) => (value === null || value === undefined ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`);
	const key = (kind, name) => `${kind}${sha(`${COLLECTION} ${name}`).slice(0, 14)}`;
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
				slug: about.slug,
				prefix: about.prefix,
				title: about.title,
				summary: about.summary,
				statement: about.statement,
				language_note: about.language_note,
				answers_to: 'Nobody yet. This is a sample. A real collection names the people its stewards answer to here.',
				collects: about.collects,
				kind: 'museum',
				embed_sites: JSON.stringify(['storywell.app', 'www.storywell.app']),
				created_at: now,
				next_number: records.length + 1
			})
		);
		sql.push(`INSERT OR IGNORE INTO collection_role (collection_id, member_id, role, added_at) SELECT ${q(COLLECTION)}, id, 'steward', ${now} FROM member ORDER BY created_at LIMIT 1;`);
		const fields = { held: ['Held by', 1], ...(about.number_label ? { number: [about.number_label, 1] } : {}) };
		Object.entries(fields).forEach(([name, [label, shown]], sort) => sql.push(insert('field', { id: key('fild', name), collection_id: COLLECTION, key: name, label, shown, sort })));

		const accession = new Map();
		records.forEach((record, index) => {
			const itemId = key('item', record.slug);
			const number = `${about.prefix}-${String(index + 1).padStart(4, '0')}`;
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
					place: record.place,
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
				const fileId = key('file', file.name);
				const hash = storeBlob(join(FOLDER, 'web', file.name), MIME[file.name.split('.').pop()]);
				sql.push(insert('file', { id: fileId, item_id: itemId, sha256: hash, name: file.name, width: file.width ?? null, height: file.height ?? null, sort, text_state: file.text || record.cues ? 'transcribed' : 'none', text_source: file.text ? 'typed' : '', created_at: now }));
				if (file.text) {
					sql.push(insert('passage', { id: key('pass', file.name), item_id: itemId, file_id: fileId, page: 1, body: file.text }));
					sql.push(insert('search', { item_id: itemId, page: 1, scope: 'file', title: record.title, body: file.text }));
				}
			});
			if (record.cues) {
				const fileId = key('file', record.files[0].name);
				read(record.cues).forEach((cue, at) => {
					sql.push(insert('cue', { id: key('cue_', `${record.slug}-${at}`), item_id: itemId, file_id: fileId, start_ms: cue.start_ms, end_ms: cue.end_ms, speaker: record.speaker ?? '', body: cue.body }));
					sql.push(insert('search', { item_id: itemId, page: Math.floor(cue.start_ms / 1000), scope: 'cue', title: record.title, body: cue.body }));
				});
			}
			if (thumbId) {
				sql.push(insert('file', { id: thumbId, item_id: itemId, sha256: storeBlob(thumb, 'image/webp'), name: `${record.slug}.webp`, role: 'thumb', sort: 999, created_at: now }));
				sql.push(`UPDATE item SET thumb_file_id = ${q(thumbId)} WHERE id = ${q(itemId)};`);
			}
			const values = { held: record.held_by, number: record.number };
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
				room: 1,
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

		if (tour) {
			const tourId = key('tour', tour.slug);
			sql.push(insert('tour', { id: tourId, collection_id: COLLECTION, slug: tour.slug, title: tour.title, summary: tour.summary, length_note: tour.length_note, care_note: tour.care_note, credits: tour.credits, access: 'public', status: 'published', created_at: now, updated_at: now }));
			if (tour.old_map) sql.push(insert('old_map', { id: key('omap', tour.slug), collection_id: COLLECTION, tour_id: tourId, item_id: key('item', tour.old_map.record), corners: JSON.stringify(tour.old_map.corners), opacity: tour.old_map.opacity, created_at: now, updated_at: now }));
			tour.stops.forEach((stop, sort) => {
				const stopId = key('stop', `${tour.slug}-${sort}`);
				if (!places.some((place) => place.name === stop.place)) throw new Error(`No place called ${stop.place}`);
				sql.push(insert('tour_stop', { id: stopId, tour_id: tourId, sort, place_id: key('plac', stop.place), title: stop.title, body: stop.body, landmark: stop.landmark, onward: stop.onward, sources: stop.sources.join('\n'), voice_item_id: stop.voice ? key('item', stop.voice.record) : null, voice_start_s: stop.voice?.start ?? null, voice_end_s: stop.voice?.end ?? null }));
				stop.pictures.forEach((picture, at) => {
					if (!accession.has(picture.record)) throw new Error(`No record called ${picture.record}`);
					sql.push(insert('tour_picture', { stop_id: stopId, sort: at, role: picture.role, item_id: key('item', picture.record), caption: picture.caption, zoom: picture.zoom ?? 1, shift_x: picture.shift_x ?? 0, shift_y: picture.shift_y ?? 0 }));
				});
			});
		}
	}

	console.log(`Writing ${sql.length} statements and ${REMOVE ? 0 : blobs.length} files`);
	if (REMOTE) {
		const file = join(dir, 'sample.sql');
		writeFileSync(file, sql.join('\n') + '\n');
		const bucket = process.env.R2_BUCKET;
		if (!bucket) throw new Error('Set R2_BUCKET to your bucket name to add this to a published archive.');
		// Files first, so no record ever points at a picture that is not there yet.
		for (const blob of REMOVE ? [] : blobs) {
			execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${bucket}/blobs/${blob.hash.slice(0, 2)}/${blob.hash}`, '--file', blob.path, '--content-type', blob.mime, '--remote', ...options], { stdio: ['ignore', 'ignore', 'inherit'] });
		}
		execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--remote', '--file', file, ...options], { stdio: ['ignore', 'ignore', 'inherit'] });
	} else {
		const archive = await openArchive(options);
		for (const statement of sql) await archive.DB.prepare(statement).run();
		for (const blob of REMOVE ? [] : blobs) {
			await archive.FILES.put(`blobs/${blob.hash.slice(0, 2)}/${blob.hash}`, readFileSync(blob.path), { httpMetadata: { contentType: blob.mime } });
		}
		await archive.dispose();
	}
	rmSync(dir, { recursive: true, force: true });
	console.log(REMOVE ? `${about.title} is gone.` : `${about.title} is ready at /c/${about.slug}`);
}
