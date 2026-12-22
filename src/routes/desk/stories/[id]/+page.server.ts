import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { isSteward, type Access } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { all, one, run, stmt } from '#lib/server/db.ts';
import { requireMember, text } from '#lib/server/guards.ts';
import { quoteNotes } from '#lib/server/quotes.ts';
import { approveFor, reopenFor, secondReviewOn, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
import { blockStatements, cleanBlocks, quotesIn, storySlug, type BlockRow, type StoryRow } from '#lib/server/stories.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

async function loadStory(event: RequestEvent) {
	const viewer = requireMember(event);
	const story = await one<StoryRow>(event.locals.db, 'SELECT * FROM story WHERE id = ?', [event.params.id!]);
	if (!story || !isSteward(viewer, story.collection_id)) error(404, 'We could not find that.');
	await requireFeature(event.locals.db, story.collection_id, 'stories');
	return { viewer, story };
}

export const load: PageServerLoad = async (event) => {
	const { viewer, story } = await loadStory(event);
	const db = event.locals.db;
	const [blocks, items, places, circles, collection, events, cover] = await Promise.all([
		all<BlockRow & { accession: string | null }>(
			db,
			'SELECT story_block.*, item.accession FROM story_block LEFT JOIN item ON item.id = story_block.item_id WHERE story_id = ? ORDER BY sort',
			[story.id]
		),
		all<{ accession: string; title: string; kind: string; status: string }>(
			db,
			"SELECT accession, title, kind, status FROM item WHERE collection_id = ? AND status != 'withdrawn' ORDER BY accession LIMIT 5000",
			[story.collection_id]
		),
		all<{ id: string; name: string }>(db, 'SELECT id, name FROM place WHERE collection_id = ? ORDER BY name', [story.collection_id]),
		all<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [story.collection_id]),
		one<{ slug: string }>(db, 'SELECT slug FROM collection WHERE id = ?', [story.collection_id]),
		all<{ seq: number; at: number; actor_name: string; action: string }>(
			db,
			"SELECT seq, at, actor_name, action FROM event WHERE target_type = 'story' AND target_id = ? ORDER BY seq DESC LIMIT 20",
			[story.id]
		),
		story.cover_item_id ? one<{ accession: string }>(db, 'SELECT accession FROM item WHERE id = ?', [story.cover_item_id]) : null
	]);
	return {
		story,
		cover: cover?.accession ?? '',
		blocks: blocks.map((block) => ({
			kind: block.kind,
			body: block.body,
			accession: block.accession ?? '',
			place_id: block.place_id ?? '',
			at: block.at,
			caption: block.caption,
			attribution: block.attribution
		})),
		quoteNotes: await quoteNotes(db, quotesIn(blocks)),
		items,
		places,
		circles,
		collectionSlug: collection?.slug ?? '',
		events,
		secondReview: await secondReviewOn(db, story.collection_id),
		isSubmitter: story.submitted_by === viewer.memberId
	};
};

export const actions: Actions = {
	save: async (event) => {
		const { viewer, story } = await loadStory(event);
		const db = event.locals.db;
		const form = await event.request.formData();
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'A story needs a title.' });
		let parsed: unknown;
		try {
			parsed = JSON.parse(text(form, 'blocks', 400000) || '[]');
		} catch {
			return fail(400, { problem: 'The blocks could not be read. Reload the page and try again.' });
		}
		const cleaned = await cleanBlocks(db, story.collection_id, parsed);
		if ('problem' in cleaned) return fail(400, { problem: cleaned.problem });

		const access = (['public', 'circle', 'stewards'] as Access[]).find((value) => value === text(form, 'access', 20)) ?? 'public';
		const circleId = access === 'circle' ? text(form, 'circle', 40) : '';
		if (access === 'circle' && !(await one(db, 'SELECT 1 FROM circle WHERE id = ? AND collection_id = ?', [circleId, story.collection_id]))) {
			return fail(400, { problem: 'Choose a circle.' });
		}
		const coverAccession = text(form, 'cover', 40);
		const cover = coverAccession
			? await one<{ id: string }>(db, 'SELECT id FROM item WHERE collection_id = ? AND accession = ? COLLATE NOCASE', [story.collection_id, coverAccession])
			: null;
		if (coverAccession && !cover) return fail(400, { problem: `There is no item ${coverAccession} in this collection.` });

		const wanted = storySlug(text(form, 'slug', 80) || title);
		const taken = await one(db, 'SELECT 1 FROM story WHERE collection_id = ? AND slug = ? AND id != ?', [story.collection_id, wanted, story.id]);
		if (taken) return fail(400, { problem: 'Another story already uses that address.' });

		// Back to review first, so changed words are never public before someone has read them.
		const movedToReview = await reopenFor(db, viewer, 'story', story);
		await db.batch([
			stmt(db, 'UPDATE story SET title = ?, summary = ?, slug = ?, access = ?, circle_id = ?, cover_item_id = ?, updated_at = ? WHERE id = ?', [
				title,
				text(form, 'summary', 500),
				wanted,
				access,
				circleId || null,
				cover?.id ?? null,
				Date.now(),
				story.id
			]),
			...blockStatements(db, story.id, cleaned.blocks)
		]);
		await record(db, { actor: viewer, action: 'story.edited', targetType: 'story', targetId: story.id, collectionId: story.collection_id, detail: { blocks: cleaned.blocks.length } });
		return { saved: true, movedToReview };
	},

	submit: async (event) => {
		const { viewer, story } = await loadStory(event);
		if (story.status !== 'draft') return fail(400, { problem: 'This story is not a draft.' });
		const form = await event.request.formData();
		if (!['rights', 'people', 'harm', 'accuracy'].every((key) => form.get(key) === 'on')) {
			return fail(400, { problem: 'Answer all four questions first.' });
		}
		await submitFor(event.locals.db, viewer, 'story', story);
		return { saved: true };
	},

	approve: async (event) => {
		const { viewer, story } = await loadStory(event);
		const result = await approveFor(event.locals.db, viewer, 'story', story, seenRevision(await event.request.formData()));
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},

	unpublish: async (event) => {
		const { viewer, story } = await loadStory(event);
		await unpublishFor(event.locals.db, viewer, 'story', story);
		return { saved: true };
	},

	remove: async (event) => {
		const { viewer, story } = await loadStory(event);
		if (story.status === 'published') return fail(400, { problem: 'Take it down before deleting it.' });
		await run(event.locals.db, 'DELETE FROM story WHERE id = ?', [story.id]);
		await run(event.locals.db, "UPDATE marker SET retired_at = ? WHERE target_type = 'story' AND target_id = ? AND retired_at IS NULL", [Date.now(), story.id]);
		await record(event.locals.db, { actor: viewer, action: 'story.deleted', targetType: 'story', targetId: story.id, collectionId: story.collection_id, detail: { title: story.title } });
		redirect(303, '/desk/stories');
	}
};
