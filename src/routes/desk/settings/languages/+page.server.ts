import { fail } from '@sveltejs/kit';
import { keptLanguages, LANGUAGE_IN_ENGLISH, WRITTEN, type KeptLanguages } from '#lib/i18n/languages.ts';
import { loadWords } from '#lib/i18n/load.ts';
import { fill, holes, type Forms } from '#lib/i18n/say.ts';
import { record } from '#lib/server/audit.ts';
import { one, run } from '#lib/server/db.ts';
import { requireOwner, text } from '#lib/server/guards.ts';
import { saveSetting } from '#lib/server/site.ts';
import { ownWords } from '#lib/server/speech-of-page.ts';
import type { Actions, PageServerLoad } from './$types';

const MOST_SHOWN = 60;

const readKept = async (db: D1Database): Promise<KeptLanguages> =>
	keptLanguages((await one<{ value: string }>(db, "SELECT value FROM setting WHERE key = 'languages'"))?.value);

/** The forms of a sentence that changes with a number, as fields. Other sentences have one. */
const formsOf = (words: string | Forms | undefined): Forms => (words === undefined ? {} : typeof words === 'string' ? { other: words } : words);

export const load: PageServerLoad = async (event) => {
	requireOwner(event);
	const { db } = event.locals;
	const kept = await readKept(db);
	const languages = WRITTEN.map((code) => ({
		code,
		name: LANGUAGE_IN_ENGLISH[code] ?? code,
		offered: Boolean(kept.offered?.[code]),
		read: kept.offered?.[code]?.read ?? null
	}));
	const lang = WRITTEN.find((code) => code === event.url.searchParams.get('in')) ?? languages.find((one) => one.offered)?.code ?? null;
	const query = (event.url.searchParams.get('q') ?? '').trim().slice(0, 100);
	if (!lang) return { own: kept.own ?? 'en', languages, lang, query, phrases: [], total: 0, corrected: 0 };

	const [words, own] = await Promise.all([loadWords(lang), ownWords(db, lang)]);
	const wanted = query.toLowerCase();
	const found = Object.entries(words)
		.map(([english, file]) => ({ english, file: formsOf(file), own: english in own ? formsOf(own[english]) : null }))
		.filter((one) => (wanted ? [one.english, ...Object.values(one.file), ...Object.values(one.own ?? {})].some((part) => part.toLowerCase().includes(wanted)) : one.own));
	return { own: kept.own ?? 'en', languages, lang, query, phrases: found.slice(0, MOST_SHOWN), total: found.length, corrected: Object.keys(own).length };
};

export const actions: Actions = {
	/** Which languages visitors are offered, and which one the archive writes in. */
	offer: async (event) => {
		const viewer = requireOwner(event);
		const { db } = event.locals;
		const form = await event.request.formData();
		const wanted = form.getAll('offered').map(String).filter((code) => WRITTEN.includes(code));
		const own = text(form, 'own', 12);
		// An archive that writes in a language has to offer it.
		if (WRITTEN.includes(own) && !wanted.includes(own)) wanted.push(own);
		const before = await readKept(db);
		const next: KeptLanguages = { own: WRITTEN.includes(own) ? own : 'en', offered: Object.fromEntries(wanted.map((code) => [code, before.offered?.[code] ?? { read: null }])) };
		await saveSetting(db, 'languages', JSON.stringify(next));
		await record(db, { actor: viewer, action: 'languages.changed', detail: { offered: ['en', ...wanted], own: next.own } });
		return { saved: 'offer' };
	},

	/** Somebody in the archive has read the whole translation, or takes that back. */
	read: async (event) => {
		const viewer = requireOwner(event);
		const { db } = event.locals;
		const form = await event.request.formData();
		const lang = text(form, 'lang', 12);
		const yes = form.get('read') === 'on';
		const by = text(form, 'by', 120);
		const kept = await readKept(db);
		if (!kept.offered?.[lang]) return fail(400, { problem: 'Offer the language first.' });
		if (yes && !by) return fail(400, { problem: 'Write down who read it.' });
		kept.offered[lang].read = yes ? { by, at: Date.now() } : null;
		await saveSetting(db, 'languages', JSON.stringify(kept));
		await record(db, { actor: viewer, action: yes ? 'languages.read_by_a_person' : 'languages.not_read_yet', detail: { language: lang, ...(yes ? { by } : {}) } });
		return { saved: 'read' };
	},

	/** Puts the archive's own sentence in place of the file's. An empty one goes back to the file. */
	correct: async (event) => {
		const viewer = requireOwner(event);
		const { db } = event.locals;
		const form = await event.request.formData();
		const lang = text(form, 'lang', 12);
		const english = text(form, 'english', 2000);
		const file = WRITTEN.includes(lang) ? (await loadWords(lang))[english] : undefined;
		if (file === undefined) return fail(400, { problem: 'That sentence is not one of the page’s.', english });

		const forms = Object.fromEntries(
			Object.keys(formsOf(file))
				.map((name): [string, string] => [name, text(form, `form_${name}`, 2000)])
				.filter(([, words]) => words)
		) as Forms;
		if (!Object.keys(forms).length || JSON.stringify(forms) === JSON.stringify(formsOf(file))) {
			await run(db, 'DELETE FROM wording WHERE lang = ? AND english = ?', [lang, english]);
			await record(db, { actor: viewer, action: 'languages.correction_removed', detail: { language: lang, english } });
			return { saved: 'removed', english };
		}
		// {name} and <a> are filled in by the page. Without them a visitor would miss a number or a link.
		const need = holes(formsOf(file).other ?? english);
		if (!forms.other || holes(forms.other) !== need) {
			return fail(400, { problem: need ? fill('Keep these in it, just as they are: {parts}', { parts: need }) : 'Leave out the curly brackets and the pointed ones.', english });
		}
		await run(
			db,
			`INSERT INTO wording (lang, english, words, changed_by, changed_at) VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT(lang, english) DO UPDATE SET words = excluded.words, changed_by = excluded.changed_by, changed_at = excluded.changed_at`,
			[lang, english, typeof file === 'string' ? forms.other : JSON.stringify(forms), viewer.memberId, Date.now()]
		);
		await record(db, { actor: viewer, action: 'languages.corrected', detail: { language: lang, english } });
		return { saved: 'correct', english };
	}
};
