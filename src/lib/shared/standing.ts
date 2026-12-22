import { formatTime } from './transcript.ts';

/** Where one interview stands, and who has to do something next. */

export interface InterviewFacts {
	narrator: string;
	/** draft, review, published or withdrawn */
	status: string;
	/** not_sent, sent, approved, changes, waived or withdrawn */
	review: string;
	has_recording: boolean;
	duration_ms: number | null;
	/** Lines that have words. */
	lines: number;
	text_source: string;
	text_checked_at: number | null;
	text_checked_ms: number | null;
	text_drafted_ms: number | null;
}

export type Waiting = 'stewards' | 'narrator' | 'second' | 'nobody';

export const WAITING_LABEL: Record<Waiting, string> = {
	stewards: 'Stewards',
	narrator: 'The narrator',
	second: 'A second steward',
	nobody: 'Nobody'
};

export interface Standing {
	steps: { name: string; done: boolean }[];
	transcript: string;
	waiting: Waiting;
	next: string;
}

export function standing(facts: InterviewFacts): Standing {
	const machine = facts.text_source === 'machine' && facts.text_checked_at === null;
	const partial = machine && facts.duration_ms !== null && facts.text_drafted_ms !== null && facts.text_drafted_ms < facts.duration_ms - 1500;
	const checked = facts.lines > 0 && facts.text_checked_at !== null;
	const approved = facts.review === 'approved' || facts.review === 'waived';
	const heard = facts.text_checked_ms ? `, checked up to ${formatTime(facts.text_checked_ms)}` : '';
	const transcript =
		facts.lines === 0 && !partial
			? 'None yet'
			: partial
				? `Software draft, stopped at ${formatTime(facts.text_drafted_ms ?? 0)}`
				: machine
					? `Software draft${heard || ', not checked'}`
					: checked
						? 'Checked'
						: `Written${heard || ', not marked as checked'}`;

	const steps = [
		{ name: 'Recorded', done: facts.has_recording },
		{ name: 'Transcript', done: facts.lines > 0 && !partial },
		{ name: 'Checked', done: checked },
		{ name: 'Sent to narrator', done: facts.review !== 'not_sent' },
		{ name: 'Approved', done: approved },
		{ name: 'Published', done: facts.status === 'published' }
	];
	const say = (waiting: Waiting, next: string): Standing => ({ steps, transcript, waiting, next });

	if (facts.status === 'withdrawn' || facts.review === 'withdrawn') return say('nobody', 'Withdrawn');
	if (!facts.has_recording) return say('stewards', 'Add the recording');
	if (facts.review === 'changes') return say('stewards', 'Make the changes the narrator asked for');
	if (partial) return say('stewards', 'Carry on with the draft transcript');
	if (facts.lines === 0) return say('stewards', 'Write a transcript');
	if (machine) return say('stewards', 'Check the draft transcript');
	if (facts.review === 'not_sent') return say('stewards', checked ? 'Send it to the narrator' : 'Check the transcript, then send it to the narrator');
	if (facts.review === 'sent') return say('narrator', 'Listen, and approve it or ask for changes');
	if (facts.status === 'draft') return say('stewards', 'Send it for review');
	if (facts.status === 'review') return say('second', 'Approve it for publishing');
	return say('nobody', 'Done');
}

export interface Totals {
	interviews: number;
	recorded_ms: number;
	/** Recordings whose length nobody has read yet, so the hours are a little low. */
	unknown: number;
	/** Has a whole transcript that a person wrote, brought in or checked. */
	transcribed: number;
	/** Has a draft by software that still needs checking. */
	drafts: number;
	checked: number;
	approved: number;
	published: number;
	withdrawn: number;
}

/** Totals for a report. Withdrawn interviews are counted only as withdrawn. */
export function totals(list: InterviewFacts[]): Totals {
	const out: Totals = { interviews: 0, recorded_ms: 0, unknown: 0, transcribed: 0, drafts: 0, checked: 0, approved: 0, published: 0, withdrawn: 0 };
	for (const facts of list) {
		if (facts.status === 'withdrawn' || facts.review === 'withdrawn') {
			out.withdrawn++;
			continue;
		}
		out.interviews++;
		if (facts.duration_ms) out.recorded_ms += facts.duration_ms;
		else if (facts.has_recording) out.unknown++;
		if (facts.lines > 0) {
			if (facts.text_source === 'machine' && facts.text_checked_at === null) out.drafts++;
			else out.transcribed++;
			if (facts.text_checked_at !== null) out.checked++;
		}
		if (facts.review === 'approved' || facts.review === 'waived') out.approved++;
		if (facts.status === 'published') out.published++;
	}
	return out;
}

/** 5400000 becomes "1.5". One decimal place is what a report needs. */
export const hours = (ms: number) => (ms / 3600000).toFixed(1);
