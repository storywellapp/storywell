import type { Viewer } from './access.ts';
import { all, stmt } from './db.ts';
import type { ExhibitRow } from './exhibits.ts';
import { blobKey } from './files.ts';
import { reopenFor } from './review.ts';
import { checkLocations } from './scans.ts';
import { GLB_MIME, isGlb, isGlbName } from '../room/glb.ts';
import { isSize, type Size } from '../room/size.ts';
import type { Location } from '../shared/photo.ts';

/**
 * What an exhibit needs before it can be walked through: how large its things
 * really are, and which files are scanned objects.
 */

type ModelFile = { id: string; sha256: string; name: string; mime: string; size: number; location: Location | null };

/** A scan is known by its ending and its first four bytes, since browsers rarely know what a GLB is. Gives back the ids of those that are. */
export async function noteModels(env: Env, files: ModelFile[]): Promise<Map<string, { facing: number }>> {
	const db = env.DB;
	const likely = files.filter((file) => isGlbName(file.name) || file.mime === GLB_MIME);
	if (!likely.length) return new Map();
	const known = new Map(
		(await all<{ file_id: string; facing: number }>(db, "SELECT file_id, facing FROM file_view WHERE kind = 'model' AND file_id IN (SELECT value FROM json_each(?))", [JSON.stringify(likely.map((file) => file.id))])).map(
			(row) => [row.file_id, { facing: row.facing }]
		)
	);
	const found: ModelFile[] = [];
	for (const file of likely.filter((one) => !known.has(one.id))) {
		const head = await env.FILES.get(blobKey(file.sha256), { range: { offset: 0, length: 4 } });
		if (head && isGlb(new Uint8Array(await head.arrayBuffer()))) found.push(file);
	}
	if (found.length) {
		await db.batch(found.map((file) => stmt(db, "INSERT OR IGNORE INTO file_view (file_id, kind) VALUES (?, 'model')", [file.id])));
		for (const file of found) known.set(file.id, { facing: 0 });
	}
	await checkLocations(env, likely.filter((file) => known.has(file.id)));
	return known;
}

const MODEL_FILES = `SELECT file.id, file.sha256, file.name, blob.mime, blob.size, file.location FROM file JOIN blob ON blob.sha256 = file.sha256`;

export const noteModelsOf = async (env: Env, itemIds: string[]) =>
	noteModels(env, await all<ModelFile>(env.DB, `${MODEL_FILES} WHERE file.role = 'original' AND file.item_id IN (SELECT value FROM json_each(?))`, [JSON.stringify(itemIds)]));

const IN_EXHIBIT = `(item.id = ?1 OR item.id IN (SELECT exhibit_entry.item_id FROM exhibit_entry JOIN exhibit_block ON exhibit_block.id = exhibit_entry.block_id WHERE exhibit_block.exhibit_id = ?2))`;

export interface SizeRow {
	id: string;
	accession: string;
	title: string;
	thumb: string | null;
	height: number | null;
	width: number | null;
	/** What the Size field says, word for word. */
	says: string;
	/** The scan's own shape, in pixels. */
	scan: { width: number; height: number } | null;
}

/** Everything in an exhibit that hangs or stands somewhere, with the size on record and the words it may be read from. */
export async function sizesIn(db: D1Database, exhibit: Pick<ExhibitRow, 'id' | 'cover_item_id' | 'collection_id'>): Promise<SizeRow[]> {
	const rows = await all<Omit<SizeRow, 'scan'> & { sw: number | null; sh: number | null }>(
		db,
		`SELECT item.id, item.accession, item.title, item.thumb_file_id AS thumb, item.height_mm AS height, item.width_mm AS width,
			COALESCE((SELECT item_field.value FROM item_field JOIN field ON field.id = item_field.field_id WHERE item_field.item_id = item.id AND field.standard = 'dimensions' LIMIT 1), '') AS says,
			scan.width AS sw, scan.height AS sh
		 FROM item LEFT JOIN file scan ON scan.id = (SELECT file.id FROM file JOIN blob ON blob.sha256 = file.sha256
			WHERE file.item_id = item.id AND file.role = 'original' AND blob.mime LIKE 'image/%' AND file.width IS NOT NULL ORDER BY file.sort, file.created_at LIMIT 1)
		 WHERE item.collection_id = ?3 AND ${IN_EXHIBIT} AND EXISTS (SELECT 1 FROM file JOIN blob ON blob.sha256 = file.sha256
			WHERE file.item_id = item.id AND file.role = 'original' AND blob.mime NOT LIKE 'audio/%' AND blob.mime NOT LIKE 'video/%')
		 ORDER BY item.accession`,
		[exhibit.cover_item_id, exhibit.id, exhibit.collection_id]
	);
	return rows.map(({ sw, sh, ...row }) => ({ ...row, scan: sw && sh ? { width: sw, height: sh } : null }));
}

/** Reads what the editor sent. A size is both numbers or neither, in whole millimeters. */
export function readSizes(sent: FormDataEntryValue | null): Map<string, Size | null> | null {
	if (typeof sent !== 'string' || !sent) return new Map();
	try {
		const list = JSON.parse(sent) as { accession?: unknown; height?: unknown; width?: unknown }[];
		if (!Array.isArray(list) || list.length > 2000) return null;
		const out = new Map<string, Size | null>();
		for (const { accession, height, width } of list) {
			if (typeof accession !== 'string') return null;
			const size = { height, width };
			if (height === null && width === null) out.set(accession, null);
			else if (isSize(size)) out.set(accession, size);
			else return null;
		}
		return out;
	} catch {
		return null;
	}
}

/**
 * Only the sizes that changed, and only for things in this collection. Another
 * published room that holds one of them goes back for review as well, since what
 * its visitors see changes too. Its titles come back so the steward can be told.
 */
export async function changedSizes(db: D1Database, viewer: Viewer, exhibit: ExhibitRow, sizes: Map<string, Size | null>) {
	const rows = await all<{ id: string; accession: string; height_mm: number | null; width_mm: number | null }>(
		db,
		'SELECT id, accession, height_mm, width_mm FROM item WHERE collection_id = ? AND accession IN (SELECT value FROM json_each(?))',
		[exhibit.collection_id, JSON.stringify([...sizes.keys()])]
	);
	const changed = rows.flatMap((row) => {
		const size = sizes.get(row.accession) ?? null;
		return row.height_mm === (size?.height ?? null) && row.width_mm === (size?.width ?? null) ? [] : [{ id: row.id, size }];
	});
	const elsewhere = changed.length
		? await all<{ id: string; title: string }>(
				db,
				`SELECT DISTINCT exhibit.id, exhibit.title FROM exhibit WHERE exhibit.room = 1 AND exhibit.status = 'published' AND exhibit.id != ? AND EXISTS (
					SELECT 1 FROM exhibit_block JOIN exhibit_entry ON exhibit_entry.block_id = exhibit_block.id
					WHERE exhibit_block.exhibit_id = exhibit.id AND exhibit_entry.item_id IN (SELECT value FROM json_each(?)))`,
				[exhibit.id, JSON.stringify(changed.map(({ id }) => id))]
			)
		: [];
	const alsoHidden: string[] = [];
	for (const other of elsewhere) if (await reopenFor(db, viewer, 'exhibit', other)) alsoHidden.push(other.title);
	return {
		alsoHidden,
		count: changed.length,
		statements: changed.map(({ id, size }) => stmt(db, 'UPDATE item SET height_mm = ?, width_mm = ? WHERE id = ?', [size?.height ?? null, size?.width ?? null, id]))
	};
}
