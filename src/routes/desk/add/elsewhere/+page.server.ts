import { error, fail, redirect } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { run } from '#lib/server/db.ts';
import { lookElsewhere, PLACES_READ, type Found } from '#lib/server/elsewhere.ts';
import { limitStrict, requireContributor, text } from '#lib/server/guards.ts';
import { createItem } from '#lib/server/items.ts';
import { dateSort } from '#lib/shared/dates.ts';
import { isKind, isRights } from '#lib/shared/vocab.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
	const { active, canAdd } = await parent();
	if (!active || !canAdd) error(404, 'We could not find that.');
	return { places: PLACES_READ };
};

function typed(form: FormData): Found {
	const rights = text(form, 'rights', 20);
	const kind = text(form, 'kind', 40);
	return {
		title: text(form, 'title', 300),
		creator: text(form, 'creator', 300),
		date_text: text(form, 'date_text', 120),
		place: text(form, 'place', 300),
		summary: text(form, 'summary', 500),
		publisher: text(form, 'publisher', 300),
		kind: isKind(kind) ? kind : 'document',
		source: text(form, 'source', 500),
		source_url: text(form, 'source_url', 800),
		rights: isRights(rights) ? rights : 'CNE',
		rights_note: text(form, 'rights_note', 1000)
	};
}

export const actions: Actions = {
	/** The only moment this archive asks another place about something, and only because somebody pressed the button. */
	look: async (event) => {
		const form = await event.request.formData();
		requireContributor(event, text(form, 'collection', 40));
		await limitStrict(event, 'elsewhere');
		const address = text(form, 'address', 800);
		const looked = await lookElsewhere(address);
		return 'found' in looked ? { found: { ...looked.found, rights: isRights(looked.found.rights) ? looked.found.rights : 'CNE' }, from: looked.from } : fail(400, { lookProblem: looked.problem, address });
	},
	save: async (event) => {
		const form = await event.request.formData();
		const collection = text(form, 'collection', 40);
		const viewer = requireContributor(event, collection);
		const found = typed(form);
		if (!found.title || !found.source) return fail(400, { found, problem: 'Say what it is and who keeps it.' });
		if (found.source_url && !/^https?:\/\/\S+$/i.test(found.source_url)) return fail(400, { found, problem: 'The address starts with https://' });
		const db = event.locals.db;
		const now = Date.now();
		const { id, accession } = await createItem(db, {
			collectionId: collection,
			createdBy: viewer.memberId,
			fields: { ...found, date_sort: dateSort(found.date_text), basis: 'elsewhere', source_seen_at: found.source_url ? now : null }
		});
		await run(db, "UPDATE item SET file_access = 'none' WHERE id = ?", [id]);
		await record(db, { actor: viewer, action: 'item.created', targetType: 'item', targetId: id, collectionId: collection, detail: { accession, elsewhere: true } });
		redirect(303, `/desk/items/${id}`);
	}
};
