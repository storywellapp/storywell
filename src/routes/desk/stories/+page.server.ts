import { fail, redirect } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { storySlug } from '#lib/server/stories.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) redirect(303, '/desk');
	await requireFeature(locals.db, active.id, 'stories');
	const stories = await all<{ id: string; slug: string; title: string; summary: string; status: string; updated_at: number; blocks: number; thumb: string | null }>(
		locals.db,
		`SELECT story.id, story.slug, story.title, story.summary, story.status, story.updated_at,
			(SELECT COUNT(*) FROM story_block WHERE story_block.story_id = story.id) AS blocks,
			(SELECT item.thumb_file_id FROM story_block JOIN item ON item.id = story_block.item_id
			 WHERE story_block.story_id = story.id AND item.thumb_file_id IS NOT NULL AND item.status != 'withdrawn' ORDER BY story_block.sort LIMIT 1) AS thumb
		 FROM story WHERE collection_id = ? ORDER BY story.updated_at DESC`,
		[active.id]
	);
	return { stories };
};

export const actions: Actions = {
	create: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'stories');
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'A story needs a title.' });
		const db = event.locals.db;
		let slug = storySlug(title);
		for (let n = 2; await one(db, 'SELECT 1 FROM story WHERE collection_id = ? AND slug = ?', [collectionId, slug]); n++) slug = `${storySlug(title)}-${n}`;
		const id = newId();
		const now = Date.now();
		await run(
			db,
			`INSERT INTO story (id, collection_id, slug, title, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			[id, collectionId, slug, title, viewer.memberId, now, now]
		);
		await record(db, { actor: viewer, action: 'story.created', targetType: 'story', targetId: id, collectionId });
		redirect(303, `/desk/stories/${id}`);
	}
};
