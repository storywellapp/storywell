import { error, json } from '@sveltejs/kit';
import { checkTranscript, discardDraft, finishDraft, keepLength, loadWork, passOnAnswer, readChanges, saveLines, startDraft } from '#lib/server/transcripts.ts';
import type { RequestHandler } from './$types';

/** How far a draft has got, for picking up after a dropped connection. */
export const GET: RequestHandler = async (event) => {
	const { file } = await loadWork(event, event.params.file);
	return json({ drafted_ms: file.text_drafted_ms, source: file.text_source, checked: file.text_checked_at !== null });
};

/** Saves edits as someone works. */
export const PUT: RequestHandler = async (event) => {
	const work = await loadWork(event, event.params.file);
	return json(await saveLines(event.locals.db, work, readChanges(await event.request.json())));
};

/** The steps around a transcript: starting, finishing or deleting a draft, and saying it is checked. */
export const POST: RequestHandler = async (event) => {
	const { db, env } = event.locals;
	const work = await loadWork(event, event.params.file);
	const body = (await event.request.json()) as { step?: string; again?: boolean; duration_ms?: number; yes?: boolean; note?: string };
	switch (body.step) {
		case 'start':
			return json(await startDraft(db, env, work, body.again === true));
		case 'finish':
			await finishDraft(db, work, Math.max(0, Math.round(Number(body.duration_ms) || 0)));
			return json({ ok: true });
		case 'discard':
			await discardDraft(db, work);
			return json({ ok: true });
		case 'check':
		case 'uncheck':
			return json(await checkTranscript(db, work, body.step === 'check'));
		case 'length':
			await keepLength(db, work, Number(body.duration_ms));
			return json({ ok: true });
		case 'answer': {
			if (!work.steward) error(403, 'Only stewards can pass on the narrator’s answer.');
			const note = String(body.note ?? '').trim().slice(0, 1000);
			if (body.yes === true && !note) error(400, 'Say how the narrator told you, so others can see.');
			const result = await passOnAnswer(db, work, body.yes === true, note);
			if (!result.ok) error(403, result.reason);
			return json(result);
		}
	}
	error(400, 'That is not something this page can do.');
};
