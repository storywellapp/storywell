import { csvCell } from './catalog.ts';
import { all } from './db.ts';
import { CONSENT_LABEL, REVIEW_LABEL, type ConsentMethod, type ReviewStatus } from './interviews.ts';
import { hours, standing, totals, WAITING_LABEL, type InterviewFacts } from '../shared/standing.ts';
import { formatTime } from '../shared/transcript.ts';

export interface InterviewListRow extends InterviewFacts {
	id: string;
	accession: string;
	interviewer: string;
	recorded_on: string;
	consent_method: ConsentMethod;
	published_at: number | null;
}

/** Every interview in a collection, for its stewards. Callers check that first. */
export async function listInterviews(db: D1Database, collectionId: string): Promise<InterviewListRow[]> {
	const rows = await all<Omit<InterviewListRow, 'has_recording'> & { file_id: string | null; last_ms: number | null }>(
		db,
		`SELECT item.id, item.accession, item.status, item.published_at, interview.narrator, interview.interviewer, interview.recorded_on,
			interview.consent_method, interview.review_status AS review, file.id AS file_id, file.duration_ms,
			COALESCE(file.text_source, '') AS text_source, file.text_checked_at, file.text_checked_ms, file.text_drafted_ms,
			(SELECT COUNT(*) FROM cue WHERE cue.file_id = file.id AND cue.body <> '') AS lines,
			(SELECT MAX(end_ms) FROM cue WHERE cue.file_id = file.id) AS last_ms
		 FROM interview JOIN item ON item.id = interview.item_id
		 LEFT JOIN file ON file.id = (SELECT f.id FROM file f JOIN blob ON blob.sha256 = f.sha256
			WHERE f.item_id = item.id AND f.role = 'original' AND (blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%') ORDER BY f.sort LIMIT 1)
		 WHERE item.collection_id = ? ORDER BY interview.recorded_on DESC, item.accession DESC`,
		[collectionId]
	);
	return rows.map(({ file_id, last_ms, ...row }) => ({
		...row,
		has_recording: file_id !== null,
		// Until a browser has read the length, the end of a finished transcript is close to it.
		duration_ms: row.duration_ms ?? (row.text_source === 'machine' ? null : last_ms)
	}));
}

/**
 * The list as a spreadsheet, with totals under it for a grant report. An
 * interview that was withdrawn is counted and not named.
 */
export function interviewsCsv(rows: InterviewListRow[], names: boolean): string {
	const line = (cells: string[]) => cells.map(csvCell).join(',');
	const day = (at: number | null) => (at ? new Date(at).toISOString().slice(0, 10) : '');
	const listed = rows.filter((row) => row.status !== 'withdrawn' && row.review !== 'withdrawn');
	const sum = totals(rows);
	return [
		line(['Number', ...(names ? ['Narrator', 'Interviewer'] : []), 'Recorded on', 'Length', 'Consent', 'Transcript', 'Narrator’s review', 'Published on', 'Waiting on', 'Next step']),
		...listed.map((row) => {
			const now = standing(row);
			return line([
				row.accession,
				...(names ? [row.narrator, row.interviewer] : []),
				row.recorded_on,
				row.duration_ms ? formatTime(row.duration_ms, true) : '',
				CONSENT_LABEL[row.consent_method],
				now.transcript,
				REVIEW_LABEL[row.review as ReviewStatus] ?? '',
				row.status === 'published' ? day(row.published_at) : '',
				WAITING_LABEL[now.waiting],
				now.next
			]);
		}),
		'',
		line(['Totals', '']),
		line(['Interviews', String(sum.interviews)]),
		line(['Hours recorded', hours(sum.recorded_ms)]),
		...(sum.unknown ? [line(['Recordings with no length yet', String(sum.unknown)])] : []),
		line(['Transcribed', String(sum.transcribed)]),
		line(['Software drafts still to check', String(sum.drafts)]),
		line(['Transcripts checked by a steward', String(sum.checked)]),
		line(['Approved by the narrator', String(sum.approved)]),
		line(['Published', String(sum.published)]),
		line(['Withdrawn, not listed above', String(sum.withdrawn)])
	].join('\r\n');
}
