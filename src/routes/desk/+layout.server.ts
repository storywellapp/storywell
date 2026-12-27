import { redirect } from '@sveltejs/kit';
import { canContribute, isSteward } from '#lib/server/access.ts';
import { all, one, placeholders } from '#lib/server/db.ts';
import { requireMember } from '#lib/server/guards.ts';
import { readFeatures } from '#lib/server/collections.ts';
import { waitingFor } from '#lib/server/safe-key.ts';
import { isTranslated } from '#lib/shared/translation.ts';
import type { LayoutServerLoad } from './$types';

const COOKIE = 'sw_desk_collection';

/** The pages about one thing. Such a page belongs to that thing's collection, wherever it was opened from. */
const ABOUT_ONE: Record<string, string> = {
	items: 'item', stories: 'story', exhibits: 'exhibit', findings: 'finding', names: 'person', places: 'place',
	'places/tours': 'tour', import: 'import_batch', requests: 'request', deposits: 'deposit', rights: 'permission', gatherings: 'gathering'
};

export const load: LayoutServerLoad = async (event) => {
	const viewer = requireMember(event);
	const ids = [...viewer.steward, ...viewer.contributor];
	if (ids.length === 0 && !viewer.isOwner) redirect(303, '/account');

	const mine = await all<{ id: string; slug: string; title: string; second_review: number; prefix: string; features: string; kind: string; embed_sites: string; clean_files: number }>(
		event.locals.db,
		`SELECT id, slug, title, second_review, prefix, features, kind, embed_sites, clean_files FROM collection WHERE id IN (${placeholders(ids)}) ORDER BY title COLLATE NOCASE`,
		ids
	);

	const params = event.params as { id?: string; kind?: string };
	const translating = event.route.id === '/desk/translations/[kind]/[id]' && isTranslated(params.kind ?? '') ? params.kind! : '';
	const table = translating || ABOUT_ONE[/^\/desk\/(.+?)\/\[id\]/.exec(event.route.id ?? '')?.[1] ?? ''];
	const home = table && (await one<{ collection_id: string }>(event.locals.db, `SELECT ${table === 'collection' ? 'id' : 'collection_id'} AS collection_id FROM ${table} WHERE id = ?`, [params.id!]));
	const wanted = (home && home.collection_id) || (event.url.searchParams.get('c') ?? event.cookies.get(COOKIE));
	const active = mine.find((c) => c.id === wanted) ?? mine[0] ?? null;
	if (active && active.id !== event.cookies.get(COOKIE)) {
		event.cookies.set(COOKIE, active.id, {
			path: '/desk',
			httpOnly: true,
			sameSite: 'lax',
			secure: event.url.protocol === 'https:'
		});
	}

	return {
		waiting: await waitingFor(event.locals.db, viewer),
		mine,
		active,
		isSteward: active ? isSteward(viewer, active.id) : false,
		canAdd: active ? canContribute(viewer, active.id) : false,
		isOwner: viewer.isOwner,
		features: readFeatures(active?.features)
	};
};
