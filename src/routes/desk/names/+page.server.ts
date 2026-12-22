import { error, fail, redirect } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { normalizeName, phonetic } from '#lib/shared/names.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	await requireFeature(locals.db, active.id, 'names');
	const people = await all<{ id: string; name: string; status: string; living: number; access: string; mentions: number }>(
		locals.db,
		`SELECT person.id, person.name, person.status, person.living, person.access,
			(SELECT COUNT(*) FROM mention WHERE mention.person_id = person.id) AS mentions
		 FROM person WHERE collection_id = ? ORDER BY name COLLATE NOCASE LIMIT 1000`,
		[active.id]
	);
	return { people };
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		const collectionId = text(form, 'collection', 40);
		const viewer = requireSteward(event, collectionId);
		await requireFeature(event.locals.db, collectionId, 'names');
		const name = text(form, 'name', 200);
		if (!name) return fail(400, { problem: 'Enter a name.' });
		const id = newId();
		const now = Date.now();
		await event.locals.db.batch([
			event.locals.db
				.prepare('INSERT INTO person (id, collection_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
				.bind(id, collectionId, name, now, now),
			event.locals.db
				.prepare('INSERT INTO person_name (id, person_id, name, normalized, phonetic) VALUES (?, ?, ?, ?, ?)')
				.bind(newId(), id, name, normalizeName(name), phonetic(name))
		]);
		await record(event.locals.db, { actor: viewer, action: 'person.created', targetType: 'person', targetId: id, collectionId });
		redirect(303, `/desk/names/${id}`);
	}
};

