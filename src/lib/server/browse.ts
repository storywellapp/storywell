import type { Viewer } from './access.ts';
import { countIn } from './front.ts';
import { facets, listItems } from './items.ts';
import { seriesSlug } from '../shared/series.ts';

export const VIEWS = ['wall', 'list', 'time'] as const;
const PAGE_SIZE = 60;

/** What someone sees while looking through one collection or all of them, from the choices in the address. */
export async function browse(db: D1Database, viewer: Viewer, ids: string[], query: URLSearchParams) {
	const view = VIEWS.find((one) => one === query.get('view')) ?? 'wall';
	const kind = query.get('kind') || undefined;
	const subject = query.get('subject') || undefined;
	const series = query.get('series') || undefined;
	const asked = Number(query.get('decade'));
	const decadeStart = Number.isInteger(asked) && asked > 0 ? asked : undefined;
	const page = Math.max(1, Math.min(10000, Math.floor(Number(query.get('page'))) || 1));
	const choices = await facets(db, viewer, ids);
	// A series nobody here can see matches nothing, and does not say why.
	const chosen = series ? choices.series.find((group) => group.slug === seriesSlug(series)) : undefined;
	const [items, total] = await Promise.all([
		listItems(db, viewer, {
			collections: ids,
			kind,
			subject,
			decadeStart,
			series: series ? (chosen?.names ?? []) : undefined,
			order: view === 'time' || (view === 'list' && !query.get('order')) ? 'date' : 'added',
			limit: PAGE_SIZE + 1,
			offset: (page - 1) * PAGE_SIZE
		}),
		countIn(db, viewer, ids)
	]);
	return {
		items: items.slice(0, PAGE_SIZE),
		hasMore: items.length > PAGE_SIZE,
		total,
		page,
		view,
		filters: { kind: kind ?? '', subject: subject ?? '', series: chosen?.slug ?? series ?? '', decade: decadeStart ? String(decadeStart) : '' },
		choices
	};
}
export type Browsing = Awaited<ReturnType<typeof browse>>;
