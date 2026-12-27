import { phrase } from '#lib/i18n/say.ts';
import { error, fail, redirect } from '@sveltejs/kit';
import { canSeeRecord, loadItemCircles } from '#lib/server/access.ts';
import { sendAlerts } from '#lib/server/alerts.ts';
import { record } from '#lib/server/audit.ts';
import { newId, one, randomToken, run, sha256Hex } from '#lib/server/db.ts';
import { limitStrict, text } from '#lib/server/guards.ts';
import type { ItemRow } from '#lib/server/items.ts';
import { creditOf, PURPOSES, WISHES, type RequestDetails } from '#lib/shared/basis.ts';
import { freeToUse, rightsLabel, rightsUri } from '#lib/shared/vocab.ts';
import type { Actions, PageServerLoad } from './$types';

const KINDS = ['access', 'correction', 'removal', 'note', 'use', 'rights'] as const;
type Kind = (typeof KINDS)[number];

async function resolveTarget(locals: App.Locals, accession: string | null, slug: string | null) {
	if (accession) {
		const item = await one<ItemRow>(locals.db, 'SELECT * FROM item WHERE accession = ?', [accession]);
		if (!item) return null;
		const circles = await loadItemCircles(locals.db, item.id);
		if (!canSeeRecord(locals.viewer, item, circles)) return null;
		return { collectionId: item.collection_id, itemId: item.id, title: item.title, accession: item.accession, item };
	}
	if (slug) {
		const collection = await one<{ id: string; title: string }>(locals.db, 'SELECT id, title FROM collection WHERE slug = ?', [slug]);
		if (collection) return { collectionId: collection.id, itemId: null, title: collection.title, accession: null, item: null };
	}
	const first = await one<{ id: string; title: string }>(locals.db, 'SELECT id, title FROM collection WHERE listed = 1 ORDER BY created_at LIMIT 1');
	return first ? { collectionId: first.id, itemId: null, title: first.title, accession: null, item: null } : null;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const target = await resolveTarget(locals, url.searchParams.get('item'), url.searchParams.get('collection'));
	if (!target) error(404, phrase('We could not find that.'));
	const kindParam = url.searchParams.get('kind') as Kind;
	const kind = KINDS.includes(kindParam) ? kindParam : 'correction';
	const collection = kind === 'use' || kind === 'rights' ? await one<{ slug: string; title: string; use_words: string; legal_contact: string }>(locals.db, 'SELECT slug, title, use_words, legal_contact FROM collection WHERE id = ?', [target.collectionId]) : null;
	return {
		kind,
		// What the archive says already. For many things nobody needs to ask.
		known: collection && {
			slug: collection.slug,
			words: collection.use_words,
			legal: collection.legal_contact,
			rights: target.item ? { label: rightsLabel(target.item.rights), uri: rightsUri(target.item.rights), free: freeToUse(target.item.rights) } : null,
			credit: target.item ? creditOf(target.item, collection.title, locals.site.name) : ''
		},
		title: target.title,
		accession: target.accession,
		slug: url.searchParams.get('collection') ?? ''
	};
};

export const actions: Actions = {
	default: async (event) => {
		await limitStrict(event, 'ask');
		const form = await event.request.formData();
		// People never fill this in. Automated scripts usually do.
		if (text(form, 'website')) return { sent: true };

		const target = await resolveTarget(event.locals, text(form, 'item', 40) || null, text(form, 'collection', 80) || null);
		if (!target) return fail(404, { problem: phrase('We could not find that.') });
		const kindValue = text(form, 'kind', 20) as Kind;
		const kind = KINDS.includes(kindValue) ? kindValue : 'correction';
		const body = text(form, 'body', 8000);
		if (!body) return fail(400, { problem: phrase('Please write something first.') });

		const name = text(form, 'name', 120);
		if (kind === 'use' && !name) return fail(400, { problem: phrase('Please say who is asking, so that the answer can name you.') });
		const pick = <Value extends string>(key: string, among: readonly Value[]) => among.find((value) => value === text(form, key, 20));
		const details: RequestDetails =
			kind === 'use'
				? { purpose: pick('purpose', PURPOSES.map(([value]) => value)), where: text(form, 'where', 300), when: text(form, 'when', 120), sold: pick('sold', ['yes', 'no'] as const) }
				: kind === 'rights'
					? { wish: pick('wish', WISHES.map(([value]) => value)) }
					: {};
		// Whoever asks to use something gets a private page where the answer appears, so nobody has to leave an address.
		const token = kind === 'use' ? randomToken() : null;

		const id = newId();
		await run(
			event.locals.db,
			`INSERT INTO request (id, collection_id, item_id, kind, name, contact, relation, body, about_me, shown_in, created_at, details, answer_hash)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			[
				id,
				target.collectionId,
				target.itemId,
				kind,
				name,
				text(form, 'contact', 200) || null,
				text(form, 'relation', 200),
				body,
				kind === 'correction' && form.get('about_me') === 'on' ? 1 : 0,
				event.locals.t.lang,
				Date.now(),
				JSON.stringify(details),
				token && (await sha256Hex(token))
			]
		);
		await record(event.locals.db, {
			action: 'request.received',
			targetType: 'request',
			targetId: id,
			collectionId: target.collectionId,
			detail: { kind, shown_in: event.locals.t.lang }
		});
		// The person asking does not wait for the stewards' email to go.
		const sending = sendAlerts(event.locals.env, { daily: false }).catch((problem) => console.error(problem));
		const later = (event.platform as { ctx?: ExecutionContext } | undefined)?.ctx;
		if (later) later.waitUntil(sending);
		else await sending;
		if (token) redirect(303, `/ask/${token}`);
		return { sent: true };
	}
};
