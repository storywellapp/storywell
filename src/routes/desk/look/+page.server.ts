import { ANONYMOUS } from '#lib/server/access.ts';
import { openingPictures } from '#lib/server/front.ts';
import { requireOwner } from '#lib/server/guards.ts';
import { frontExhibits, saveLook } from '#lib/server/look.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	requireOwner(event);
	const { db } = event.locals;
	const { collections } = await event.parent();
	// Only pictures that every visitor may see can stand at the top of the home page.
	const [exhibits, pictures] = await Promise.all([frontExhibits(db), openingPictures(db, ANONYMOUS, collections, [], 48)]);
	return { exhibits, pictures: pictures.map((item) => ({ accession: item.accession, title: item.title, id: item.image!.id })) };
};

export const actions: Actions = { save: saveLook };
