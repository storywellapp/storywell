import { all } from './db.ts';
import type { Cue } from '../shared/transcript.ts';

/**
 * Which transcript lines may leave the Desk.
 *
 * Words written down by software stay with the stewards until one of them has
 * checked the transcript against the recording. Every page, list, caption and
 * search that shows a line to a visitor goes through one of these.
 */

/** SQL that is true when a line's transcript is not an unchecked software draft. */
export const checkedCue = (cue = 'cue') =>
	`NOT EXISTS (SELECT 1 FROM file unchecked WHERE unchecked.id = ${cue}.file_id
		AND unchecked.text_source = 'machine' AND unchecked.text_checked_at IS NULL)`;

/** SQL that is true when a visitor who may open the recording may read this line. */
export const shownCue = (cue = 'cue') => `(${cue}.restricted = 0 AND ${cue}.body <> '' AND ${checkedCue(cue)})`;

export interface PublicCue extends Cue {
	id: string;
	file_id: string;
	/** 1 for a private line. Its words are left out here, so only a gap can be shown. */
	restricted: number;
}

/**
 * An item's lines for a visitor, in order. Private lines come back without their
 * words or speaker, so a page can mark the gap and cannot leak what was said.
 */
export async function loadPublicCues(db: D1Database, itemId: string): Promise<PublicCue[]> {
	return all<PublicCue>(
		db,
		`SELECT cue.id, cue.file_id, cue.start_ms, cue.end_ms, cue.restricted,
			CASE WHEN cue.restricted = 0 THEN cue.speaker ELSE '' END AS speaker,
			CASE WHEN cue.restricted = 0 THEN cue.body ELSE '' END AS body
		 FROM cue WHERE cue.item_id = ? AND (cue.restricted = 1 OR ${shownCue('cue')}) AND ${checkedCue('cue')}
		 ORDER BY cue.start_ms, cue.id`,
		[itemId]
	);
}
