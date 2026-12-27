/**
 * What a group does together now, and what people take away from it. A page for a
 * meeting holds its pictures and recordings, and short notes of five kinds that
 * can be found again later beside the others like them.
 */

export const GATHERING_KINDS = [
	['meeting', 'Meeting'],
	['study', 'Study session'],
	['class', 'Class or workshop'],
	['action', 'Action or rally'],
	['outreach', 'Outreach'],
	['work', 'Work day'],
	['event', 'Event'],
	['visit', 'Visit or trip'],
	['other', 'Gathering']
] as const;
export type GatheringKind = (typeof GATHERING_KINDS)[number][0];
export const isGatheringKind = (value: unknown): value is GatheringKind => GATHERING_KINDS.some(([key]) => key === value);
export const gatheringLabel = (key: string): string => GATHERING_KINDS.find(([value]) => value === key)?.[1] ?? 'Gathering';

export type NoteKind = 'learned' | 'hope' | 'question' | 'next' | 'plan';
export interface NoteWords {
	key: NoteKind;
	/** The heading over these notes. */
	title: string;
	/** The question asked of the people who were there. */
	ask: string;
	/** What to write, for a steward. */
	hint: string;
}
export const NOTE_KINDS: readonly NoteWords[] = [
	{ key: 'learned', title: 'What we learned', ask: 'What did you learn, or hear for the first time?', hint: 'One thing to a note, in plain words, so that it makes sense to someone who was not there.' },
	{ key: 'hope', title: 'What we hope for', ask: 'What do you hope comes of this?', hint: 'What people want for themselves, for the group or for the place.' },
	{ key: 'question', title: 'What we are asking', ask: 'What do you still want to know?', hint: 'A question nobody could answer yet. When there is an answer, write it under the question.' },
	{ key: 'next', title: 'Next steps', ask: 'What should happen next?', hint: 'What will be done. Who does it, and by when, are shown to the group only.' },
	{ key: 'plan', title: 'How we are going about it', ask: 'What is working, and what would you do another way?', hint: 'Your strategy, and why you chose it. It is for the group unless you say otherwise.' }
];
export const isNoteKind = (value: unknown): value is NoteKind => NOTE_KINDS.some((kind) => kind.key === value);
export const noteWords = (key: string): NoteWords => NOTE_KINDS.find((kind) => kind.key === key) ?? NOTE_KINDS[0];

export type NoteAudience = 'open' | 'group' | 'stewards';
/** Plans and next steps start with the group, because they are the ones that can do harm in the wrong hands. */
export const usualAudience = (kind: NoteKind): NoteAudience => (kind === 'next' || kind === 'plan' ? 'group' : 'open');

/** The widest that somebody lets the things they send go. */
export type Widest = 'stewards' | 'group' | 'open';
export const WIDTH: Record<Widest, number> = { stewards: 0, group: 1, open: 2 };
export const isWidest = (value: unknown): value is Widest => typeof value === 'string' && Object.hasOwn(WIDTH, value);
/** The choices on the page for taking part. The same words go into the history. */
export const WIDEST_WORDS: Record<Widest, string> = {
	stewards: 'Only the stewards, who look after the archive',
	group: 'The people in this group',
	open: 'Anyone, on the public website'
};

/** A date as people type it, "2026-12-27", for the lock on publishing. */
export const dayToTime = (value: string): number | null => {
	const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
	return Number.isFinite(time) ? time : null;
};
/** The last moment of a day, for a permission that holds until and including it. */
export const throughDay = (value: string): number | null => {
	const start = dayToTime(value);
	return start === null ? null : start + 86399999;
};
export const timeToDay = (time: number | null): string => (time === null ? '' : new Date(time).toISOString().slice(0, 10));

export interface ReportNote {
	kind: string;
	body: string;
	outcome: string;
	settled_at: number | null;
	topic: string;
}
/** How many of each kind, and how many questions and steps are still open. */
export function tally(notes: ReportNote[]) {
	const of = (kind: string) => notes.filter((note) => note.kind === kind);
	return {
		learned: of('learned').length,
		hope: of('hope').length,
		question: of('question').length,
		answered: of('question').filter((note) => note.settled_at !== null).length,
		next: of('next').length,
		done: of('next').filter((note) => note.settled_at !== null).length,
		plan: of('plan').length
	};
}
