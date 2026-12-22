import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { canContribute, isSteward } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { all, one, run } from '#lib/server/db.ts';
import { hasProof, isSha256 } from '#lib/server/files.ts';
import { hasRecentConfirmation, requireMember, text } from '#lib/server/guards.ts';
import {
	CONSENT_LABEL,
	loadCues,
	loadInterview,
	lockedByNarrator,
	makeReviewLink,
	readTerms,
	replaceTranscript,
	REVIEW_LABEL,
	setPrivateCues
} from '#lib/server/interviews.ts';
import type { ItemRow } from '#lib/server/items.ts';
import { locationOf } from '#lib/server/scans.ts';
import { draftState, reopen } from '#lib/server/transcripts.ts';
import { LOCATION } from '#lib/shared/photo.ts';
import { parseTranscript } from '#lib/shared/transcript.ts';
import type { Actions, PageServerLoad } from './$types';

async function loadManaged(event: RequestEvent) {
	const viewer = requireMember(event);
	const item = await one<ItemRow>(event.locals.db, 'SELECT * FROM item WHERE id = ?', [event.params.id!]);
	if (!item) error(404, 'We could not find that.');
	const steward = isSteward(viewer, item.collection_id);
	const own = item.status === 'draft' && item.created_by === viewer.memberId && canContribute(viewer, item.collection_id);
	if (!steward && !own) error(404, 'We could not find that.');
	const interview = await loadInterview(event.locals.db, item.id);
	if (!interview) error(404, 'This item is not an interview.');
	return { viewer, item, steward, interview };
}

export const load: PageServerLoad = async (event) => {
	const { item, steward, interview } = await loadManaged(event);
	const db = event.locals.db;
	const terms = readTerms(interview.terms);
	const [media, cues, copies, collection, drafting] = await Promise.all([
		all<{
			id: string;
			name: string;
			mime: string;
			size: number;
			text_source: string;
			text_checked_at: number | null;
			text_drafted_ms: number | null;
			text_checked_ms: number | null;
			duration_ms: number | null;
			checked_by: string | null;
		}>(
			db,
			`SELECT file.id, file.name, blob.mime, blob.size, file.text_source, file.text_checked_at, file.text_drafted_ms, file.text_checked_ms,
				file.duration_ms, member.name AS checked_by
			 FROM file JOIN blob ON blob.sha256 = file.sha256 LEFT JOIN member ON member.id = file.text_checked_by
			 WHERE file.item_id = ? AND file.role = 'original' AND (blob.mime LIKE 'audio/%' OR blob.mime LIKE 'video/%') ORDER BY file.sort`,
			[item.id]
		),
		loadCues(db, item.id),
		all<{ file_id: string; name: string; size: number; created_at: number }>(
			db,
			`SELECT access_copy.file_id, access_copy.name, blob.size, access_copy.created_at FROM access_copy
			 JOIN blob ON blob.sha256 = access_copy.sha256 JOIN file ON file.id = access_copy.file_id WHERE file.item_id = ?`,
			[item.id]
		),
		one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [item.collection_id]),
		draftState(db, event.locals.env, item, terms, steward)
	]);
	return {
		item: { id: item.id, accession: item.accession, title: item.title, status: item.status },
		steward,
		drafting,
		secondReview: collection?.second_review === 1,
		interview: {
			narrator: interview.narrator,
			interviewer: interview.interviewer,
			recorded_on: interview.recorded_on,
			recorded_where: interview.recorded_where,
			consent: CONSENT_LABEL[interview.consent_method],
			consent_method: interview.consent_method,
			consent_note: interview.consent_note,
			consent_at: interview.consent_at,
			hasConsentForm: interview.consent_sha256 !== null,
			status: interview.review_status,
			statusLabel: REVIEW_LABEL[interview.review_status],
			note: interview.review_note,
			contact: steward ? interview.narrator_contact : null,
			reviewed_at: interview.reviewed_at,
			linkMade: interview.review_token_hash !== null
		},
		terms,
		media: media.map((file) => {
			const mine = cues.filter((cue) => cue.file_id === file.id);
			return {
				...file,
				cues: mine.map((cue) => ({ ...cue, locked: lockedByNarrator(terms, cue) })),
				copy: copies.find((copy) => copy.file_id === file.id) ?? null
			};
		}),
		isNew: event.url.searchParams.has('new')
	};
};

export const actions: Actions = {
	reviewLink: async (event) => {
		const { viewer, item, steward, interview } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can send review links.' });
		if (interview.review_status === 'withdrawn') return fail(400, { problem: 'The narrator withdrew this interview.' });
		// A new link stops the narrator's old one working, so it takes a fresh passkey.
		if (interview.review_token_hash && !hasRecentConfirmation(event)) {
			return fail(403, { needsConfirm: true, problem: 'A new link stops the old one working. Please confirm with your passkey.' });
		}
		const token = await makeReviewLink(event.locals.db, viewer, item, interview);
		return { link: `${event.url.origin}/narrator/${token}` };
	},

	waive: async (event) => {
		const { viewer, item, steward, interview } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can do this.' });
		if (interview.review_status === 'withdrawn') return fail(400, { problem: 'The narrator withdrew this interview.' });
		const form = await event.request.formData();
		const note = text(form, 'note', 1000);
		if (!note) return fail(400, { problem: 'Say how the narrator reviewed it, so others can see.' });
		await run(event.locals.db, "UPDATE interview SET review_status = 'waived', review_note = ?, reviewed_at = ? WHERE item_id = ?", [
			note,
			Date.now(),
			item.id
		]);
		await record(event.locals.db, {
			actor: viewer,
			action: 'interview.review_waived',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { note }
		});
		return { saved: true };
	},

	transcript: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward && item.status !== 'draft') return fail(403, { problem: 'A steward has this now.' });
		const db = event.locals.db;
		const form = await event.request.formData();
		const fileId = text(form, 'file', 40);
		const file = await one<{ id: string }>(db, "SELECT id FROM file WHERE id = ? AND item_id = ? AND role = 'original'", [fileId, item.id]);
		if (!file) return fail(404, { problem: 'That recording is gone.' });
		const upload = form.get('transcript');
		let source = text(form, 'text', 2_000_000);
		if (upload instanceof File && upload.size > 0) {
			if (upload.size > 5 * 1024 * 1024) return fail(400, { problem: 'That transcript is too large.' });
			source = await upload.text();
		}
		const cues = parseTranscript(source);
		if (!cues.length) return fail(400, { problem: 'No lines with times were found. Use WebVTT, SRT, or lines like “[0:42] Name: words”.' });
		const wasPrivate = (await loadCues(db, item.id)).filter((cue) => cue.file_id === fileId && cue.restricted);
		// Lines a steward kept private stay private when the transcript is replaced.
		const keep = new Set(
			cues.flatMap((cue, index) => (wasPrivate.some((old) => cue.start_ms < old.end_ms && cue.end_ms > old.start_ms) ? [index] : []))
		);
		// Words from software, or put in place of a draft nobody checked, are not on show, so there is nothing new to review yet.
		const bySoftware = form.get('software') === 'on';
		const waiting = bySoftware || (await one(db, "SELECT 1 FROM file WHERE id = ? AND text_source = 'machine' AND text_checked_at IS NULL", [fileId]));
		const movedToReview = waiting ? false : await reopen(db, item, viewer.memberId);
		await replaceTranscript(db, item.id, fileId, cues, keep, bySoftware);
		await record(db, {
			actor: viewer,
			action: 'interview.transcript_saved',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { lines: cues.length }
		});
		return { saved: true, lines: cues.length, movedToReview };
	},

	privacy: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward && item.status !== 'draft') return fail(403, { problem: 'A steward has this now.' });
		const form = await event.request.formData();
		const { changed, opened, copyRemoved } = await setPrivateCues(event.locals.db, item.id, new Set(form.getAll('private').map(String)));
		// Opening a line is showing more, so it waits for review. Closing one never waits.
		const movedToReview = changed > 0 && (opened || item.status === 'review') ? await reopen(event.locals.db, item, viewer.memberId) : false;
		await record(event.locals.db, {
			actor: viewer,
			action: 'interview.private_lines_changed',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { changed, copy_removed: copyRemoved }
		});
		return { saved: true, movedToReview, copyRemoved };
	},

	copy: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can add a public copy.' });
		const db = event.locals.db;
		const form = await event.request.formData();
		const fileId = text(form, 'file', 40);
		const sha256 = text(form, 'sha256', 64);
		const file = await one<{ id: string; sha256: string }>(db, "SELECT id, sha256 FROM file WHERE id = ? AND item_id = ? AND role = 'original'", [
			fileId,
			item.id
		]);
		if (!file) return fail(404, { problem: 'That recording is gone.' });
		if (!isSha256(sha256) || !(await hasProof(db, sha256, `member:${viewer.memberId}`))) return fail(400, { problem: 'The copy has not arrived yet.' });
		if (sha256 === file.sha256) return fail(400, { problem: 'That is the original recording. Upload the edited copy.' });
		const place = await locationOf(event.locals.env, sha256);
		if (place === LOCATION.found) return fail(400, { problem: 'That copy says where it was recorded. Save it again without the location, and upload the new one.' });
		if (place !== LOCATION.none) return fail(400, { problem: 'Storywell cannot read this kind of file, so it cannot tell whether the copy says where it was recorded. Save it as MP3, M4A or MP4, and upload that.' });
		const movedToReview = await reopen(db, item, viewer.memberId);
		await run(
			db,
			`INSERT INTO access_copy (file_id, sha256, name, created_by, created_at) VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT(file_id) DO UPDATE SET sha256 = excluded.sha256, name = excluded.name, created_by = excluded.created_by, created_at = excluded.created_at`,
			[fileId, sha256, text(form, 'name', 200) || 'public copy', viewer.memberId, Date.now()]
		);
		await record(db, {
			actor: viewer,
			action: 'interview.public_copy_added',
			targetType: 'item',
			targetId: item.id,
			collectionId: item.collection_id,
			detail: { sha256 }
		});
		return { saved: true, movedToReview };
	},

	removeCopy: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward) return fail(403, { problem: 'Only stewards can do this.' });
		const form = await event.request.formData();
		// Without the copy, visitors might hear the original, so a second steward looks first.
		const movedToReview = await reopen(event.locals.db, item, viewer.memberId);
		await run(
			event.locals.db,
			'DELETE FROM access_copy WHERE file_id = ? AND file_id IN (SELECT id FROM file WHERE item_id = ?)',
			[text(form, 'file', 40), item.id]
		);
		await record(event.locals.db, { actor: viewer, action: 'interview.public_copy_removed', targetType: 'item', targetId: item.id, collectionId: item.collection_id });
		return { saved: true, movedToReview };
	},

	details: async (event) => {
		const { viewer, item, steward } = await loadManaged(event);
		if (!steward && item.status !== 'draft') return fail(403, { problem: 'A steward has this now.' });
		const form = await event.request.formData();
		const narrator = text(form, 'narrator', 200);
		if (!narrator) return fail(400, { problem: 'Say who the narrator is.' });
		const movedToReview = await reopen(event.locals.db, item, viewer.memberId);
		await run(event.locals.db, 'UPDATE interview SET narrator = ?, interviewer = ?, recorded_on = ?, recorded_where = ? WHERE item_id = ?', [
			narrator,
			text(form, 'interviewer', 200),
			text(form, 'recorded_on', 40),
			text(form, 'recorded_where', 300),
			item.id
		]);
		await record(event.locals.db, { actor: viewer, action: 'interview.details_edited', targetType: 'item', targetId: item.id, collectionId: item.collection_id });
		return { saved: true, movedToReview };
	}
};
