import { phrase } from '#lib/i18n/say.ts';
import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { all, one } from '#lib/server/db.ts';
import { limitStrict, text } from '#lib/server/guards.ts';
import { answerMachine, findByReviewToken, loadCues, narratorDecides, readTerms, type NarratorTerms } from '#lib/server/interviews.ts';
import type { Actions, PageServerLoad } from './$types';

async function loadReview(event: RequestEvent) {
	const interview = await findByReviewToken(event.locals.db, event.params.token!);
	if (!interview) error(404, phrase('We could not find that.'));
	return interview;
}

export const load: PageServerLoad = async (event) => {
	const interview = await loadReview(event);
	const db = event.locals.db;
	const collection = await one<{ title: string; machine_transcripts: number }>(db, 'SELECT title, machine_transcripts FROM collection WHERE id = ?', [interview.collection_id]);
	const withdrawn = interview.review_status === 'withdrawn' || interview.status === 'withdrawn';
	const media = withdrawn
		? []
		: await all<{ id: string; mime: string; unchecked: number }>(
				db,
				`SELECT file.id, blob.mime, (file.text_source = 'machine' AND file.text_checked_at IS NULL) AS unchecked FROM file JOIN blob ON blob.sha256 = file.sha256
				 WHERE file.item_id = ? AND file.role = 'original' AND (blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%') ORDER BY file.sort`,
				[interview.item_id]
			);
	const cues = withdrawn ? [] : await loadCues(db, interview.item_id);
	const terms = readTerms(interview.terms);
	return {
		narrator: interview.narrator,
		interviewer: interview.interviewer,
		recorded_on: interview.recorded_on,
		collection: collection?.title ?? '',
		status: interview.review_status,
		withdrawn,
		published: interview.status === 'published',
		terms,
		// Asked only where the stewards use software, or where there is already an answer to change.
		asksMachine: !withdrawn && (collection?.machine_transcripts === 1 || terms.machine_transcript !== undefined),
		machine: terms.machine_transcript ?? null,
		unchecked: media[0]?.unchecked === 1 && cues.some((cue) => cue.file_id === media[0].id && cue.body !== ''),
		media: media.map((file) => ({ id: file.id, video: file.mime.startsWith('video/'), src: `/narrator/${event.params.token}/media/${file.id}` })),
		cues: cues.map((cue) => ({ id: cue.id, file_id: cue.file_id, start_ms: cue.start_ms, end_ms: cue.end_ms, speaker: cue.speaker, body: cue.body, restricted: cue.restricted }))
	};
};

export const actions: Actions = {
	approve: async (event) => {
		await limitStrict(event, 'narrator');
		const interview = await loadReview(event);
		if (interview.review_status === 'withdrawn') return fail(400, { problem: phrase('This interview was withdrawn.') });
		const form = await event.request.formData();
		const listen = form.get('listen') === 'stewards' ? 'stewards' : 'public';
		const year = Number(text(form, 'sealed_until', 4));
		const thisYear = new Date().getUTCFullYear();
		const sealed = Number.isInteger(year) && year > thisYear && year <= thisYear + 100 ? Date.UTC(year, 0, 1) : null;
		const chosen = new Set(form.getAll('private').map(String));
		const cues = (await loadCues(event.locals.db, interview.item_id)).filter((cue) => chosen.has(cue.id));
		const terms: NarratorTerms = {
			listen,
			search: form.get('search') === 'on',
			sealed_until: sealed,
			private_ranges: mergeRanges(cues.map((cue) => [cue.start_ms, cue.end_ms] as [number, number]))
		};
		await narratorDecides(event.locals.db, interview, { kind: 'approve', terms, contact: text(form, 'contact', 300) }, event.locals.t.lang);
		return { done: 'approved' };
	},

	/** Their answer about software. It takes effect at once, and does not approve anything else. */
	machine: async (event) => {
		await limitStrict(event, 'narrator');
		const interview = await loadReview(event);
		if (interview.review_status === 'withdrawn') return fail(400, { problem: phrase('This interview was withdrawn.') });
		const answer = (await event.request.formData()).get('machine');
		if (answer !== 'yes' && answer !== 'no') return fail(400, { problem: phrase('Choose yes or no.') });
		const result = await answerMachine(event.locals.db, interview, answer === 'yes', 'narrator', { memberId: null, name: interview.narrator }, '', event.locals.t.lang);
		if (!result.ok) return fail(403, { problem: result.reason });
		return { done: 'machine', removed: result.removed };
	},

	changes: async (event) => {
		await limitStrict(event, 'narrator');
		const interview = await loadReview(event);
		if (interview.review_status === 'withdrawn') return fail(400, { problem: phrase('This interview was withdrawn.') });
		const form = await event.request.formData();
		const note = text(form, 'note', 4000);
		if (!note) return fail(400, { problem: phrase('Tell the stewards what you would like changed.') });
		await narratorDecides(event.locals.db, interview, { kind: 'changes', note, contact: text(form, 'contact', 300) }, event.locals.t.lang);
		return { done: 'changes' };
	},

	withdraw: async (event) => {
		await limitStrict(event, 'narrator');
		const interview = await loadReview(event);
		const form = await event.request.formData();
		if (form.get('sure') !== 'on') return fail(400, { problem: phrase('Tick the box to confirm.') });
		await narratorDecides(event.locals.db, interview, { kind: 'withdraw' }, event.locals.t.lang);
		return { done: 'withdrawn' };
	}
};

function mergeRanges(ranges: [number, number][]): [number, number][] {
	const sorted = ranges.sort((a, b) => a[0] - b[0]);
	const out: [number, number][] = [];
	for (const [from, to] of sorted) {
		const last = out[out.length - 1];
		if (last && from <= last[1] + 250) last[1] = Math.max(last[1], to);
		else out.push([from, to]);
	}
	return out;
}
