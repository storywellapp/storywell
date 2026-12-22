import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { isTermUri } from '#lib/server/terms.ts';
import { normalizeName, phonetic } from '#lib/shared/names.ts';
import { requireFeature } from '#lib/server/features.ts';
import { approveFor, reopenFor, secondReviewOn, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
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
	revision: number;
	/** Their entry at the Library of Congress, if a steward chose one. */
	uri: string;
}

async function loadPerson(event: RequestEvent) {
	const person = await one<PersonRow>(event.locals.db, 'SELECT * FROM person WHERE id = ?', [event.params.id!]);
	if (!person) error(404, 'We could not find that.');
	await requireFeature(event.locals.db, person.collection_id, 'names');
	return { person, viewer: requireSteward(event, person.collection_id) };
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
	return { person, spellings, mentions, circles, secondReview: await secondReviewOn(db, person.collection_id), isSubmitter: person.submitted_by === viewer.memberId };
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
		// Marking someone as living closes their page right away. Anything else goes back for review before it is written.
		if (!living) await reopenFor(event.locals.db, viewer, 'person', person);
		await run(
			event.locals.db,
			`UPDATE person SET name = ?, uri = ?, born = ?, died = ?, summary = ?, living = ?, access = ?, circle_id = ?,
				status = CASE WHEN ? = 1 THEN 'draft' ELSE status END, updated_at = ? WHERE id = ?`,
			[
				name,
				form.has('uri') ? (isTermUri(text(form, 'uri', 200)) ? text(form, 'uri', 200) : '') : person.uri,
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
		await record(event.locals.db, { actor: viewer, action: 'person.edited', targetType: 'person', targetId: person.id, collectionId: person.collection_id });
		return { saved: true };
	},
	publish: async (event) => {
		const { person, viewer } = await loadPerson(event);
		const db = event.locals.db;
		if (person.living) return fail(400, { problem: 'Living people are not published.' });
		if (person.status === 'published' || person.status === 'review') {
			await unpublishFor(db, viewer, 'person', person);
			return { saved: true };
		}
		if (person.access === 'stewards') return fail(400, { problem: 'Choose who can see this person first.' });
		await submitFor(db, viewer, 'person', person);
		return { saved: true };
	},
	approve: async (event) => {
		const { person, viewer } = await loadPerson(event);
		if (person.living) return fail(400, { problem: 'Living people are not published.' });
		const result = await approveFor(event.locals.db, viewer, 'person', person, seenRevision(await event.request.formData()));
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},
	addSpelling: async (event) => {
		const { person, viewer } = await loadPerson(event);
		const form = await event.request.formData();
		const name = text(form, 'spelling', 200);
		if (!name) return fail(400, { problem: 'Enter a spelling.' });
		await reopenFor(event.locals.db, viewer, 'person', person);
		await run(event.locals.db, 'INSERT INTO person_name (id, person_id, name, normalized, phonetic) VALUES (?, ?, ?, ?, ?)', [
			newId(),
			person.id,
			name,
			normalizeName(name),
			phonetic(name)
		]);
		return { saved: true };
	},
	removeSpelling: async (event) => {
		const { person, viewer } = await loadPerson(event);
		const form = await event.request.formData();
		await reopenFor(event.locals.db, viewer, 'person', person);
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
		await reopenFor(event.locals.db, viewer, 'person', person);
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
		await record(event.locals.db, { actor: viewer, action: 'person.mention_added', targetType: 'person', targetId: person.id, collectionId: person.collection_id });
		return { saved: true };
	},
	removeMention: async (event) => {
		const { person, viewer } = await loadPerson(event);
		const form = await event.request.formData();
		await reopenFor(event.locals.db, viewer, 'person', person);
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
