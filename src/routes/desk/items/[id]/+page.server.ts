import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { canContribute, clampFileAccess, isSteward, loadItemCircles, type Access, type FileAccess, type Viewer } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run, stmt } from '#lib/server/db.ts';
import { hasRecentConfirmation, requireMember, text } from '#lib/server/guards.ts';
import {
	approveItem,
	cleanSubjects,
	deleteItemForGood,
	restoreItem,
	returnToDraft,
	sendBackForReview,
	setSubjects,
	submitItem,
	updateItem,
	withdrawItem,
	type ItemRow
} from '#lib/server/items.ts';
import { depositLimit } from '#lib/server/bulk.ts';
import { addUse, createPermission, listPermissions, opensFiles, usesOf, type PermissionRow } from '#lib/server/rights.ts';
import { sharingLimit } from '#lib/server/limits.ts';
import { checkLocations, loadScans, markWordsChecked, moveScan, saveWords, setOriginalOpen } from '#lib/server/scans.ts';
import { editorFields, LONGEST_VALUE, saveOwnFields } from '#lib/server/fields.ts';
import { addLink, findToLink, linksForSteward, removeLink } from '#lib/server/links.ts';
import { noteModels } from '#lib/server/rooms.ts';
import { draftsOf, dropDescriptions, helpFor, offer, suggestionsOf } from '#lib/server/helpers.ts';
import { seenRevision } from '#lib/server/review.ts';
import { isTermUri } from '#lib/server/terms.ts';
import { isBasis } from '#lib/shared/basis.ts';
import { dateSort } from '#lib/shared/dates.ts';
import { languageCode } from '#lib/shared/import.ts';
import { LINK_CHOICES } from '#lib/shared/links.ts';
import { isKind, isRights } from '#lib/shared/vocab.ts';
import { loadInterview, readTerms, REVIEW_LABEL } from '#lib/server/interviews.ts';
import type { Actions, PageServerLoad } from './$types';

/** Stewards manage everything. Contributors manage their own work until they hand it over. */
async function loadManaged(event: RequestEvent) {
	const viewer = requireMember(event);
	const item = await one<ItemRow>(event.locals.db, 'SELECT * FROM item WHERE id = ?', [event.params.id!]);
	if (!item) error(404, 'We could not find that.');
	const steward = isSteward(viewer, item.collection_id);
	const own = item.status === 'draft' && item.created_by === viewer.memberId && canContribute(viewer, item.collection_id);
	if (!steward && !own) error(404, 'We could not find that.');
	return { viewer, item, steward };
}

/** Commas, unless there is a semicolon: subjects brought in from a catalogue can hold commas of their own. */
const splitSubjects = (words: string) => words.split(words.includes(';') ? ';' : ',');

/** Standard terms picked from the Library of Congress since the page was opened: the words, a tab, the address. */
function chosenTerms(form: FormData, subjects: string[]) {
	const chosen = new Map<string, string>();
	for (const line of form.getAll('term').slice(0, 30)) {
		const [words, uri] = String(line).split('\t');
		if (uri && isTermUri(uri) && subjects.includes(words)) chosen.set(words, uri);
	}
	return chosen;
}

const ORDER: Record<string, number> = { public: 0, circle: 1, stewards: 2, none: 3 };

export const load: PageServerLoad = async (event) => {
	const { item, steward, viewer } = await loadManaged(event);
	const db = event.locals.db;
	const [collection, circles, chosen, subjects, files, events, voices, mentions, deposit, interview, cueCounts, own, allSeries, wordCounts, links, permissions, uses] = await Promise.all([
		one<{ second_review: number; title: string; kind: string }>(db, 'SELECT second_review, title, kind FROM collection WHERE id = ?', [item.collection_id]),
		all<{ id: string; name: string }>(db, 'SELECT id, name FROM circle WHERE collection_id = ? ORDER BY name', [item.collection_id]),
		loadItemCircles(db, item.id),
		all<{ subject: string }>(db, 'SELECT subject FROM item_subject WHERE item_id = ? ORDER BY subject', [item.id]),
		loadScans(db, item.id).then(async (scans) => (await noteModels(event.locals.env, scans), checkLocations(event.locals.env, scans))),
		all<{ seq: number; at: number; actor_name: string; action: string }>(
			db,
			`SELECT seq, at, actor_name, action FROM event WHERE (target_type = 'item' AND target_id = ?)
				OR (target_type = 'import' AND target_id = ? AND action = 'import.started') ORDER BY seq DESC LIMIT 30`,
			[item.id, item.import_id ?? '']
		),
		steward
			? all<{ id: string; author: string; relation: string; body: string; status: string; access: string; created_by: string | null }>(
					db,
					'SELECT id, author, relation, body, status, access, created_by FROM voice WHERE item_id = ? ORDER BY created_at',
					[item.id]
				)
			: [],
		steward
			? all<{ id: string; name: string; page: number | null; as_written: string; reading: string }>(
					db,
					`SELECT mention.id, person.name, mention.page, mention.as_written, mention.reading
					 FROM mention JOIN person ON person.id = mention.person_id WHERE mention.item_id = ? ORDER BY person.name`,
					[item.id]
				)
			: [],
		item.deposit_id && steward
			? one<{ id: string; depositor_name: string; terms: string; status: string }>(
					db,
					'SELECT id, depositor_name, terms, status FROM deposit WHERE id = ?',
					[item.deposit_id]
				)
			: Promise.resolve(null),
		loadInterview(db, item.id),
		one<{ lines: number; private: number }>(db, 'SELECT COUNT(*) AS lines, COALESCE(SUM(restricted), 0) AS private FROM cue WHERE item_id = ?', [item.id]),
		editorFields(db, item.collection_id, item.id, steward),
		steward
			? all<{ series: string }>(db, "SELECT DISTINCT series FROM item WHERE collection_id = ? AND series != '' ORDER BY series LIMIT 500", [item.collection_id])
			: [],
		all<{ file_id: string; pages: number; machine: number }>(
			db,
			"SELECT file_id, COUNT(DISTINCT page) AS pages, SUM(source = 'machine') AS machine FROM passage WHERE item_id = ? GROUP BY file_id",
			[item.id]
		),
		steward ? linksForSteward(db, item) : [],
		steward ? listPermissions(db, item.collection_id) : [],
		steward ? usesOf(db, item.id, true) : []
	]);
	const help = steward ? await helpFor(db, event.locals.env, item.collection_id) : null;
	const picture = files.find((file) => /^image\/(?!svg)/.test(file.mime));
	return {
		item,
		steward,
		describing: help?.describe && picture ? { help: await offer(db, help, item, 'describe', steward), scan: { id: picture.id, name: picture.name, mime: picture.mime, pages: 1 }, draft: (await draftsOf(db, item.id, 'describe'))[0] ?? null } : null,
		suggesting: help?.suggest ? { help: await offer(db, help, item, 'suggest', steward), list: await suggestionsOf(db, item.id) } : null,
		checking:
			help?.decide && (item.status === 'draft' || item.status === 'review')
				? { help: await offer(db, help, item, 'decide', steward), auto: help.onReview && (item.status === 'review' || collection?.second_review !== 1), version: `${item.revision}.${item.updated_at}` }
				: null,
		secondReview: collection?.second_review === 1,
		collectionKind: collection?.kind ?? 'community',
		own,
		links,
		permissions: permissions.map(({ id, owner, state, ends_at }) => ({ id, owner, state, ends_at })),
		uses,
		allSeries: allSeries.map((row) => row.series),
		isSubmitter: item.submitted_by === viewer.memberId,
		me: viewer.memberId,
		circles,
		chosen,
		subjects: subjects.map((s) => s.subject),
		files: files.map((file) => {
			const words = wordCounts.find((row) => row.file_id === file.id);
			return { ...file, wordPages: words?.pages ?? 0, machinePages: words?.machine ?? 0 };
		}),
		events,
		voices,
		mentions,
		deposit: deposit ? { ...deposit, terms: JSON.parse(deposit.terms) as Record<string, boolean> } : null,
		interview: interview
			? {
					narrator: interview.narrator,
					status: interview.review_status,
					statusLabel: REVIEW_LABEL[interview.review_status],
					lines: cueCounts?.lines ?? 0,
					private: cueCounts?.private ?? 0,
					narratorSealed: readTerms(interview.terms).sealed_until ?? null,
					narratorListen: readTerms(interview.terms).listen ?? null
				}
			: null,
		canDelete:
			steward &&
			item.status === 'withdrawn' &&
			(collection?.second_review !== 1 || item.withdrawn_by !== viewer.memberId)
	};
};

export const actions: Actions = {
	save: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward && item.status !== 'draft') return fail(403, { problem: 'A steward has this now, so it can no longer be changed here.' });
		const form = await event.request.formData();
		const dateText = text(form, 'date_text', 120);
		const title = text(form, 'title', 300);
		if (!title) return fail(400, { problem: 'An item needs a title.' });
		const fields = {
			title,
			title_as_found: text(form, 'title_as_found', 300),
			kind: isKind(text(form, 'kind', 40)) ? text(form, 'kind', 40) : item.kind,
			summary: text(form, 'summary', 500),
			description: text(form, 'description', 20000),
			creator: text(form, 'creator', 300),
			publisher: text(form, 'publisher', 300),
			date_text: dateText,
			date_sort: dateSort(dateText),
			language: languageCode(text(form, 'language', 20)),
			place: text(form, 'place', 300),
			source: text(form, 'source', 500),
			source_url: /^https?:\/\//.test(text(form, 'source_url', 800)) ? text(form, 'source_url', 800) : '',
			rights: isRights(text(form, 'rights', 20)) ? text(form, 'rights', 20) : item.rights,
			rights_holder: text(form, 'rights_holder', 300),
			rights_note: text(form, 'rights_note', 1000),
			content_note: text(form, 'content_note', 2000),
			series: form.has('series') ? text(form, 'series', 300) : item.series,
			local_id: form.has('local_id') ? text(form, 'local_id', 100) : item.local_id,
			...(form.has('alt_text') ? { alt_text: text(form, 'alt_text', 1000) } : {})
		};
		const before = item as unknown as Record<string, unknown>;
		const changed = Object.entries(fields)
			.filter(([key, value]) => before[key] !== value)
			.map(([key]) => key);
		const subjects = cleanSubjects(splitSubjects(text(form, 'subjects', 6000)));
		const had = await all<{ subject: string; uri: string }>(event.locals.db, 'SELECT subject, uri FROM item_subject WHERE item_id = ?', [item.id]);
		const uris = chosenTerms(form, subjects);
		const sameSubject = (subject: string) => had.some((row) => row.subject === subject && (!uris.has(subject) || uris.get(subject) === row.uri));
		if (subjects.length !== had.length || !subjects.every(sameSubject)) changed.push('subjects');
		// New words on a published item take a second person, so it goes back to review before any are written.
		const reopened = changed.length > 0 && (await sendBackForReview(event.locals.db, item, viewer));
		// A private field such as Shelf shows nothing new to anyone, so it does not need a second person.
		const own = await saveOwnFields(event.locals.db, viewer, item, steward, (id) =>
			form.has(`own_${id}`) ? text(form, `own_${id}`, LONGEST_VALUE) : null
		);
		changed.push(...own.shown);
		const movedToReview = reopened || own.movedToReview;
		await updateItem(event.locals.db, item.id, fields);
		await setSubjects(event.locals.db, item.id, subjects, uris);
		if (changed.includes('alt_text')) await dropDescriptions(event.locals.db, item.id);
		await record(event.locals.db, {
			actor: viewer,
			action: 'item.edited',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { accession: item.accession, changed: [...changed, ...own.hidden] }
		});
		return { saved: true, movedToReview };
	},

	/** Why this may be here, whose words of credit it carries, and how much of it visitors get. */
	reason: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can decide this.', at: 'why' });
		const db = event.locals.db;
		const form = await event.request.formData();
		const basis = text(form, 'basis', 20);
		if (!isBasis(basis)) return fail(400, { problem: 'Choose one of the reasons.', at: 'why' });
		const owner = text(form, 'new_owner', 300);
		const chosen = text(form, 'permission', 40);
		let permission: Pick<PermissionRow, 'id' | 'state' | 'ends_at' | 'credit_line'> | null = null;
		if (basis === 'permission') {
			if (owner) permission = { id: await createPermission(db, viewer, item.collection_id, { owner }), state: 'asked', ends_at: null, credit_line: '' };
			else permission = await one<PermissionRow>(db, 'SELECT * FROM permission WHERE id = ? AND collection_id = ?', [chosen, item.collection_id]);
			if (!permission) return fail(400, { problem: 'Choose the owner, or write who it is.', at: 'why' });
		}
		const smallOnly = form.get('small_only') === 'on' ? 1 : 0;
		const hereOnly = form.get('here_only') === 'on' ? 1 : 0;
		const credit = text(form, 'credit_line', 500) || permission?.credit_line || '';
		const basisNote = text(form, 'basis_note', 4000);
		// More for visitors, or new words for them, takes a second person. Less for them is saved at once.
		const shows = opensFiles(item, { basis, permission }) || smallOnly < item.small_only || hereOnly < item.here_only || credit !== item.credit_line;
		const movedToReview = shows && (await sendBackForReview(db, item, viewer));
		await run(db, 'UPDATE item SET basis = ?, permission_id = ?, basis_note = ?, credit_line = ?, small_only = ?, here_only = ?, updated_at = ? WHERE id = ?', [
			basis,
			// The letter stays linked when the reason changes, so nobody forgets what the owner said.
			basis === 'permission' ? permission!.id : item.permission_id,
			basisNote,
			credit,
			smallOnly,
			hereOnly,
			Date.now(),
			item.id
		]);
		await record(db, {
			actor: viewer,
			action: 'item.reason_given',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { accession: item.accession, basis, small_only: smallOnly, here_only: hereOnly }
		});
		return { saved: true, movedToReview, at: 'why', newOwner: owner && basis === 'permission' ? permission!.id : null };
	},

	addUse: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can add this.', at: 'uses' });
		const form = await event.request.formData();
		const title = text(form, 'title', 300);
		if (!title) return fail(400, { problem: 'Write what it was used in.', at: 'uses' });
		const url = text(form, 'url', 800);
		if (url && !/^https?:\/\//.test(url)) return fail(400, { problem: 'A web address starts with https://', at: 'uses' });
		await addUse(event.locals.db, viewer, item, { title, by_whom: text(form, 'by_whom', 300), year: text(form, 'year', 40), url });
		return { saved: true, at: 'uses' };
	},

	link: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can link items.' });
		if (item.status === 'withdrawn') return fail(400, { problem: 'Bring this item back before you link it.' });
		const form = await event.request.formData();
		const how = text(form, 'how', 20);
		const words = text(form, 'other', 200);
		const chosen = text(form, 'other_id', 40);
		if (!LINK_CHOICES.some((choice) => choice.value === how)) return fail(400, { problem: 'Choose how the two belong together.', at: 'links' });
		if (!chosen && !words) return fail(400, { problem: 'Type the number of the other item, or words from its title.', at: 'links' });
		const { exact, some } = chosen ? { exact: { id: chosen }, some: [] } : await findToLink(event.locals.db, item, words);
		if (!exact) {
			if (some.length === 0) return fail(400, { problem: `Nothing in this collection matches “${words}”.`, at: 'links' });
			return { at: 'links', linking: { how, words, some } };
		}
		const result = await addLink(event.locals.db, viewer, item, how, exact.id);
		if (!result.ok) return fail(400, { problem: result.reason, at: 'links' });
		return { saved: true, movedToReview: result.movedToReview, at: 'links' };
	},

	unlink: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can link items.' });
		const result = await removeLink(event.locals.db, viewer, item, text(await event.request.formData(), 'link', 40));
		if (!result.ok) return fail(400, { problem: result.reason, at: 'links' });
		return { saved: true, movedToReview: result.movedToReview, at: 'links' };
	},

	access: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can change who sees an item.' });
		const db = event.locals.db;
		const form = await event.request.formData();
		const recordAccess = text(form, 'record_access', 20) as Access;
		const requested = text(form, 'file_access', 20) as FileAccess;
		if (!['public', 'circle', 'stewards'].includes(recordAccess)) return fail(400, { problem: 'Choose who can find this.' });
		if (!['public', 'circle', 'stewards', 'none'].includes(requested)) return fail(400, { problem: 'Choose who can open the files.' });
		const fileAccess = clampFileAccess(recordAccess, requested);

		// What a depositor agreed to is a limit, not a suggestion.
		if (item.deposit_id) {
			const deposit = await one<{ terms: string }>(db, 'SELECT terms FROM deposit WHERE id = ?', [item.deposit_id]);
			const terms = JSON.parse(deposit?.terms ?? '{}') as Record<string, boolean>;
			const limit = depositLimit(terms, recordAccess, fileAccess);
			if (limit) return fail(400, { problem: limit });
		}

		// So is what a narrator agreed to.
		const interview = await loadInterview(db, item.id);
		const narrator = readTerms(interview?.terms);
		if (narrator.listen === 'stewards' && (fileAccess === 'public' || fileAccess === 'circle')) {
			return fail(400, { problem: 'The narrator asked that only stewards can listen to this interview.' });
		}
		const sealText = text(form, 'sealed_until', 10);
		let sealedUntil = /^\d{4}-\d{2}-\d{2}$/.test(sealText) ? Date.parse(`${sealText}T00:00:00Z`) : null;
		if (sealedUntil !== null && (!Number.isFinite(sealedUntil) || sealedUntil <= Date.now())) sealedUntil = null;
		if (narrator.sealed_until && (sealedUntil === null || sealedUntil < narrator.sealed_until)) sealedUntil = narrator.sealed_until;

		const known = new Set(
			(await all<{ id: string }>(db, 'SELECT id FROM circle WHERE collection_id = ?', [item.collection_id])).map((c) => c.id)
		);
		const recordCircles = form.getAll('record_circle').map(String).filter((id) => known.has(id));
		const fileCircles = form.getAll('file_circle').map(String).filter((id) => known.has(id));
		if (recordAccess === 'circle' && recordCircles.length === 0) return fail(400, { problem: 'Choose at least one circle.' });
		if (fileAccess === 'circle' && fileCircles.length === 0) return fail(400, { problem: 'Choose at least one circle for the files.' });

		// And so is what somebody said who sent it for a gathering.
		const limit = await sharingLimit(db, item.id, { access: recordAccess, circles: [...(recordAccess === 'circle' ? recordCircles : []), ...(fileAccess === 'circle' ? fileCircles : [])] });
		if (limit) return fail(400, { problem: limit });

		// Showing more to more people goes back through review. Showing less never waits.
		const collection = await one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id]);
		const unsealed = (item.sealed_until ?? 0) > Date.now() && (sealedUntil === null || sealedUntil < item.sealed_until!);
		const before = await loadItemCircles(db, item.id);
		// A new circle is new people, even at the same level.
		const newCircles =
			(recordAccess === 'circle' && recordCircles.some((id) => !before.record.includes(id))) ||
			(fileAccess === 'circle' && fileCircles.some((id) => !before.file.includes(id)));
		const widened = ORDER[recordAccess] < ORDER[item.record_access] || ORDER[fileAccess] < ORDER[item.file_access] || unsealed || newCircles;
		const needsReview = widened && collection?.second_review === 1 ? 1 : 0;

		await db.batch([
			stmt(db, 'DELETE FROM item_circle WHERE item_id = ?', [item.id]),
			stmt(
				db,
				`UPDATE item SET record_access = ?, file_access = ?, sealed_until = ?, updated_at = ?,
					status = CASE WHEN ? = 1 AND status = 'published' THEN 'review' ELSE status END,
					submitted_by = CASE WHEN (? = 1 AND status = 'published') OR status = 'review' THEN ? ELSE submitted_by END WHERE id = ?`,
				[recordAccess, fileAccess, sealedUntil, Date.now(), needsReview, needsReview, viewer.memberId, item.id]
			),
			...recordCircles.map((id) =>
				stmt(db, "INSERT INTO item_circle (item_id, circle_id, scope) VALUES (?, ?, 'record')", [item.id, id])
			),
			...fileCircles.map((id) =>
				stmt(db, "INSERT INTO item_circle (item_id, circle_id, scope) VALUES (?, ?, 'file')", [item.id, id])
			)
		]);
		await record(db, {
			actor: viewer,
			action: 'item.access_changed',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { accession: item.accession, record_access: recordAccess, file_access: fileAccess, sealed_until: sealedUntil, widened }
		});
		return { saved: true, movedToReview: needsReview === 1 && item.status === 'published' };
	},

	submit: async (event) => {
		const { viewer, item } = await loadManaged(event);
		if (item.status !== 'draft') return fail(400, { problem: 'This item is not a draft.' });
		const db = event.locals.db;
		const form = await event.request.formData();
		const collection = await one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id]);
		const result = await submitItem(db, viewer, item, collection?.second_review === 1, {
			rights: form.get('rights') === 'on',
			people: form.get('people') === 'on',
			harm: form.get('harm') === 'on',
			accuracy: form.get('accuracy') === 'on'
		});
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},

	approve: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can approve.' });
		const collection = await one<{ second_review: number }>(event.locals.db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id]);
		const seen = seenRevision(await event.request.formData());
		const result = await approveItem(event.locals.db, viewer, item, collection?.second_review === 1, seen);
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},

	sendBack: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can do this.' });
		const form = await event.request.formData();
		await returnToDraft(event.locals.db, viewer, item, text(form, 'note', 1000));
		return { saved: true };
	},

	withdraw: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can withdraw.' });
		const form = await event.request.formData();
		await withdrawItem(event.locals.db, viewer, item, text(form, 'tombstone', 1000));
		return { saved: true };
	},

	restore: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can restore.' });
		if (item.deposit_id) {
			const deposit = await one<{ status: string }>(event.locals.db, 'SELECT status FROM deposit WHERE id = ?', [item.deposit_id]);
			if (deposit?.status === 'withdrawn') return fail(403, { problem: 'The person who gave this withdrew it, so it cannot be restored.' });
		}
		const interview = await loadInterview(event.locals.db, item.id);
		if (interview?.review_status === 'withdrawn') return fail(403, { problem: 'The narrator withdrew this interview, so it cannot be restored.' });
		await restoreItem(event.locals.db, viewer, item);
		return { saved: true };
	},

	transcribe: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward && item.status !== 'draft') return fail(403, { problem: 'A steward has this now.' });
		const db = event.locals.db;
		const form = await event.request.formData();
		const fileId = text(form, 'file', 40);
		const file = await one<{ id: string }>(db, 'SELECT id FROM file WHERE id = ? AND item_id = ?', [fileId, item.id]);
		if (!file) return fail(404, { problem: 'That file is gone.' });
		const page = Math.max(1, Number(text(form, 'page', 6)) || 1);
		const result = await saveWords(db, viewer, item, fileId, { source: 'typed', pages: [{ page, body: text(form, 'body', 50000) }] });
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true, movedToReview: result.movedToReview };
	},

	/** Whether visitors may have an original that carries the place it was taken. */
	original: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can decide this.' });
		const form = await event.request.formData();
		const file = (await loadScans(event.locals.db, item.id)).find((scan) => scan.id === text(form, 'file', 40));
		if (!file) return fail(404, { problem: 'That file is gone.' });
		return { saved: true, movedToReview: await setOriginalOpen(event.locals.db, viewer, item, file, form.get('open') === '1') };
	},

	move: async (event) => {
		const { viewer, item } = await loadManaged(event);
		const form = await event.request.formData();
		return { saved: true, movedToReview: await moveScan(event.locals.db, viewer, item, text(form, 'file', 40), form.get('step') === '-1' ? -1 : 1) };
	},

	wordsChecked: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can mark words as checked.' });
		await markWordsChecked(event.locals.db, viewer, item, text(await event.request.formData(), 'file', 40));
		return { saved: true };
	},

	addVoice: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can add voices.' });
		const form = await event.request.formData();
		const body = text(form, 'body', 8000);
		const author = text(form, 'author', 200);
		if (!body || !author) return fail(400, { problem: 'A voice needs words and a name.' });
		const collection = await one<{ second_review: number }>(event.locals.db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id]);
		await run(
			event.locals.db,
			`INSERT INTO voice (id, item_id, author, relation, body, access, status, created_by, created_at)
			 VALUES (?, ?, ?, ?, ?, 'public', ?, ?, ?)`,
			[newId(), item.id, author, text(form, 'relation', 200), body, collection?.second_review === 1 ? 'review' : 'published', viewer.memberId, Date.now()]
		);
		await record(event.locals.db, {
			actor: viewer,
			action: 'voice.added',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id
		});
		return { saved: true };
	},

	approveVoice: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can approve voices.' });
		const form = await event.request.formData();
		const voice = await one<{ created_by: string | null }>(event.locals.db, "SELECT created_by FROM voice WHERE id = ? AND item_id = ? AND status = 'review'", [
			text(form, 'id', 40),
			item.id
		]);
		if (!voice) return fail(404, { problem: 'That voice is not waiting for review.' });
		if (voice.created_by === viewer.memberId) return fail(403, { problem: 'A second steward needs to approve this.' });
		await run(event.locals.db, "UPDATE voice SET status = 'published' WHERE id = ?", [text(form, 'id', 40)]);
		await record(event.locals.db, { actor: viewer, action: 'voice.approved', targetType: 'item', targetId: item.id, collectionId: item.collection_id });
		return { saved: true };
	},

	removeVoice: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can remove voices.' });
		const form = await event.request.formData();
		await run(event.locals.db, 'DELETE FROM voice WHERE id = ? AND item_id = ?', [text(form, 'id', 40), item.id]);
		await record(event.locals.db, {
			actor: viewer,
			action: 'voice.removed',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id
		});
		return { saved: true };
	},

	destroy: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward || item.status !== 'withdrawn') return fail(403, { problem: 'Withdraw this item first.' });
		const collection = await one<{ second_review: number }>(event.locals.db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id]);
		if (collection?.second_review === 1 && item.withdrawn_by === viewer.memberId) {
			return fail(403, { problem: 'A second steward needs to do this.' });
		}
		if (!hasRecentConfirmation(event)) return fail(403, { needsConfirm: true, problem: 'Please confirm with your passkey.' });
		await deleteItemForGood(event.locals.env, viewer, item);
		redirect(303, '/desk/items');
	}
};
