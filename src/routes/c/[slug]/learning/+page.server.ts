import { error } from '@sveltejs/kit';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { learning } from '#lib/server/gatherings.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import { isNoteKind } from '#lib/shared/gatherings.ts';
import type { PageServerLoad } from './$types';

const names = (values: string[]) => [...new Map(values.filter(Boolean).map((value) => [value.toLowerCase(), value])).values()].sort((a, b) => a.localeCompare(b));

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	if (!readFeatures(collection.features).gatherings) error(404, 'We could not find that.');
	const every = await learning(locals.db, locals.viewer, collection.id);
	const asked = (key: string) => url.searchParams.get(key)?.trim() ?? '';
	const kind = asked('kind');
	const [topic, series] = [asked('about'), asked('part-of')];
	const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
	const notes = every.filter((note) => (!isNoteKind(kind) || note.kind === kind) && (!topic || same(note.topic, topic)) && (!series || same(note.series, series)));
	return inTheirLanguage(
		{ locals, url },
		{
			collection: { slug: collection.slug, title: collection.title },
			notes: notes.slice(0, 400).map(({ slug, ...note }) => ({ ...note, href: `/c/${collection.slug}/gatherings/${slug}` })),
			more: Math.max(0, notes.length - 400),
			topics: names(every.map((note) => note.topic)),
			series: names(every.map((note) => note.series)),
			chosen: { kind: isNoteKind(kind) ? kind : '', topic, series }
		}
	);
};
