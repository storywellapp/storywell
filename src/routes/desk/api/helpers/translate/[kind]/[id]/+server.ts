import { error, json } from '@sveltejs/kit';
import { requireMember } from '#lib/server/guards.ts';
import { draftTranslation, requireTarget } from '#lib/server/translations.ts';
import type { RequestHandler } from './$types';

/** Has software draft the next parts that have no translation. The page asks again until none is left. */
export const POST: RequestHandler = async (event) => {
	const viewer = requireMember(event);
	const target = await requireTarget(event, viewer);
	const input = (await event.request.json()) as { in?: unknown; sure?: unknown };
	const lang = String(input.in ?? '');
	if (lang === target.from || !event.locals.site.languages.offered.some((one) => one.code === lang)) error(400, 'Choose a language that this archive offers.');
	return json(await draftTranslation(event.locals.env, viewer, target, lang, String(input.sure ?? '')));
};
