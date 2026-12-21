import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { Actions, PageServerLoad } from './$types';

interface FindingRow {
	id: string;
	collection_id: string;
	statement: string;
	certainty: string;
	note: string;
	status: string;
	created_by: string | null;
	submitted_by: string | null;
}

async function loadFinding(event: RequestEvent) {
	const finding = await one<FindingRow>(event.locals.db, 'SELECT * FROM finding WHERE id = ?', [event.params.id!]);
	if (!finding) error(404, 'We could not find that.');
	await requireFeature(event.locals.db, finding.collection_id, 'findings');
	return { finding, viewer: requireSteward(event, finding.collection_id) };
}

/** Changing what a published finding says takes a second person, like publishing it did. */
async function reopen(db: D1Database, finding: FindingRow, memberId: string | null) {
	if (finding.status !== 'published') return;
	const collection = await one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [finding.collection_id]);
	if (collection?.second_review !== 1) return;
	await run(db, "UPDATE finding SET status = 'review', submitted_by = ?, updated_at = ? WHERE id = ?", [memberId, Date.now(), finding.id]);
}

export const load: PageServerLoad = async (event) => {
	const { finding, viewer } = await loadFinding(event);
	const evidence = await all<{ id: string; page: number | null; quote: string; support: string; accession: string; title: string }>(
		event.locals.db,
		`SELECT evidence.id, evidence.page, evidence.quote, evidence.support, item.accession, item.title
		 FROM evidence JOIN item ON item.id = evidence.item_id WHERE evidence.finding_id = ?`,
		[finding.id]
	);
	return { finding, evidence, isAuthor: finding.submitted_by === viewer.memberId };
};

export const actions: Actions = {
	save: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		const form = await event.request.formData();
		const certainty = text(form, 'certainty', 20);
		if (!['established', 'likely', 'uncertain', 'disputed'].includes(certainty)) return fail(400, { problem: 'Choose how sure you are.' });
		await run(event.locals.db, 'UPDATE finding SET statement = ?, certainty = ?, note = ?, updated_at = ? WHERE id = ?', [
			text(form, 'statement', 1000),
			certainty,
			text(form, 'note', 4000),
			Date.now(),
			finding.id
		]);
		await reopen(event.locals.db, finding, viewer.memberId);
		await record(event.locals.db, { actor: viewer, action: 'finding.edited', targetType: 'finding', targetId: finding.id, collectionId: finding.collection_id });
		return { saved: true };
	},
	addEvidence: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		const form = await event.request.formData();
		const item = await one<{ id: string }>(event.locals.db, 'SELECT id FROM item WHERE accession = ? AND collection_id = ?', [
			text(form, 'accession', 40).toUpperCase(),
			finding.collection_id
		]);
		if (!item) return fail(400, { problem: 'No item in this collection has that number.' });
		const page = Number(text(form, 'page', 8));
		const support = text(form, 'support', 20);
		await run(event.locals.db, 'INSERT INTO evidence (id, finding_id, item_id, page, quote, support) VALUES (?, ?, ?, ?, ?, ?)', [
			newId(),
			finding.id,
			item.id,
			Number.isInteger(page) && page > 0 ? page : null,
			text(form, 'quote', 2000),
			['supports', 'contradicts', 'context'].includes(support) ? support : 'supports'
		]);
		await reopen(event.locals.db, finding, viewer.memberId);
		await record(event.locals.db, { actor: viewer, action: 'finding.evidence_added', targetType: 'finding', targetId: finding.id, collectionId: finding.collection_id });
		return { saved: true };
	},
	removeEvidence: async (event) => {
		const { finding } = await loadFinding(event);
		const form = await event.request.formData();
		await run(event.locals.db, 'DELETE FROM evidence WHERE id = ? AND finding_id = ?', [text(form, 'id', 40), finding.id]);
		return { saved: true };
	},
	submit: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		const db = event.locals.db;
		const sources = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM evidence WHERE finding_id = ?', [finding.id]);
		if (!sources?.n) return fail(400, { problem: 'A finding needs at least one source.' });
		const collection = await one<{ second_review: number }>(db, 'SELECT second_review FROM collection WHERE id = ?', [finding.collection_id]);
		const status = collection?.second_review === 1 ? 'review' : 'published';
		await run(db, 'UPDATE finding SET status = ?, submitted_by = ?, updated_at = ? WHERE id = ?', [status, viewer.memberId, Date.now(), finding.id]);
		await record(db, { actor: viewer, action: `finding.${status === 'review' ? 'submitted' : 'published'}`, targetType: 'finding', targetId: finding.id, collectionId: finding.collection_id });
		return { saved: true };
	},
	approve: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		if (finding.status !== 'review') return fail(400, { problem: 'This finding is not waiting for review.' });
		if (finding.submitted_by === viewer.memberId) return fail(403, { problem: 'A second steward needs to approve this.' });
		await run(event.locals.db, "UPDATE finding SET status = 'published', reviewed_by = ?, updated_at = ? WHERE id = ?", [viewer.memberId, Date.now(), finding.id]);
		await record(event.locals.db, { actor: viewer, action: 'finding.published', targetType: 'finding', targetId: finding.id, collectionId: finding.collection_id });
		return { saved: true };
	},
	unpublish: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		await run(event.locals.db, "UPDATE finding SET status = 'draft', updated_at = ? WHERE id = ?", [Date.now(), finding.id]);
		await record(event.locals.db, { actor: viewer, action: 'finding.unpublished', targetType: 'finding', targetId: finding.id, collectionId: finding.collection_id });
		return { saved: true };
	},
	remove: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		await run(event.locals.db, 'DELETE FROM finding WHERE id = ?', [finding.id]);
		await record(event.locals.db, { actor: viewer, action: 'finding.deleted', targetType: 'finding', targetId: finding.id, collectionId: finding.collection_id });
		redirect(303, '/desk/findings');
	}
};
