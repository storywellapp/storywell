import { entityClause } from '#lib/server/access.ts';
import { collectionBySlug, readFeatures } from '#lib/server/collections.ts';
import { all, one } from '#lib/server/db.ts';
import { listExhibits } from '#lib/server/exhibits.ts';
import { guideIsPublic } from '#lib/server/finding-aids.ts';
import { countItems, facets, listItems } from '#lib/server/items.ts';
import { seriesSlug } from '#lib/shared/series.ts';
import { startingPoint } from '#lib/shared/starting-points.ts';
import type { PageServerLoad } from './$types';

const PAGE_SIZE = 60;

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const collection = await collectionBySlug(db, params.slug);
	const query = url.searchParams;
	const view = (['wall', 'list', 'time'] as const).find((v) => v === query.get('view')) ?? 'wall';
	const kind = query.get('kind') || undefined;
	const subject = query.get('subject') || undefined;
	const series = query.get('series') || undefined;
	const decadeParam = Number(query.get('decade'));
	const decadeStart = Number.isInteger(decadeParam) && decadeParam > 0 ? decadeParam : undefined;
	const page = Math.max(1, Number(query.get('page')) || 1);

	const features = readFeatures(collection.features);
	const storyAccess = entityClause(viewer, 'story');
	const placeAccess = entityClause(viewer, 'place');
	const tourAccess = entityClause(viewer, 'tour');
	const choices = await facets(db, viewer, collection.id);
	// A series nobody here can see matches nothing, and does not say why.
	const chosenSeries = series ? choices.series.find((group) => group.slug === seriesSlug(series)) : undefined;
	const [items, total, stories, places, tours, exhibits, guide] = await Promise.all([
		listItems(db, viewer, {
			collectionId: collection.id,
			kind,
			subject,
			decadeStart,
			series: series ? (chosenSeries?.names ?? []) : undefined,
			order: view === 'wall' ? 'added' : 'date',
			limit: PAGE_SIZE + 1,
			offset: (page - 1) * PAGE_SIZE
		}),
		countItems(db, viewer, collection.id),
		features.stories
			? all<{ slug: string; title: string; summary: string }>(
					db,
					`SELECT slug, title, summary FROM story WHERE collection_id = ? AND status = 'published' AND ${storyAccess.sql}
					 ORDER BY published_at DESC LIMIT 3`,
					[collection.id, ...storyAccess.params]
				)
			: [],
		features.places
			? one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM place WHERE collection_id = ? AND status = 'published' AND ${placeAccess.sql}`, [
					collection.id,
					...placeAccess.params
				])
			: null,
		features.places
			? one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM tour WHERE collection_id = ? AND status = 'published' AND ${tourAccess.sql}`, [
					collection.id,
					...tourAccess.params
				])
			: null,
		listExhibits(db, viewer, collection, { published: true, limit: 3 }),
		guideIsPublic(db, collection.id)
	]);

	return {
		collection: {
			slug: collection.slug,
			title: collection.title,
			summary: collection.summary,
			statement: collection.statement,
			seriesWord: startingPoint(collection.kind).seriesWord
		},
		features,
		items: items.slice(0, PAGE_SIZE),
		hasMore: items.length > PAGE_SIZE,
		total,
		page,
		view,
		filters: { kind: kind ?? '', subject: subject ?? '', series: chosenSeries?.slug ?? '', decade: decadeStart ? String(decadeStart) : '' },
		choices,
		stories,
		exhibits,
		guide,
		places: places?.n ?? 0,
		tours: tours?.n ?? 0
	};
};
