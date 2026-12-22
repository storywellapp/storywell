import { fail, redirect } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { exhibitSlug } from '#lib/server/exhibits.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) redirect(303, '/desk');
	const exhibits = await all<{
		id: string;
		title: string;
		subtitle: string;
		status: string;
		access: string;
		updated_at: number;
		rooms: number;
		things: number;
		thumb: string | null;
	}>(
		locals.db,
		`SELECT exhibit.id, exhibit.title, exhibit.subtitle, exhibit.status, exhibit.access, exhibit.updated_at, item.thumb_file_id AS thumb,
			(SELECT COUNT(*) FROM exhibit_block WHERE exhibit_block.exhibit_id = exhibit.id AND kind = 'section') AS rooms,
			(SELECT COUNT(*) FROM exhibit_entry JOIN exhibit_block ON exhibit_block.id = exhibit_entry.block_id
			 WHERE exhibit_block.exhibit_id = exhibit.id AND exhibit_block.kind != 'section') AS things
		 FROM exhibit LEFT JOIN item ON item.id = exhibit.cover_item_id AND item.status != 'withdrawn'
		 WHERE exhibit.collection_id = ? ORDER BY exhibit.updated_at DESC`,
		[active.id]
	);
	return { exhibits };
};

export const actions: Actions = {
	create: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'An exhibit needs a title. You can change it later.' });
		const db = event.locals.db;
		const base = exhibitSlug(title);
		let slug = base;
		for (let n = 2; await one(db, 'SELECT 1 FROM exhibit WHERE collection_id = ? AND slug = ?', [collectionId, slug]); n++) slug = `${base}-${n}`;
		const id = newId();
		const now = Date.now();
		await run(db, 'INSERT INTO exhibit (id, collection_id, slug, title, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
			id,
			collectionId,
			slug,
			title,
			viewer.memberId,
			now,
			now
		]);
		await record(db, { actor: viewer, action: 'exhibit.created', targetType: 'exhibit', targetId: id, collectionId });
		redirect(303, `/desk/exhibits/${id}`);
	}
};
