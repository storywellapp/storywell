import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { one } from './db.ts';
import {
	addFields,
	agreeToShow,
	fieldsOf,
	moveField,
	removeField,
	saveField,
	type FieldResult,
	type FieldRow
} from './fields.ts';
import { hasRecentConfirmation, requireSteward, text } from './guards.ts';
import { seenRevision } from './review.ts';
import type { CollectionRow } from './collections.ts';
import { STANDARD_FIELDS } from '../shared/standard-fields.ts';
import { startingPoint } from '../shared/starting-points.ts';

/** The form actions in Settings for an organization's own fields. Every one needs a steward of that collection. */

async function loadField(event: RequestEvent, form: FormData) {
	const field = await one<FieldRow>(event.locals.db, 'SELECT * FROM field WHERE id = ?', [text(form, 'field', 40)]);
	if (!field) error(404, 'We could not find that.');
	return { field, viewer: requireSteward(event, field.collection_id) };
}

const answer = (result: FieldResult) =>
	result.ok ? { saved: !result.asked, asked: result.asked === true, at: 'fields' } : fail(400, { problem: result.reason, at: 'fields' });

export const fieldActions = {
	addField: async (event: RequestEvent) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const label = text(form, 'label', 60);
		if (!label) return fail(400, { problem: 'A field needs a name.', at: 'fields' });
		return answer(await addFields(event.locals.db, viewer, id, [{ label, help: text(form, 'help', 200), shown: form.get('shown') === '1' }]));
	},
	suggestedFields: async (event: RequestEvent) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const db = event.locals.db;
		const collection = await one<CollectionRow>(db, 'SELECT kind FROM collection WHERE id = ?', [id]);
		const chosen = form.getAll('suggest').map(String);
		const taken = (await fieldsOf(db, id)).flatMap((field) => [field.key, field.standard]);
		const wanted = startingPoint(collection?.kind).fields.filter((field) => chosen.includes(field.key) && !taken.includes(field.key));
		if (wanted.length === 0) return fail(400, { problem: 'Tick at least one field to add.', at: 'fields' });
		return answer(await addFields(db, viewer, id, wanted));
	},
	standardFields: async (event: RequestEvent) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const chosen = form.getAll('standard').map(String);
		// Each one starts as private or as open as the library says. Showing a private one later follows the usual rule.
		const wanted = STANDARD_FIELDS.filter((field) => chosen.includes(field.key)).map(({ key, label, help, shown }) => ({ key, label, help, shown, standard: key }));
		if (wanted.length === 0) return fail(400, { problem: 'Tick at least one field to add.', at: 'fields' });
		return answer(await addFields(event.locals.db, viewer, id, wanted));
	},
	saveField: async (event: RequestEvent) => {
		const form = await event.request.formData();
		const { field, viewer } = await loadField(event, form);
		return answer(
			await saveField(event.locals.db, viewer, field, {
				label: text(form, 'label', 60),
				help: text(form, 'help', 200),
				shown: form.get('shown') === '1'
			})
		);
	},
	moveField: async (event: RequestEvent) => {
		const form = await event.request.formData();
		const { field, viewer } = await loadField(event, form);
		await moveField(event.locals.db, viewer, field, form.get('by') === 'up' ? -1 : 1);
		return { saved: true, at: 'fields' };
	},
	agreeField: async (event: RequestEvent) => {
		const form = await event.request.formData();
		const { field, viewer } = await loadField(event, form);
		return answer(await agreeToShow(event.locals.db, viewer, field, seenRevision(form)));
	},
	removeField: async (event: RequestEvent) => {
		const form = await event.request.formData();
		const { field, viewer } = await loadField(event, form);
		const used = await one(event.locals.db, 'SELECT 1 FROM item_field WHERE field_id = ? LIMIT 1', [field.id]);
		// Words written on items would be lost for good.
		if (used && !hasRecentConfirmation(event)) return fail(403, { needsConfirm: true, problem: 'Please confirm with your passkey.', at: 'fields' });
		await removeField(event.locals.db, viewer, field);
		return { saved: true, at: 'fields' };
	}
};
