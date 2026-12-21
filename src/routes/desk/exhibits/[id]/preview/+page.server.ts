import { one } from '#lib/server/db.ts';
import { deskExhibit } from '#lib/server/exhibit-desk.ts';
import { audienceOf, exhibitFor } from '#lib/server/exhibits.ts';
import type { PageServerLoad } from './$types';

/** The exhibit as the people it is for will see it, whatever the steward may see. */
export const load: PageServerLoad = async (event) => {
	const { exhibit, db } = await deskExhibit(event);
	const collection = (await one<{ slug: string; title: string }>(db, 'SELECT slug, title FROM collection WHERE id = ?', [exhibit.collection_id]))!;
	const circle = exhibit.access === 'circle' ? await one<{ name: string }>(db, 'SELECT name FROM circle WHERE id = ?', [exhibit.circle_id]) : null;
	return {
		id: exhibit.id,
		exhibit: await exhibitFor(db, audienceOf(exhibit), exhibit, collection),
		audience: exhibit.access === 'public' ? 'a visitor' : exhibit.access === 'stewards' ? 'a steward' : `someone in ${circle?.name ?? 'the circle'}`,
		status: exhibit.status
	};
};
