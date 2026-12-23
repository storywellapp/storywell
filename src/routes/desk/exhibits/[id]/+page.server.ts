import { fail, redirect } from '@sveltejs/kit';
import type { Access } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { all, one, run, stmt } from '#lib/server/db.ts';
import { deskExhibit } from '#lib/server/exhibit-desk.ts';
import { chosenItems, cleanExhibitBlocks, exhibitSlug, exhibitStatements, loadExhibitParts, placesToPick, quotesIn, unfinished } from '#lib/server/exhibits.ts';
import { text } from '#lib/server/guards.ts';
import { quoteNotes } from '#lib/server/quotes.ts';
import { changedSizes, noteModelsOf, readSizes, sizesIn } from '#lib/server/rooms.ts';
import { approveFor, reopenFor, secondReviewOn, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
import { LOOKS } from '#lib/exhibit/parts.ts';
import { CHECKLIST } from '#lib/shared/vocab.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { viewer, exhibit, db } = await deskExhibit(event);
	const [{ blocks, entries }, items, places, circles, collection, events, numbers, secondReview] = await Promise.all([
		loadExhibitParts(db, exhibit.id),
		chosenItems(db, exhibit),
		placesToPick(db, exhibit),
		all<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [exhibit.collection_id]),
		one<{ slug: string }>(db, 'SELECT slug FROM collection WHERE id = ?', [exhibit.collection_id]),
		all<{ seq: number; at: number; actor_name: string; action: string }>(
			db,
			"SELECT seq, at, actor_name, action FROM event WHERE target_type = 'exhibit' AND target_id = ? ORDER BY seq DESC LIMIT 20",
			[exhibit.id]
		),
		all<{ id: string; accession: string }>(
			db,
			`SELECT id, accession FROM item WHERE id = ? OR id IN (SELECT exhibit_entry.item_id FROM exhibit_entry
				JOIN exhibit_block ON exhibit_block.id = exhibit_entry.block_id WHERE exhibit_block.exhibit_id = ?)`,
			[exhibit.cover_item_id, exhibit.id]
		),
		secondReviewOn(db, exhibit.collection_id)
	]);
	await noteModelsOf(event.locals.env, numbers.map((row) => row.id));
	const accession = new Map(numbers.map((row) => [row.id, row.accession]));
	return {
		exhibit,
		cover: (exhibit.cover_item_id && accession.get(exhibit.cover_item_id)) || '',
		blocks: blocks.map((block) => ({
			kind: block.kind,
			layout: block.layout,
			title: block.title,
			body: block.body,
			attribution: block.attribution,
			start: block.start_s,
			end: block.end_s,
			entries: entries.get(block.id)!.map((entry) => ({
				accession: (entry.item_id && accession.get(entry.item_id)) || '',
				place_id: entry.place_id ?? '',
				caption: entry.caption
			}))
		})),
		quoteNotes: await quoteNotes(db, quotesIn(blocks, entries)),
		items,
		sizes: await sizesIn(db, exhibit),
		places,
		circles,
		collectionSlug: collection?.slug ?? '',
		events,
		secondReview,
		isSubmitter: exhibit.submitted_by === viewer.memberId
	};
};

export const actions: Actions = {
	save: async (event) => {
		const { viewer, exhibit, db } = await deskExhibit(event);
		const form = await event.request.formData();
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'An exhibit needs a title.' });
		const sent = form.get('blocks');
		let parsed: unknown;
		try {
			if (typeof sent !== 'string' || sent.length > 600000) return fail(400, { problem: 'This exhibit is too long to save as one. Try splitting it in two.' });
			parsed = JSON.parse(sent || '[]');
		} catch {
			return fail(400, { problem: 'The exhibit could not be read. Copy any new words somewhere safe, reload the page and try again.' });
		}
		const cleaned = await cleanExhibitBlocks(db, exhibit.collection_id, parsed);
		if ('problem' in cleaned) return fail(400, { problem: cleaned.problem, block: cleaned.block });

		const access = (['public', 'circle', 'stewards'] as Access[]).find((value) => value === text(form, 'access', 20)) ?? 'public';
		const circleId = access === 'circle' ? text(form, 'circle', 40) : '';
		if (access === 'circle' && !(await one(db, 'SELECT 1 FROM circle WHERE id = ? AND collection_id = ?', [circleId, exhibit.collection_id]))) {
			return fail(400, { problem: 'Choose which circle can see it.' });
		}
		const coverNumber = text(form, 'cover', 40);
		const cover = coverNumber
			? await one<{ id: string }>(db, 'SELECT id FROM item WHERE collection_id = ? AND accession = ? COLLATE NOCASE', [exhibit.collection_id, coverNumber])
			: null;
		if (coverNumber && !cover) return fail(400, { problem: `There is no item ${coverNumber} in this collection.` });
		const slug = exhibitSlug(text(form, 'slug', 80) || title);
		if (await one(db, 'SELECT 1 FROM exhibit WHERE collection_id = ? AND slug = ? AND id != ?', [exhibit.collection_id, slug, exhibit.id])) {
			return fail(400, { problem: 'Another exhibit already uses that address. Choose a different one under “Credits and access”.' });
		}

		const sizes = readSizes(form.get('sizes'));
		if (!sizes) return fail(400, { problem: 'A size needs both a height and a width, from 1 millimeter to 100 meters.' });

		// Back to review first, so changed words are never public before someone has read them.
		const movedToReview = await reopenFor(db, viewer, 'exhibit', exhibit);
		const resized = await changedSizes(db, viewer, exhibit, sizes);
		await db.batch([
			...resized.statements,
			stmt(
				db,
				`UPDATE exhibit SET title = ?, subtitle = ?, summary = ?, credits = ?, look = ?, slug = ?, access = ?, circle_id = ?, cover_item_id = ?, room = ?, room_size = ?, updated_at = ?
				 WHERE id = ?`,
				[
					title,
					text(form, 'subtitle', 200),
					text(form, 'summary', 1000),
					text(form, 'credits', 8000),
					LOOKS.find((look) => look.value === text(form, 'look', 20))?.value ?? 'light',
					slug,
					access,
					circleId || null,
					cover?.id ?? null,
					form.has('room') ? Number(form.get('room') === 'true') : exhibit.room,
					(['larger', 'real'] as const).find((value) => value === text(form, 'room_size', 10)) ?? exhibit.room_size,
					Date.now(),
					exhibit.id
				]
			),
			...exhibitStatements(db, exhibit.id, cleaned.blocks)
		]);
		await record(db, {
			actor: viewer,
			action: 'exhibit.edited',
			targetType: 'exhibit',
			targetId: exhibit.id,
			collectionId: exhibit.collection_id,
			detail: { blocks: cleaned.blocks.length, access, room: form.get('room') === 'true', ...(resized.count ? { sizes: resized.count } : {}) }
		});
		if (form.get('then') === 'preview') redirect(303, `/desk/exhibits/${exhibit.id}/preview`);
		return { saved: true, movedToReview, alsoHidden: resized.alsoHidden };
	},

	submit: async (event) => {
		const { viewer, exhibit, db } = await deskExhibit(event);
		if (exhibit.status !== 'draft') return fail(400, { problem: 'This exhibit is not a draft.' });
		const form = await event.request.formData();
		if (!CHECKLIST.every(({ key }) => form.get(key) === 'on')) return fail(400, { problem: 'Answer all four questions first.' });
		const waiting = await unfinished(db, exhibit.id);
		if (waiting) return fail(400, { problem: waiting });
		await submitFor(db, viewer, 'exhibit', exhibit);
		return { saved: true };
	},

	approve: async (event) => {
		const { viewer, exhibit, db } = await deskExhibit(event);
		const waiting = await unfinished(db, exhibit.id);
		if (waiting) return fail(400, { problem: waiting });
		const result = await approveFor(db, viewer, 'exhibit', exhibit, seenRevision(await event.request.formData()));
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},

	unpublish: async (event) => {
		const { viewer, exhibit, db } = await deskExhibit(event);
		await unpublishFor(db, viewer, 'exhibit', exhibit);
		return { saved: true };
	},

	remove: async (event) => {
		const { viewer, exhibit, db } = await deskExhibit(event);
		if (exhibit.status === 'published') return fail(400, { problem: 'Take it down before deleting it.' });
		await run(db, 'DELETE FROM exhibit WHERE id = ?', [exhibit.id]);
		await run(db, "UPDATE marker SET retired_at = ? WHERE target_type = 'exhibit' AND target_id = ? AND retired_at IS NULL", [Date.now(), exhibit.id]);
		await record(db, {
			actor: viewer,
			action: 'exhibit.deleted',
			targetType: 'exhibit',
			targetId: exhibit.id,
			collectionId: exhibit.collection_id,
			detail: { title: exhibit.title }
		});
		redirect(303, '/desk/exhibits');
	}
};
