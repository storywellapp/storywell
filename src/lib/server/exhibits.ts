/**
 * PLACEHOLDER. feat/exhibits builds the real file. This one has the two
 * functions src/lib/server/embed.ts calls, with the same names and arguments.
 */
import type { Viewer } from './access.ts';
import type { CollectionRow } from './collections.ts';
import { all, one } from './db.ts';
import { chooseFile } from './files.ts';
import { loadCues, lockedByNarrator, readTerms } from './interviews.ts';
import type { ItemRow } from './items.ts';
import { itemFor } from './stories.ts';
import type { ExhibitItem, ShownExhibit } from '../exhibit/types.ts';
import { rightsLabel } from '../shared/vocab.ts';

export async function showExhibit(_db: D1Database, _viewer: Viewer, _slug: string, _collection: Pick<CollectionRow, 'id' | 'slug' | 'title' | 'features'>): Promise<ShownExhibit | null> {
	return null;
}

export async function exhibitItems(
	db: D1Database,
	viewer: Viewer,
	itemIds: string[],
	options: { lines?: boolean } = {}
): Promise<Map<string, ExhibitItem>> {
	const out = new Map<string, ExhibitItem>();
	for (const id of new Set(itemIds)) {
		const seen = await itemFor(db, viewer, id);
		if (!seen) continue;
		const item = (await one<ItemRow>(db, 'SELECT * FROM item WHERE id = ?', [id]))!;
		const shown: ExhibitItem = {
			accession: item.accession,
			title: item.title,
			kind: item.kind,
			creator: item.creator,
			date_text: item.date_text,
			date_sort: item.date_sort,
			credit: [item.rights_holder, rightsLabel(item.rights)].filter(Boolean).join('. '),
			content_note: item.content_note ?? '',
			image: null,
			media: null
		};
		if (seen.open) {
			if (seen.thumb) shown.image = { id: seen.thumb, width: null, height: null, alt: '' };
			const media = await one<{ id: string; mime: string }>(
				db,
				`SELECT file.id, blob.mime FROM file JOIN blob ON blob.sha256 = file.sha256
				 WHERE file.item_id = ? AND file.role = 'original' AND (blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%') ORDER BY file.sort LIMIT 1`,
				[id]
			);
			if (media && (await chooseFile(db, viewer, media.id, { original: false }))) {
				const [terms] = await all<{ terms: string }>(db, 'SELECT terms FROM interview WHERE item_id = ?', [id]);
				const cues = (await loadCues(db, id)).filter((cue) => cue.file_id === media.id && !cue.restricted && !lockedByNarrator(readTerms(terms?.terms), cue));
				shown.media = {
					id: media.id,
					type: media.mime.startsWith('video/') ? 'video' : 'audio',
					captions: cues.length > 0,
					lines: options.lines ? cues.map((cue) => ({ at: cue.start_ms / 1000, end: cue.end_ms / 1000, speaker: cue.speaker, text: cue.body })) : []
				};
			}
		}
		out.set(id, shown);
	}
	return out;
}
