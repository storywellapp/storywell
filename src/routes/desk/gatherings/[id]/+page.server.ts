import { fail, redirect } from '@sveltejs/kit';
import { type Access } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { newId, one, randomToken, run, sha256Hex } from '#lib/server/db.ts';
import {
	addItems,
	approveNote,
	declineContribution,
	deleteGathering,
	gatheringDesk,
	gatheringSlug,
	keepContribution,
	LINK_DAYS,
	loadGathering,
	moveItem,
	removeItem,
	removeNote,
	saveNote,
	waitBlocks,
	type ContributionRow,
	type GatheringRow
} from '#lib/server/gatherings.ts';
import { hasRecentConfirmation, text } from '#lib/server/guards.ts';
import type { ChecklistAnswers } from '#lib/server/items.ts';
import { waitReason } from '#lib/server/limits.ts';
import { qrPath } from '#lib/server/qr.ts';
import { approveFor, reopenFor, secondReviewOn, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
import { dateSort } from '#lib/shared/dates.ts';
import { dayToTime, isGatheringKind, isNoteKind, isWidest, usualAudience, type NoteAudience } from '#lib/shared/gatherings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { viewer, gathering } = await loadGathering(event);
	const db = event.locals.db;
	const [desk, secondReview] = await Promise.all([gatheringDesk(db, gathering), secondReviewOn(db, gathering.collection_id)]);
	return {
		gathering,
		...desk,
		secondReview,
		me: viewer.memberId,
		waits: waitReason(gathering) !== null,
		blocked: waitBlocks(gathering),
		linkDays: LINK_DAYS
	};
};

/** All four, or null. */
const answersIn = (form: FormData): ChecklistAnswers | null =>
	['rights', 'people', 'harm', 'accuracy'].every((key) => form.get(key) === 'on') ? { rights: true, people: true, harm: true, accuracy: true } : null;

const contributionIn = (db: D1Database, gathering: GatheringRow, form: FormData) =>
	one<ContributionRow>(db, 'SELECT * FROM contribution WHERE id = ? AND gathering_id = ? AND read_at IS NULL', [text(form, 'contribution', 40), gathering.id]);

export const actions: Actions = {
	save: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const db = event.locals.db;
		const form = await event.request.formData();
		const title = text(form, 'title', 200);
		if (!title) return fail(400, { problem: 'Say what it was, so that people can find it.' });
		const kind = text(form, 'kind', 20);
		const date = text(form, 'date_text', 120);
		const access = (['public', 'circle', 'stewards'] as Access[]).find((value) => value === text(form, 'access', 20)) ?? 'stewards';
		const circleId = text(form, 'circle', 40) || null;
		if (circleId && !(await one(db, 'SELECT 1 FROM circle WHERE id = ? AND collection_id = ?', [circleId, gathering.collection_id]))) return fail(400, { problem: 'That circle is gone. Reload the page.' });
		if (access === 'circle' && !circleId) return fail(400, { problem: 'Choose which circle the group is.' });
		if (gathering.circle_id && circleId !== gathering.circle_id) {
			const promised = await one(db, "SELECT 1 FROM contribution WHERE gathering_id = ? AND widest = 'group' AND taken_back_at IS NULL", [gathering.id]);
			if (promised) return fail(400, { problem: 'People sent things for this group, and for nobody else. That promise would be broken by another group, so the circle stays as it is.' });
		}
		const wait = text(form, 'wait_until', 10);
		const waitUntil = wait ? dayToTime(wait) : null;
		if (wait && waitUntil === null) return fail(400, { problem: 'Write the day as year, month and day, such as 2027-03-01.' });
		const next = { access, title, wait_until: waitUntil };
		if (gathering.status !== 'draft' && waitBlocks(next)) return fail(400, { problem: waitBlocks(next)! });
		const count = text(form, 'people_count', 9);
		if (count && !/^\d{1,8}$/.test(count)) return fail(400, { problem: 'How many people came is a number, or nothing.' });
		const coverNumber = text(form, 'cover', 40);
		const cover = coverNumber ? await one<{ id: string }>(db, 'SELECT id FROM item WHERE collection_id = ? AND accession = ? COLLATE NOCASE', [gathering.collection_id, coverNumber]) : null;
		if (coverNumber && !cover) return fail(400, { problem: `There is no item ${coverNumber} in this collection.` });

		// Back to review first, so changed words are never public before someone has read them.
		const movedToReview = await reopenFor(db, viewer, 'gathering', gathering);
		await run(
			db,
			`UPDATE gathering SET title = ?, slug = ?, kind = ?, date_text = ?, date_sort = ?, place = ?, series = ?, people_count = ?, summary = ?, body = ?,
				cover_item_id = ?, access = ?, circle_id = ?, wait_until = ?, updated_at = ? WHERE id = ?`,
			[
				title,
				await gatheringSlug(db, gathering.collection_id, text(form, 'slug', 80) || title, gathering.id),
				isGatheringKind(kind) ? kind : gathering.kind,
				date,
				dateSort(date),
				text(form, 'place', 300),
				text(form, 'series', 200),
				count ? Number(count) : null,
				text(form, 'summary', 500),
				text(form, 'body', 60000),
				cover?.id ?? null,
				access,
				circleId,
				waitUntil,
				Date.now(),
				gathering.id
			]
		);
		await record(db, { actor: viewer, action: 'gathering.edited', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { access, wait_until: waitUntil } });
		// The day holds back what is not public yet. It does not take anything down.
		const open =
			waitUntil !== null && waitUntil > Date.now() && waitUntil !== gathering.wait_until
				? ((await one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM gathering_item JOIN item ON item.id = gathering_item.item_id WHERE gathering_item.gathering_id = ? AND item.status = 'published' AND item.record_access = 'public'", [gathering.id]))?.n ?? 0)
				: 0;
		return { saved: true, movedToReview, open };
	},

	note: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const form = await event.request.formData();
		const kind = text(form, 'kind', 20);
		const body = text(form, 'body', 4000);
		if (!isNoteKind(kind)) return fail(400, { problem: 'Choose what kind of note it is.' });
		if (!body) return fail(400, { problem: 'Write the note first.', at: 'notes' });
		const access = text(form, 'access', 20);
		const result = await saveNote(
			event.locals.db,
			viewer,
			gathering,
			{
				kind,
				body,
				topic: text(form, 'topic', 120),
				said_by: text(form, 'said_by', 200),
				access: (['open', 'group', 'stewards'] as NoteAudience[]).find((value) => value === access) ?? usualAudience(kind),
				who: text(form, 'who', 200),
				due_on: text(form, 'due_on', 60),
				outcome: text(form, 'outcome', 4000),
				settled: form.get('settled') === 'on'
			},
			text(form, 'id', 40)
		);
		if ('problem' in result) return fail(400, { problem: result.problem, at: 'notes' });
		return { noted: true, waiting: result.waiting, at: 'notes' };
	},
	removeNote: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		await removeNote(event.locals.db, viewer, gathering, text(await event.request.formData(), 'id', 40));
		return { noted: true, at: 'notes' };
	},
	approveNote: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const form = await event.request.formData();
		const problem = await approveNote(event.locals.db, viewer, gathering, text(form, 'id', 40), Number(text(form, 'seen', 20)));
		return problem ? fail(400, { problem, at: 'notes' }) : { noted: true, at: 'notes' };
	},

	items: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const numbers = text(await event.request.formData(), 'numbers', 4000).split(/[\s,;]+/);
		const result = await addItems(event.locals.db, viewer, gathering, numbers);
		if (!result.added) return fail(400, { problem: 'There is no item with that number in this collection.', at: 'items' });
		return { itemsAdded: result, at: 'items' };
	},
	moveItem: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const form = await event.request.formData();
		await moveItem(event.locals.db, viewer, gathering, text(form, 'item', 40), form.get('step') === '-1' ? -1 : 1);
		return { at: 'items' };
	},
	removeItem: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const problem = await removeItem(event.locals.db, viewer, gathering, text(await event.request.formData(), 'item', 40));
		return problem ? fail(400, { problem, at: 'items' }) : { at: 'items' };
	},

	link: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const db = event.locals.db;
		const form = await event.request.formData();
		const days = Math.min(60, Math.max(1, Math.round(Number(text(form, 'days', 4))) || LINK_DAYS));
		const token = randomToken();
		const id = newId();
		const now = Date.now();
		await run(db, 'INSERT INTO gathering_link (id, gathering_id, token_hash, words, allow_files, ends_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
			id,
			gathering.id,
			await sha256Hex(token),
			text(form, 'words', 1000),
			form.get('allow_files') === 'on' ? 1 : 0,
			now + days * 86400000,
			viewer.memberId,
			now
		]);
		await record(db, { actor: viewer, action: 'gathering.link_made', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { link: id, days } });
		const address = `${event.url.origin}/take-part/${token}`;
		return { link: { address, qr: qrPath(address), ends_at: now + days * 86400000 }, at: 'ask' };
	},
	endLink: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const id = text(await event.request.formData(), 'id', 40);
		await run(event.locals.db, 'UPDATE gathering_link SET revoked_at = ? WHERE id = ? AND gathering_id = ? AND revoked_at IS NULL', [Date.now(), id, gathering.id]);
		await record(event.locals.db, { actor: viewer, action: 'gathering.link_ended', targetType: 'gathering', targetId: gathering.id, collectionId: gathering.collection_id, detail: { link: id } });
		return { at: 'ask' };
	},

	keep: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const form = await event.request.formData();
		const contribution = await contributionIn(event.locals.db, gathering, form);
		if (!contribution) return fail(400, { problem: 'Somebody has dealt with this already.', at: 'sent' });
		const audience = text(form, 'audience', 20);
		if (!isWidest(audience)) return fail(400, { problem: 'Choose who may see it.', at: contribution.id });
		const result = await keepContribution(event.locals.db, viewer, gathering, contribution, audience, answersIn(form));
		if (!result.ok) return fail(400, { problem: result.reason, at: contribution.id });
		return { kept: true, waiting: result.waiting > 0, at: 'sent' };
	},
	decline: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const contribution = await contributionIn(event.locals.db, gathering, await event.request.formData());
		if (!contribution) return fail(400, { problem: 'Somebody has dealt with this already.', at: 'sent' });
		const problem = await declineContribution(event.locals.env, viewer, gathering, contribution);
		return problem ? fail(400, { problem, at: contribution.id }) : { declined: true, at: 'sent' };
	},

	submit: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		if (gathering.status !== 'draft') return fail(400, { problem: 'This page is not a draft.', at: 'publish' });
		if (!answersIn(await event.request.formData())) return fail(400, { problem: 'Answer all four questions first.', at: 'publish' });
		const blocked = waitBlocks(gathering);
		if (blocked) return fail(400, { problem: blocked, at: 'publish' });
		await submitFor(event.locals.db, viewer, 'gathering', gathering);
		return { saved: true };
	},
	approve: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		const seen = seenRevision(await event.request.formData());
		const blocked = waitBlocks(gathering);
		if (blocked) return fail(400, { problem: blocked, at: 'publish' });
		const result = await approveFor(event.locals.db, viewer, 'gathering', gathering, seen);
		return result.ok ? { saved: true } : fail(400, { problem: result.reason, at: 'publish' });
	},
	unpublish: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		await unpublishFor(event.locals.db, viewer, 'gathering', gathering);
		return { saved: true };
	},
	remove: async (event) => {
		const { viewer, gathering } = await loadGathering(event);
		if (!hasRecentConfirmation(event)) return fail(403, { problem: 'Please confirm with your passkey.', at: 'publish' });
		const problem = await deleteGathering(event.locals.env, viewer, gathering);
		if (problem) return fail(400, { problem, at: 'publish' });
		redirect(303, '/desk/gatherings');
	}
};
