import { fail, type RequestEvent } from '@sveltejs/kit';
import type { Viewer } from '#lib/server/access.ts';
import { createInvite } from '#lib/server/auth.ts';
import { record } from '#lib/server/audit.ts';
import { createCollectionStatements, slugify, type CollectionRow } from '#lib/server/collections.ts';
import { all, newId, one, run, sha256Hex } from '#lib/server/db.ts';
import { showElsewhere } from '#lib/server/embed.ts';
import { requireOwner, requireSteward, text } from '#lib/server/guards.ts';
import { saveSetting } from '#lib/server/site.ts';
import { knownTimeZone } from '#lib/shared/dates.ts';
import { fieldActions } from '#lib/server/field-actions.ts';
import { fieldsForSettings } from '#lib/server/fields.ts';
import { FEATURES, readFeatures } from '#lib/shared/features.ts';
import { languageCode } from '#lib/shared/import.ts';
import { isStartingKey, startingPoint, unfilledBlank } from '#lib/shared/starting-points.ts';
import { version } from '../../../../package.json';
import type { Actions, PageServerLoad } from './$types';

/** Example text is there to be changed. It is never saved with its blanks still in it. */
function stillAnExample(form: FormData, boxes: [string, string][]) {
	for (const [key, label] of boxes) {
		const blank = unfilledBlank(text(form, key, 8000));
		if (blank) return `“${label}” still has part of the example in it: ${blank}. Put your own words there, then save.`;
	}
	return null;
}

export const load: PageServerLoad = async ({ parent, locals }) => {
	const { active, isSteward } = await parent();
	const [collection, agreement] =
		active && isSteward
			? await Promise.all([
					one<CollectionRow>(locals.db, 'SELECT * FROM collection WHERE id = ?', [active.id]),
					one<{ version: number; body: string }>(
						locals.db,
						'SELECT version, body FROM agreement WHERE collection_id = ? ORDER BY version DESC LIMIT 1',
						[active.id]
					)
				])
			: [null, null];
	// A collection with no steward can only be reached by inviting one.
	const orphans = locals.viewer.isOwner
		? await all<{ id: string; title: string }>(
				locals.db,
				`SELECT id, title FROM collection WHERE NOT EXISTS
				 (SELECT 1 FROM collection_role WHERE collection_role.collection_id = collection.id AND role = 'steward')
				 AND NOT EXISTS (SELECT 1 FROM restore WHERE restore.collection_id = collection.id AND finished_at IS NULL) ORDER BY title`
			)
		: [];
	return {
		version,
		collection,
		agreement,
		orphans,
		fields: collection ? await fieldsForSettings(locals.db, locals.viewer, collection.id) : [],
		timeZones: locals.viewer.isOwner ? [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone'), locals.site.timeZone])].filter(Boolean).map((name) => [name, name.replaceAll('_', ' ')]) : []
	};
};

async function stewardInvite(event: RequestEvent, viewer: Viewer, collectionId: string, title: string) {
	const { token, id } = await createInvite(event.locals.db, {
		kind: 'join',
		label: `You are invited to be a steward of ${title}.`,
		grants: { roles: [{ collectionId, role: 'steward' }] },
		collectionId,
		createdBy: viewer.memberId,
		days: 14
	});
	await record(event.locals.db, { actor: viewer, action: 'invite.created', targetType: 'invite', targetId: id, collectionId, detail: { role: 'steward' } });
	return { link: `${event.url.origin}/join/${token}` };
}

export const actions: Actions = {
	collection: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const title = text(form, 'title', 160);
		if (!title) return fail(400, { problem: 'A collection needs a title.' });
		const example = stillAnExample(form, [['statement', 'What this collection is']]);
		if (example) return fail(400, { problem: example, at: 'collection', typed: { statement: text(form, 'statement', 8000) } });
		const db = event.locals.db;
		const before = await one<CollectionRow>(db, 'SELECT second_review, features, usual_language FROM collection WHERE id = ?', [id]);
		const secondReview = form.get('second_review') === 'on' ? 1 : 0;
		// A browser sends nothing for an empty box, so the form says that it had the boxes at all.
		const parts = readFeatures(before?.features);
		const wanted = form.has('parts') ? Object.fromEntries(FEATURES.map((key) => [key, form.get(key) === 'on'])) : parts;
		const switched = FEATURES.filter((key) => wanted[key] !== parts[key]);
		const features = JSON.stringify(wanted);
		await run(
			db,
			'UPDATE collection SET title = ?, summary = ?, statement = ?, language_note = ?, listed = ?, second_review = ?, features = ?, usual_language = ? WHERE id = ?',
			[
				title,
				text(form, 'summary', 400),
				text(form, 'statement', 8000),
				text(form, 'language_note', 4000),
				form.get('listed') === 'on' ? 1 : 0,
				secondReview,
				features,
				form.has('usual_language') ? languageCode(text(form, 'usual_language', 20)) : (before?.usual_language ?? ''),
				id
			]
		);
		await record(db, {
			actor: viewer,
			action: 'collection.edited',
			collectionId: id,
			// Turning off second review is the kind of change people should be able to find.
			detail: {
				...(before?.second_review !== secondReview ? { second_review: secondReview } : {}),
				...(switched.length ? { parts: Object.fromEntries(switched.map((key) => [key, wanted[key] ? 'on' : 'off'])) } : {})
			}
		});
		return { saved: true };
	},
	starting: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const kind = text(form, 'kind', 20);
		if (!isStartingKey(kind)) return fail(400, { problem: 'Choose what you are keeping.' });
		const withParts = form.get('usual_parts') === 'on';
		if (withParts) {
			await run(event.locals.db, 'UPDATE collection SET kind = ?, features = ?, guide_dismissed = 0 WHERE id = ?', [
				kind,
				JSON.stringify(startingPoint(kind).features),
				id
			]);
		} else {
			await run(event.locals.db, 'UPDATE collection SET kind = ?, guide_dismissed = 0 WHERE id = ?', [kind, id]);
		}
		await record(event.locals.db, { actor: viewer, action: 'collection.starting_point_changed', collectionId: id, detail: { kind, usual_parts: withParts } });
		return { saved: true };
	},
	...fieldActions,
	transcripts: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const on = form.get('machine_transcripts') === 'on' ? 1 : 0;
		const { meta } = await run(event.locals.db, 'UPDATE collection SET machine_transcripts = ? WHERE id = ? AND machine_transcripts <> ?', [on, id, on]);
		if (meta?.changes) {
			await record(event.locals.db, { actor: viewer, action: on ? 'collection.software_drafts_turned_on' : 'collection.software_drafts_turned_off', collectionId: id });
		}
		return { saved: true };
	},
	charter: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const example = stillAnExample(form, [
			['answers_to', 'Who the stewards answer to'],
			['collects', 'What we collect'],
			['declines', 'What we do not collect'],
			['decides', 'How we decide']
		]);
		if (example) {
			const typed = Object.fromEntries(['answers_to', 'collects', 'declines', 'decides'].map((key) => [key, text(form, key, 4000)]));
			return fail(400, { problem: example, at: 'charter', typed });
		}
		await run(event.locals.db, 'UPDATE collection SET answers_to = ?, collects = ?, declines = ?, decides = ? WHERE id = ?', [
			text(form, 'answers_to', 2000),
			text(form, 'collects', 2000),
			text(form, 'declines', 2000),
			text(form, 'decides', 4000),
			id
		]);
		await record(event.locals.db, { actor: viewer, action: 'collection.charter_edited', collectionId: id });
		return { saved: true };
	},
	using: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		await run(event.locals.db, 'UPDATE collection SET use_words = ?, legal_contact = ? WHERE id = ?', [text(form, 'use_words', 4000), text(form, 'legal_contact', 1000), id]);
		await record(event.locals.db, { actor: viewer, action: 'collection.using_edited', collectionId: id });
		return { saved: true };
	},
	safer: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const on = form.get('clean_files') === 'on' ? 1 : 0;
		await run(event.locals.db, 'UPDATE collection SET clean_files = ? WHERE id = ?', [on, id]);
		await record(event.locals.db, { actor: viewer, action: on ? 'collection.clean_files_on' : 'collection.clean_files_off', collectionId: id });
		return { saved: true };
	},
	showElsewhere,
	showGuide: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		requireSteward(event, id);
		await run(event.locals.db, 'UPDATE collection SET guide_dismissed = 0 WHERE id = ?', [id]);
		return { saved: true };
	},
	agreement: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		const viewer = requireSteward(event, id);
		const body = text(form, 'body', 12000);
		if (!body) return fail(400, { problem: 'The agreement cannot be empty.' });
		const db = event.locals.db;
		const latest = await one<{ version: number }>(db, 'SELECT MAX(version) AS version FROM agreement WHERE collection_id = ?', [id]);
		const version = (latest?.version ?? 0) + 1;
		// Old versions are kept, because past deposits were made under them.
		await run(db, 'INSERT INTO agreement (id, collection_id, version, body, body_hash, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
			newId(),
			id,
			version,
			body,
			await sha256Hex(body),
			viewer.memberId,
			Date.now()
		]);
		await record(event.locals.db, { actor: viewer, action: 'agreement.updated', collectionId: id, detail: { version } });
		return { saved: true };
	},
	site: async (event) => {
		const viewer = requireOwner(event);
		const form = await event.request.formData();
		const db = event.locals.db;
		const name = text(form, 'name', 120);
		if (!name) return fail(400, { problem: 'The archive needs a name.' });
		await saveSetting(db, 'name', name);
		await saveSetting(db, 'tagline', text(form, 'tagline', 300));
		await saveSetting(db, 'contact', text(form, 'contact', 200));
		await saveSetting(db, 'ai_crawlers', form.get('ai_crawlers') === 'on' ? '1' : '0');
		const timeZone = knownTimeZone(text(form, 'time_zone', 60));
		if (timeZone) await saveSetting(db, 'time_zone', timeZone);
		await record(db, { actor: viewer, action: 'archive.settings_changed' });
		return { saved: true };
	},
	newCollection: async (event) => {
		const viewer = requireOwner(event);
		const form = await event.request.formData();
		const title = text(form, 'title', 160);
		if (!title) return fail(400, { problem: 'Name the collection.' });
		const db = event.locals.db;
		if (await one(db, 'SELECT 1 FROM collection WHERE slug = ?', [slugify(title)])) {
			return fail(400, { problem: 'There is already a collection with that name.' });
		}
		const prefix = text(form, 'prefix', 6).toUpperCase().replace(/[^A-Z0-9]/g, '');
		const selfSteward = form.get('self_steward') === 'on';
		const start = startingPoint(text(form, 'kind', 20));
		const review = text(form, 'review', 5);
		try {
			const { id, kind, alone, statements } = await createCollectionStatements(db, {
				title,
				prefix,
				stewardId: selfSteward ? viewer.memberId : null,
				createdBy: viewer.memberId,
				kind: start.key,
				secondReview: review !== 'one'
			});
			await db.batch(statements);
			await record(db, { actor: viewer, action: 'collection.created', collectionId: id, detail: { title, kind, second_review: alone ? 0 : 1 } });
			if (selfSteward) {
				await record(db, { actor: viewer, action: 'role.granted', targetType: 'member', targetId: viewer.memberId!, collectionId: id, detail: { role: 'steward' } });
				return { saved: true };
			}
			return { saved: true, ...(await stewardInvite(event, viewer, id, title)) };
		} catch {
			return fail(400, { problem: 'That number prefix is taken. Try another.' });
		}
	},
	inviteSteward: async (event) => {
		const viewer = requireOwner(event);
		const form = await event.request.formData();
		const id = text(form, 'id', 40);
		const db = event.locals.db;
		const collection = await one<{ title: string }>(
			db,
			`SELECT title FROM collection WHERE id = ? AND NOT EXISTS
			 (SELECT 1 FROM collection_role WHERE collection_role.collection_id = collection.id AND role = 'steward')`,
			[id]
		);
		if (!collection) return fail(403, { problem: 'Only a collection with no stewards needs this.' });
		return { saved: true, ...(await stewardInvite(event, viewer, id, collection.title)) };
	}
};
