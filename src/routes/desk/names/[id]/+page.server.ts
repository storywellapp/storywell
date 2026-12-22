import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { normalizeName, phonetic } from '#lib/shared/names.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

interface PersonRow {
	id: string;
	collection_id: string;
	name: string;
	born: string;
	died: string;
	summary: string;
	living: number;
	access: string;
	circle_id: string | null;
	status: string;
	submitted_by: string | null;
}

async function loadPerson(event: RequestEvent) {
	const person = await one<PersonRow>(event.locals.db, 'SELECT * FROM person WHERE id = ?', [event.params.id!]);
	if (!person) error(404, 'We could not find that.');
	await requireFeature(event.locals.db, person.collection_id, 'names');
	return { person, viewer: requireSteward(event, person.collection_id) };
}

async function secondReview(db: D1Database, person: PersonRow) {
	const collection = await one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [person.collection_id]);
	return collection?.second_review === 1;
}

/** New words on a published person take a second steward, like publishing them did. */
async function reopen(db: D1Database, person: PersonRow, memberId: string | null) {
	if (person.status !== 'published' || !(await secondReview(db, person))) return;
	await run(db, "UPDATE person SET status = 'review', submitted_by = ?, updated_at = ? WHERE id = ?", [memberId, Date.now(), person.id]);
}

export const load: PageServerLoad = async (event) => {
	const { person, viewer } = await loadPerson(event);
	const db = event.locals.db;
	const [spellings, mentions, circles] = await Promise.all([
		all<{ id: string; name: string }>(db, 'SELECT id, name FROM person_name WHERE person_id = ? ORDER BY name', [person.id]),
		all<{ id: string; accession: string; title: string; page: number | null; as_written: string; reading: string; note: string }>(
			db,
			`SELECT mention.id, item.accession, item.title, mention.page, mention.as_written, mention.reading, mention.note
			 FROM mention JOIN item ON item.id = mention.item_id WHERE mention.person_id = ?`,
			[person.id]
		),
		all<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [person.collection_id])
	]);
	return { person, spellings, mentions, circles, secondReview: await secondReview(db, person), isSubmitter: person.submitted_by === viewer.memberId };
};

export const actions: Actions = {
	save: async (event) => {
		const { person, viewer } = await loadPerson(event);
		const form = await event.request.formData();
		const name = text(form, 'name', 200);
		if (!name) return fail(400, { problem: 'A person needs a name.' });
		const living = form.get('living') === 'on';
		const access = text(form, 'access', 20);
		const circle = text(form, 'circle', 40);
		if (circle && !(await one(event.locals.db, 'SELECT 1 FROM circle WHERE id = ? AND collection_id = ?', [circle, person.collection_id]))) {
			return fail(400, { problem: 'Choose a circle from this collection.' });
		}
		// Marking someone as living closes their page right away.
		await run(
			event.locals.db,
			`UPDATE person SET name = ?, born = ?, died = ?, summary = ?, living = ?, access = ?, circle_id = ?,
				status = CASE WHEN ? = 1 THEN 'draft' ELSE status END, updated_at = ? WHERE id = ?`,
			[
				name,
				text(form, 'born', 60),
				text(form, 'died', 60),
				text(form, 'summary', 1000),
				living ? 1 : 0,
				['public', 'circle', 'stewards'].includes(access) ? access : 'stewards',
				circle || null,
				living ? 1 : 0,
				Date.now(),
				person.id
			]
		);
		if (!living) await reopen(event.locals.db, person, viewer.memberId);
		await record(event.locals.db, { actor: viewer, action: 'person.edited', targetType: 'person', targetId: person.id, collectionId: person.collection_id });
		return { saved: true };
	},
	publish: async (event) => {
		const { person, viewer } = await loadPerson(event);
		const db = event.locals.db;
		if (person.living) return fail(400, { problem: 'Living people are not published.' });
		if (person.status === 'published' || person.status === 'review') {
			await run(db, "UPDATE person SET status = 'draft', updated_at = ? WHERE id = ?", [Date.now(), person.id]);
			await record(db, { actor: viewer, action: 'person.unpublished', targetType: 'person', targetId: person.id, collectionId: person.collection_id });
			return { saved: true };
		}
		if (person.access === 'stewards') return fail(400, { problem: 'Choose who can see this person first.' });
		const status = (await secondReview(db, person)) ? 'review' : 'published';
		await run(db, 'UPDATE person SET status = ?, submitted_by = ?, updated_at = ? WHERE id = ?', [status, viewer.memberId, Date.now(), person.id]);
		await record(db, { actor: viewer, action: `person.${status === 'review' ? 'submitted' : 'published'}`, targetType: 'person', targetId: person.id, collectionId: person.collection_id });
		return { saved: true };
	},
	approve: async (event) => {
		const { person, viewer } = await loadPerson(event);
		if (person.status !== 'review') return fail(400, { problem: 'This person is not waiting for review.' });
		if (person.living) return fail(400, { problem: 'Living people are not published.' });
		if (person.submitted_by === viewer.memberId) return fail(403, { problem: 'A second steward needs to approve this.' });
		await run(event.locals.db, "UPDATE person SET status = 'published', updated_at = ? WHERE id = ?", [Date.now(), person.id]);
		await record(event.locals.db, { actor: viewer, action: 'person.published', targetType: 'person', targetId: person.id, collectionId: person.collection_id });
		return { saved: true };
	},
	addSpelling: async (event) => {
		const { person, viewer } = await loadPerson(event);
		const form = await event.request.formData();
		const name = text(form, 'spelling', 200);
		if (!name) return fail(400, { problem: 'Enter a spelling.' });
		await run(event.locals.db, 'INSERT INTO person_name (id, person_id, name, normalized, phonetic) VALUES (?, ?, ?, ?, ?)', [
			newId(),
			person.id,
			name,
			normalizeName(name),
			phonetic(name)
		]);
		await reopen(event.locals.db, person, viewer.memberId);
		return { saved: true };
	},
	removeSpelling: async (event) => {
		const { person } = await loadPerson(event);
		const form = await event.request.formData();
		await run(event.locals.db, 'DELETE FROM person_name WHERE id = ? AND person_id = ?', [text(form, 'id', 40), person.id]);
		return { saved: true };
	},
	addMention: async (event) => {
		const { person, viewer } = await loadPerson(event);
		const form = await event.request.formData();
		const item = await one<{ id: string }>(event.locals.db, 'SELECT id FROM item WHERE accession = ? AND collection_id = ?', [
			text(form, 'accession', 40).toUpperCase(),
			person.collection_id
		]);
		if (!item) return fail(400, { problem: 'No item in this collection has that number.' });
		const page = Number(text(form, 'page', 8));
		await run(
			event.locals.db,
			'INSERT INTO mention (id, person_id, item_id, page, as_written, reading, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
			[
				newId(),
				person.id,
				item.id,
				Number.isInteger(page) && page > 0 ? page : null,
				text(form, 'as_written', 200),
				form.get('uncertain') === 'on' ? 'uncertain' : 'clear',
				text(form, 'note', 500)
			]
		);
		await reopen(event.locals.db, person, viewer.memberId);
		await record(event.locals.db, { actor: viewer, action: 'person.mention_added', targetType: 'person', targetId: person.id, collectionId: person.collection_id });
		return { saved: true };
	},
	removeMention: async (event) => {
		const { person } = await loadPerson(event);
		const form = await event.request.formData();
		await run(event.locals.db, 'DELETE FROM mention WHERE id = ? AND person_id = ?', [text(form, 'id', 40), person.id]);
		return { saved: true };
	},
	remove: async (event) => {
		const { person, viewer } = await loadPerson(event);
		await run(event.locals.db, 'DELETE FROM person WHERE id = ?', [person.id]);
		await record(event.locals.db, { actor: viewer, action: 'person.deleted', targetType: 'person', targetId: person.id, collectionId: person.collection_id });
		redirect(303, '/desk/names');
	}
};
