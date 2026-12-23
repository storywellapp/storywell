import { all, one } from './db.ts';
import { shownCue } from './cues.ts';
import { pagesBefore } from '../shared/pages.ts';

/**
 * The words of an item's files that its own audience may read: the pages of its
 * documents, and the open lines of a recording. The word search and search by
 * meaning are both made from these, so neither can hold what the other may not.
 */

/** Each page of text, numbered through all of the item's files, so a hit on the third scan of a letter opens page 3 of the letter. */
export async function pagesOf(db: D1Database, itemId: string, from = 0, count = -1): Promise<{ page: number; body: string }[]> {
	const [passages, files] = await Promise.all([
		all<{ file_id: string; page: number; body: string }>(db, 'SELECT file_id, page, body FROM passage WHERE item_id = ? ORDER BY page, file_id LIMIT ? OFFSET ?', [itemId, count, from]),
		all<{ id: string; pages: number | null }>(db, "SELECT id, pages FROM file WHERE item_id = ? AND role = 'original' ORDER BY sort, created_at", [itemId])
	]);
	const before = pagesBefore(files);
	return passages.map((passage) => ({ page: (before.get(passage.file_id) ?? 0) + passage.page, body: passage.body }));
}

/**
 * A transcript in stretches of about a minute, each with the second it starts.
 * Private lines are never among them, and neither is a software draft that nobody
 * has checked, or an interview whose narrator kept it out of search.
 */
export async function stretchesOf(db: D1Database, itemId: string): Promise<{ page: number; body: string }[]> {
	const interview = await one<{ terms: string }>(db, 'SELECT terms FROM interview WHERE item_id = ?', [itemId]);
	if (interview && JSON.parse(interview.terms || '{}').search === false) return [];
	const cues = await all<{ start_ms: number; speaker: string; body: string }>(db, `SELECT start_ms, speaker, body FROM cue WHERE item_id = ? AND ${shownCue()} ORDER BY start_ms`, [itemId]);
	const out: { page: number; body: string }[] = [];
	for (const cue of cues) {
		const last = out[out.length - 1];
		const line = cue.speaker ? `${cue.speaker}: ${cue.body}` : cue.body;
		if (last && cue.start_ms / 1000 - last.page < 60) last.body += `\n${line}`;
		else out.push({ page: Math.floor(cue.start_ms / 1000), body: line });
	}
	return out;
}
