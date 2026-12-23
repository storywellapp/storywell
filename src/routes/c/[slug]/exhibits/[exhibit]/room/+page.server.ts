import { error, redirect } from '@sveltejs/kit';
import { collectionBySlug } from '#lib/server/collections.ts';
import { exhibitFor, findExhibit } from '#lib/server/exhibits.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

/** The same exhibit, seen by the same reader, as rooms. Whoever may not see the exhibit learns nothing here either. */
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const collection = await collectionBySlug(locals.db, params.slug);
	const row = await findExhibit(locals.db, locals.viewer, params.exhibit, collection);
	if (!row) error(404, 'We could not find that.');
	const exhibit = await exhibitFor(locals.db, locals.viewer, row, collection);
	if (!exhibit.room) redirect(303, exhibit.path);
	return inTheirLanguage({ locals, url }, { exhibit, open: row.status === 'published' && row.access === 'public', address: `${url.origin}${exhibit.path}` });
};
