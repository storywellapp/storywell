import { error } from '@sveltejs/kit';
import { one } from './db.ts';
import { readFeatures, type Feature } from '../shared/features.ts';

/**
 * A part that is turned off is gone for everyone: its pages answer like pages
 * that never existed. Nothing in it is deleted, so turning it on brings it back.
 */
export async function requireFeature(db: D1Database, collectionId: string, feature: Feature) {
	const row = await one<{ features: string }>(db, 'SELECT features FROM collection WHERE id = ?', [collectionId]);
	if (!row || !readFeatures(row.features)[feature]) error(404, 'We could not find that.');
}

/** SQL that is true when the row's collection uses this part. `alias` must be a trusted table alias. */
export function featureOn(alias: string, feature: Feature): string {
	return `COALESCE((SELECT CASE WHEN json_valid(kept.features) THEN json_extract(kept.features, '$.${feature}') END
		FROM collection kept WHERE kept.id = ${alias}.collection_id), 1) != 0`;
}
