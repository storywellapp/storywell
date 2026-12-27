import { error, type RequestEvent } from '@sveltejs/kit';
import { phrase } from '#lib/i18n/say.ts';
import { permitOpens } from '#lib/server/access.ts';
import { record } from '#lib/server/audit.ts';
import { all, one, run, sha256Hex } from '#lib/server/db.ts';
import { limitStrict } from '#lib/server/guards.ts';
import type { PermitRow } from '#lib/server/rights.ts';
import { readDetails } from '#lib/shared/basis.ts';
import type { Actions, PageServerLoad } from './$types';

interface Asked {
	id: string;
	collection_id: string;
	item_id: string | null;
	name: string;
	body: string;
	status: string;
	details: string;
	created_at: number;
}

async function loadAsked(event: RequestEvent) {
	const asked = await one<Asked>(event.locals.db, "SELECT id, collection_id, item_id, name, body, status, details, created_at FROM request WHERE answer_hash = ? AND kind = 'use'", [await sha256Hex(event.params.token!)]);
	if (!asked) error(404, phrase('We could not find that.'));
	return asked;
}

/** The private page of somebody who asked to use something: what they asked, and what the stewards said. */
export const load: PageServerLoad = async (event) => {
	const { db } = event.locals;
	const asked = await loadAsked(event);
	const [collection, item, permit] = await Promise.all([
		one<{ slug: string; title: string }>(db, 'SELECT slug, title FROM collection WHERE id = ?', [asked.collection_id]),
		asked.item_id ? one<{ id: string; accession: string; title: string; status: string }>(db, 'SELECT id, accession, title, status FROM item WHERE id = ?', [asked.item_id]) : null,
		one<PermitRow>(db, 'SELECT * FROM permit WHERE request_id = ?', [asked.id])
	]);
	const files = permit && item && permitOpens(permit, item) ? await all<{ id: string; name: string; size: number }>(db, "SELECT file.id, file.name, blob.size FROM file JOIN blob ON blob.sha256 = file.sha256 WHERE file.item_id = ? AND file.role = 'original' ORDER BY file.sort", [item.id]) : [];
	return {
		asked: { name: asked.name, body: asked.body, status: asked.status, created_at: asked.created_at, details: readDetails(asked.details) },
		collection,
		// Its name was on the page they asked from. A withdrawn item keeps its number and nothing else.
		item: item && { accession: item.accession, title: item.status === 'published' ? item.title : '' },
		permit: permit && {
			answer: permit.answer,
			words: permit.words,
			credit: permit.credit_line,
			ends_at: permit.ends_at,
			ended: permit.ends_at !== null && permit.ends_at < Date.now(),
			taken_back: permit.taken_back_at !== null,
			given_at: permit.given_at
		},
		files,
		url: event.url.origin + event.url.pathname,
		token: event.params.token
	};
};

export const actions: Actions = {
	/** They no longer need an answer. What they wrote goes away with the question. */
	cancel: async (event) => {
		await limitStrict(event, 'asked');
		const asked = await loadAsked(event);
		if (asked.status !== 'open') return { done: true };
		await run(event.locals.db, "UPDATE request SET status = 'done', decision = 'They no longer need an answer.', name = '', contact = NULL, body = '', details = '{}', decided_at = ? WHERE id = ?", [Date.now(), asked.id]);
		await record(event.locals.db, { action: 'request.cancelled', targetType: 'request', targetId: asked.id, collectionId: asked.collection_id });
		return { done: true };
	}
};
