import { json } from '@sveltejs/kit';
import { deskExhibit } from '#lib/server/exhibit-desk.ts';
import { searchToPick } from '#lib/server/exhibits.ts';
import type { RequestHandler } from './$types';

/** The item picker asks here as the steward types. */
export const GET: RequestHandler = async (event) => {
	const { exhibit, db } = await deskExhibit(event);
	const query = event.url.searchParams;
	return json(
		await searchToPick(db, exhibit, {
			q: (query.get('q') ?? '').slice(0, 200),
			only: (['pictures', 'recordings'] as const).find((only) => only === query.get('only')) ?? '',
			page: Math.min(1000, Math.max(0, Math.floor(Number(query.get('page'))) || 0))
		})
	);
};
