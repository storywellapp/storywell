import { collectionBySlug } from '#lib/server/collections.ts';
import { countItems, facets, listItems } from '#lib/server/items.ts';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 60;

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const collection = await collectionBySlug(db, params.slug);
	const query = url.searchParams;
	const view = (['wall', 'list', 'time'] as const).find((v) => v === query.get('view')) ?? 'wall';
	const kind = query.get('kind') || undefined;
	const subject = query.get('subject') || undefined;
	const decadeParam = Number(query.get('decade'));
	const decadeStart = Number.isInteger(decadeParam) && decadeParam > 0 ? decadeParam : undefined;
	const page = Math.max(1, Number(query.get('page')) || 1);

	const [items, total, choices] = await Promise.all([
		listItems(db, viewer, {
			collectionId: collection.id,
			kind,
			subject,
			decadeStart,
			order: view === 'wall' ? 'added' : 'date',
			limit: PAGE_SIZE + 1,
			offset: (page - 1) * PAGE_SIZE
		}),
		countItems(db, viewer, collection.id),
		facets(db, viewer, collection.id)
	]);

	return {
		collection: {
			slug: collection.slug,
			title: collection.title,
			summary: collection.summary,
			statement: collection.statement
		},
		items: items.slice(0, PAGE_SIZE),
		hasMore: items.length > PAGE_SIZE,
		total,
		page,
		view,
		filters: { kind: kind ?? '', subject: subject ?? '', decade: decadeStart ? String(decadeStart) : '' },
		choices
	};
};
