import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { isSteward } from '#lib/server/access.ts';
import { LANGUAGE_IN_ENGLISH } from '#lib/i18n/languages.ts';
import { requireMember, text } from '#lib/server/guards.ts';
import { secondReviewOn, seenRevision } from '#lib/server/review.ts';
import { approveTranslation, deleteTranslation, draftOffer, loadTranslation, mayChange, requireTarget, saveTranslation, sendTranslation, takeDownTranslation } from '#lib/server/translations.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const viewer = requireMember(event);
	const { db, env, site } = event.locals;
	const target = await requireTarget(event, viewer);
	const languages = site.languages.offered.filter(({ code }) => code !== target.from).map(({ code }) => ({ code, name: LANGUAGE_IN_ENGLISH[code] ?? code }));
	const lang = languages.find(({ code }) => code === event.url.searchParams.get('in'))?.code ?? languages[0]?.code;
	if (!lang) redirect(303, '/desk/translations');
	const [{ row, parts }, offer, secondReview] = await Promise.all([loadTranslation(db, target, lang), draftOffer(db, env, viewer, target), secondReviewOn(db, target.collectionId)]);
	const there = new Set(target.parts.map((part) => part.original));
	return {
		target: { kind: target.kind, id: target.id, title: target.title, href: target.href, desk: target.desk, from: LANGUAGE_IN_ENGLISH[target.from] ?? target.from, fromCode: target.from, status: target.status },
		languages,
		lang,
		parts: target.parts.map((part) => {
			const kept = parts.find((one) => one.original === part.original);
			return { ...part, words: kept?.words ?? '', unread: kept?.unread === 1 };
		}),
		/** Translations of words that have been changed since. */
		old: parts.filter((part) => !there.has(part.original)).map(({ original, words }) => ({ original, words })),
		status: row?.status ?? 'none',
		revision: row?.revision ?? 0,
		draftedBy: row?.drafted_by ?? '',
		isSubmitter: Boolean(row) && row?.submitted_by === viewer.memberId,
		secondReview,
		offer,
		steward: isSteward(viewer, target.collectionId),
		mayChange: mayChange(viewer, row, target.collectionId)
	};
};

async function forOne(event: RequestEvent) {
	const viewer = requireMember(event);
	const target = await requireTarget(event, viewer);
	const form = await event.request.formData();
	const lang = text(form, 'lang', 12);
	if (lang === target.from || !event.locals.site.languages.offered.some(({ code }) => code === lang)) error(400, 'Choose a language that this archive offers.');
	return { viewer, target, form, lang, db: event.locals.db };
}

/** The originals come back with the form, so that a box is never saved under words that have changed in the meantime. */
function typed(form: FormData): Map<string, string> {
	const originals = form.getAll('original').map((one) => String(one).replace(/\r\n/g, '\n'));
	const words = form.getAll('words').map(String);
	return new Map(originals.map((original, at) => [original, words[at] ?? '']));
}

export const actions: Actions = {
	save: async (event) => {
		const { viewer, target, form, lang, db } = await forOne(event);
		return { saved: true, ...(await saveTranslation(db, viewer, target, lang, typed(form))) };
	},
	send: async (event) => {
		const { viewer, target, form, lang, db } = await forOne(event);
		await saveTranslation(db, viewer, target, lang, typed(form));
		const problem = await sendTranslation(db, viewer, target, lang);
		return problem ? fail(400, { problem }) : { sent: true };
	},
	approve: async (event) => {
		const { viewer, target, form, lang, db } = await forOne(event);
		if (!isSteward(viewer, target.collectionId)) error(403, 'A steward has to do this.');
		const problem = await approveTranslation(db, viewer, target, lang, seenRevision(form));
		return problem ? fail(400, { problem }) : { approved: true };
	},
	takeDown: async (event) => {
		const { viewer, target, lang, db } = await forOne(event);
		if (!isSteward(viewer, target.collectionId)) error(403, 'A steward has to do this.');
		await takeDownTranslation(db, viewer, target, lang);
		return { down: true };
	},
	remove: async (event) => {
		const { viewer, target, lang, db } = await forOne(event);
		if (!isSteward(viewer, target.collectionId)) error(403, 'A steward has to do this.');
		await deleteTranslation(db, viewer, target, lang);
		return { removed: true };
	}
};
