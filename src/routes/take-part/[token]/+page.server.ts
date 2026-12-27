import { one } from '#lib/server/db.ts';
import { findGatheringLink } from '#lib/server/gatherings.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const link = await findGatheringLink(locals.db, params.token);
	if (!link) return { open: false as const };
	const about = await one<{ title: string; date_text: string; collection: string; group_name: string | null }>(
		locals.db,
		`SELECT gathering.title, gathering.date_text, collection.title AS collection, circle.name AS group_name
		 FROM gathering JOIN collection ON collection.id = gathering.collection_id LEFT JOIN circle ON circle.id = gathering.circle_id WHERE gathering.id = ?`,
		[link.gathering_id]
	);
	return {
		open: true as const,
		token: params.token,
		words: link.words,
		files: link.allow_files === 1,
		title: about!.title,
		date_text: about!.date_text,
		collectionTitle: about!.collection,
		group: about!.group_name
	};
};
