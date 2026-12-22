import { error, type RequestEvent } from '@sveltejs/kit';
import { isSteward } from './access.ts';
import { one } from './db.ts';
import type { ExhibitRow } from './exhibits.ts';
import { requireMember } from './guards.ts';

/** The exhibit in this address, for one of its stewards. To anyone else it does not exist. */
export async function deskExhibit(event: RequestEvent) {
	const viewer = requireMember(event);
	const exhibit = await one<ExhibitRow>(event.locals.db, 'SELECT * FROM exhibit WHERE id = ?', [event.params.id ?? '']);
	if (!exhibit || !isSteward(viewer, exhibit.collection_id)) error(404, 'We could not find that.');
	return { viewer, exhibit, db: event.locals.db };
}
