import { redirect } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { deskExhibit } from '#lib/server/exhibit-desk.ts';
import { audienceOf, exhibitFor } from '#lib/server/exhibits.ts';
import type { PageServerLoad } from './$types';

/** The room as the people it is for will see it, before it is published. */
export const load: PageServerLoad = async (event) => {
	const { exhibit, db } = await deskExhibit(event);
	const collection = (await one<{ slug: string; title: string }>(db, 'SELECT slug, title FROM collection WHERE id = ?', [exhibit.collection_id]))!;
	const shown = await exhibitFor(db, audienceOf(exhibit), exhibit, collection);
	if (!shown.room) redirect(303, `/desk/exhibits/${exhibit.id}/preview`);
	return { id: exhibit.id, exhibit: shown };
};
