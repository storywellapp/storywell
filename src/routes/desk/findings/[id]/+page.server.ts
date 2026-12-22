import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { record } from '#lib/server/audit.ts';
import { all, newId, one, run } from '#lib/server/db.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { requireFeature } from '#lib/server/features.ts';
import { approveFor, reopenFor, seenRevision, submitFor, unpublishFor } from '#lib/server/review.ts';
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
	revision: number;
}

async function loadFinding(event: RequestEvent) {
	const finding = await one<FindingRow>(event.locals.db, 'SELECT * FROM finding WHERE id = ?', [event.params.id!]);
	if (!finding) error(404, 'We could not find that.');
	await requireFeature(event.locals.db, finding.collection_id, 'findings');
	return { finding, viewer: requireSteward(event, finding.collection_id) };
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
		await reopenFor(event.locals.db, viewer, 'finding', finding);
		await run(event.locals.db, 'UPDATE finding SET statement = ?, certainty = ?, note = ?, updated_at = ? WHERE id = ?', [
			text(form, 'statement', 1000),
			certainty,
			text(form, 'note', 4000),
			Date.now(),
			finding.id
		]);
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
		await reopenFor(event.locals.db, viewer, 'finding', finding);
		await run(event.locals.db, 'INSERT INTO evidence (id, finding_id, item_id, page, quote, support) VALUES (?, ?, ?, ?, ?, ?)', [
			newId(),
			finding.id,
			item.id,
			Number.isInteger(page) && page > 0 ? page : null,
			text(form, 'quote', 2000),
			['supports', 'contradicts', 'context'].includes(support) ? support : 'supports'
		]);
		await record(event.locals.db, { actor: viewer, action: 'finding.evidence_added', targetType: 'finding', targetId: finding.id, collectionId: finding.collection_id });
		return { saved: true };
	},
	removeEvidence: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		const form = await event.request.formData();
		await reopenFor(event.locals.db, viewer, 'finding', finding);
		await run(event.locals.db, 'DELETE FROM evidence WHERE id = ? AND finding_id = ?', [text(form, 'id', 40), finding.id]);
		return { saved: true };
	},
	submit: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		const db = event.locals.db;
		const sources = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM evidence WHERE finding_id = ?', [finding.id]);
		if (!sources?.n) return fail(400, { problem: 'A finding needs at least one source.' });
		await submitFor(db, viewer, 'finding', finding);
		return { saved: true };
	},
	approve: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		const result = await approveFor(event.locals.db, viewer, 'finding', finding, seenRevision(await event.request.formData()));
		if (!result.ok) return fail(400, { problem: result.reason });
		return { saved: true };
	},
	unpublish: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		await unpublishFor(event.locals.db, viewer, 'finding', finding);
		return { saved: true };
	},
	remove: async (event) => {
		const { finding, viewer } = await loadFinding(event);
		await run(event.locals.db, 'DELETE FROM finding WHERE id = ?', [finding.id]);
		await record(event.locals.db, { actor: viewer, action: 'finding.deleted', targetType: 'finding', targetId: finding.id, collectionId: finding.collection_id });
		redirect(303, '/desk/findings');
	}
};
