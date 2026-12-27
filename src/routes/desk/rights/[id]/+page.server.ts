import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { one, run } from '#lib/server/db.ts';
import { record } from '#lib/server/audit.ts';
import { requireMember, text } from '#lib/server/guards.ts';
import { attachLetter, coverItems, itemsUnder, loadPermission, savePermission } from '#lib/server/rights.ts';
import { isPermissionState, permissionLetter, permissionOpen } from '#lib/shared/basis.ts';
import { throughDay, timeToDay } from '#lib/shared/gatherings.ts';
import type { Actions, PageServerLoad } from './$types';

async function managed(event: RequestEvent) {
	const viewer = requireMember(event);
	return { viewer, permission: await loadPermission(event.locals.db, viewer, event.params.id!) };
}
const day = (form: FormData, key: string) => (/^\d{4}-\d{2}-\d{2}$/.test(text(form, key, 10)) ? text(form, key, 10) : '');

export const load: PageServerLoad = async (event) => {
	const { viewer, permission } = await managed(event);
	const [items, collection] = await Promise.all([
		itemsUnder(event.locals.db, permission.id),
		one<{ title: string }>(event.locals.db, 'SELECT title FROM collection WHERE id = ?', [permission.collection_id])
	]);
	return {
		permission: { ...permission, ends_on: timeToDay(permission.ends_at) },
		open: permissionOpen(permission),
		items,
		letter: permissionLetter({
			owner: permission.owner,
			archive: event.locals.site.name,
			collection: collection?.title ?? event.locals.site.name,
			address: event.url.origin,
			titles: items.slice(0, 40).map((item) => `${item.title} (${item.accession})`),
			from: viewer.name ?? ''
		})
	};
};

export const actions: Actions = {
	save: async (event) => {
		const { viewer, permission } = await managed(event);
		const form = await event.request.formData();
		const owner = text(form, 'owner', 300);
		const state = text(form, 'state', 10);
		if (!owner) return fail(400, { problem: 'Write who the owner is.' });
		if (!isPermissionState(state)) return fail(400, { problem: 'Choose what they said.' });
		const result = await savePermission(event.locals.db, viewer, permission, {
			owner,
			state,
			contact: text(form, 'contact', 1000),
			covers: text(form, 'covers', 4000),
			asked_on: day(form, 'asked_on'),
			answered_on: day(form, 'answered_on'),
			ends_at: throughDay(text(form, 'ends_on', 10)),
			credit_line: text(form, 'credit_line', 500),
			notes: text(form, 'notes', 4000)
		});
		return { saved: true, ...result };
	},
	letter: async (event) => {
		const { viewer, permission } = await managed(event);
		const form = await event.request.formData();
		await attachLetter(event.locals.db, viewer, permission, text(form, 'sha256', 64), text(form, 'name', 300) || 'letter');
		return { saved: true };
	},
	cover: async (event) => {
		const { viewer, permission } = await managed(event);
		const numbers = text(await event.request.formData(), 'numbers', 10000).split(/[\s,;]+/);
		if (!numbers.some(Boolean)) return fail(400, { problem: 'Type the number of an item, such as APX-0012.' });
		return { cover: await coverItems(event.locals.db, viewer, permission, numbers) };
	},
	/** Only while nothing depends on it. An answer that opened something stays on record. */
	remove: async (event) => {
		const { viewer, permission } = await managed(event);
		if ((await itemsUnder(event.locals.db, permission.id)).length) return fail(400, { problem: 'Items still depend on this. Give them another reason first.' });
		await run(event.locals.db, 'DELETE FROM permission WHERE id = ?', [permission.id]);
		await record(event.locals.db, { actor: viewer, action: 'permission.removed', targetType: 'permission', targetId: permission.id, collectionId: permission.collection_id });
		redirect(303, '/desk/rights');
	}
};
