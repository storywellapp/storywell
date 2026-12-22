import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { all, one } from '#lib/server/db.ts';
import type { CollectionRow } from '#lib/server/collections.ts';
import { GUIDE_PARTS, guideDefaults, guideHints, loadGuide, missingParts, saveGuide, saveSeriesNote, seriesNotes } from '#lib/server/finding-aids.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { approveFor, secondReviewOn, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
import { groupSeries } from '#lib/shared/series.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const db = locals.db;
	const [collection, guide, notes, named, hints, secondReview] = await Promise.all([
		one<CollectionRow>(db, 'SELECT * FROM collection WHERE id = ?', [active.id]),
		loadGuide(db, active.id),
		seriesNotes(db, active.id),
		all<{ series: string; n: number }>(db, "SELECT series, COUNT(*) AS n FROM item WHERE collection_id = ? AND series != '' AND status != 'withdrawn' GROUP BY series LIMIT 2000", [active.id]),
		guideHints(db, active.id),
		secondReviewOn(db, active.id)
	]);
	const defaults = guideDefaults(collection!, locals.site.name);
	const series = groupSeries(named).map((group) => {
		const note = notes.find((one) => one.slug === group.slug);
		return { slug: group.slug, name: note?.name ?? group.name, n: group.n, description: note?.description ?? '', dates: note?.dates ?? '', extent: note?.extent ?? '', named: note?.always_named === 1 };
	});
	// A series that has been described, and has no items any more, can still be changed or cleared.
	for (const note of notes) if (!series.some((one) => one.slug === note.slug)) series.push({ ...note, n: 0, named: note.always_named === 1 });
	return {
		collection: { id: active.id, slug: collection!.slug, title: collection!.title },
		words: Object.fromEntries([...GUIDE_PARTS.map(({ key }) => key), 'creator_kind'].map((key) => [key, String(guide?.[key] ?? '')])) as Record<string, string>,
		status: guide?.status ?? 'none',
		revision: guide?.revision ?? 0,
		isSubmitter: guide?.submitted_by === locals.viewer.memberId,
		secondReview,
		defaults,
		hints,
		missing: missingParts(guide, defaults).map(({ key, label }) => ({ key, label })),
		series
	};
};

async function forGuide(event: RequestEvent) {
	const form = await event.request.formData();
	const id = text(form, 'collection', 40);
	const viewer = requireSteward(event, id);
	return { form, id, viewer, db: event.locals.db };
}

export const actions: Actions = {
	save: async (event) => {
		const { form, id, viewer, db } = await forGuide(event);
		const words: Record<string, string> = Object.fromEntries(GUIDE_PARTS.map((part) => [part.key, text(form, part.key, part.limit)]));
		const kind = text(form, 'creator_kind', 10);
		words.creator_kind = ['person', 'family', 'group'].includes(kind) ? kind : '';
		return { saved: true, ...(await saveGuide(db, viewer, id, words)) };
	},
	series: async (event) => {
		const { form, id, viewer, db } = await forGuide(event);
		const name = text(form, 'name', 300);
		if (!name) return fail(400, { problem: 'A series needs a name.' });
		const result = await saveSeriesNote(db, viewer, id, {
			name,
			description: text(form, 'description', 8000),
			dates: text(form, 'dates', 120),
			extent: text(form, 'extent', 300),
			always_named: form.get('named') === 'on' ? 1 : 0
		});
		return { saved: true, ...result };
	},
	submit: async (event) => {
		const { id, viewer, db } = await forGuide(event);
		const guide = await loadGuide(db, id);
		if (!guide) return fail(400, { problem: 'Write something in the guide and save it first.' });
		if (guide.status !== 'draft') return fail(400, { problem: 'The guide has already been sent.' });
		await submitFor(db, viewer, 'finding_aid', guide);
		return { saved: true };
	},
	approve: async (event) => {
		const { form, id, viewer, db } = await forGuide(event);
		const guide = await loadGuide(db, id);
		if (!guide) error(404, 'We could not find that.');
		const result = await approveFor(db, viewer, 'finding_aid', guide, seenRevision(form));
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},
	unpublish: async (event) => {
		const { id, viewer, db } = await forGuide(event);
		const guide = await loadGuide(db, id);
		if (guide && guide.status !== 'draft') await unpublishFor(db, viewer, 'finding_aid', guide);
		return { saved: true };
	}
};
