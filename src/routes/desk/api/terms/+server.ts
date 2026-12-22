import { error, json } from '@sveltejs/kit';
import { limitStrict, requireSteward } from '#lib/server/guards.ts';
import { lookUpTerm } from '#lib/server/terms.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const body = (await event.request.json()) as { collectionId?: unknown; kind?: unknown; words?: unknown };
	requireSteward(event, String(body.collectionId ?? ''));
	const words = String(body.words ?? '').trim().slice(0, 120);
	if (words.length < 2) error(400, 'Type a word or two to look up.');
	await limitStrict(event, 'terms');
	const terms = await lookUpTerm(body.kind === 'names' ? 'names' : 'subjects', words);
	// Someone else's website being down is not a fault here, so it is an ordinary answer.
	return json({ terms: terms ?? [], away: terms === null }, { headers: { 'Cache-Control': 'no-store' } });
};
