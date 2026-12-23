import { ANONYMOUS, canSeeEntity, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, one, run } from './db.ts';
import { stopsFor, type PlaceRow, type TourRow } from './places.ts';
import { reopenFor } from './review.ts';
import { shownPoint } from '../shared/geo.ts';
import { layRoute, near, readLegs, straightLeg, type Leg, type RouteLeg, type RoutePoint, type Spot } from '../shared/route.ts';

/** A bend this close to a place that is hidden would point at it. In meters. */
const TOO_CLOSE = 200;

/**
 * The stops the route joins, in order: those a stranger can see at their exact
 * spot. The way is found between these alone, so nothing about it depends on a
 * place that is hidden, approximate or not yet published.
 */
async function routePoints(db: D1Database, tourId: string): Promise<RoutePoint[]> {
	const stops = await stopsFor(db, ANONYMOUS, tourId);
	return stops.flatMap(({ place: { id, point } }) => (point && !point.approximate ? [{ id, lat: point.lat, lng: point.lng }] : [])).filter(({ id }, i, all) => all[i - 1]?.id !== id);
}

interface RouteRow {
	points: string;
	legs: string;
	drawn_at: number;
}
function read<T>(text: string | null | undefined, otherwise: T): T {
	try {
		return text ? (JSON.parse(text) as T) : otherwise;
	} catch {
		return otherwise;
	}
}

/** The kept steps that still join the same two stops where they were. The rest are straight lines between public points. */
function fresh(points: RoutePoint[], row: Pick<RouteRow, 'points' | 'legs'> | null): { legs: Leg[]; missing: number } {
	const was = read<RoutePoint[]>(row?.points, []);
	const kept = read<Leg[]>(row?.legs, []).map((leg, i) => ({ leg, from: was[i], to: was[i + 1] }));
	const same = (a: RoutePoint | undefined, b: RoutePoint) => a?.id === b.id && a.lat === b.lat && a.lng === b.lng;
	let missing = 0;
	const legs = points.slice(1).map((to, i) => {
		const found = kept.findIndex((one) => same(one.from, points[i]) && same(one.to, to));
		if (found >= 0) return kept.splice(found, 1)[0].leg;
		missing++;
		return straightLeg(points[i], to);
	});
	return { legs, missing };
}

/** The way for a tour's page. With nothing drawn yet, it goes straight from stop to stop. */
export async function routeFor(db: D1Database, tourId: string): Promise<{ route: Spot[] | null; legs: RouteLeg[] }> {
	const [points, row] = await Promise.all([routePoints(db, tourId), one<RouteRow>(db, 'SELECT points, legs FROM tour_route WHERE tour_id = ?', [tourId])]);
	return layRoute(fresh(points, row).legs);
}

/** What the Desk shows about it: how many steps are not drawn yet, and the steps themselves. */
export async function routeForDesk(db: D1Database, tourId: string) {
	const [points, row] = await Promise.all([
		routePoints(db, tourId),
		one<RouteRow>(db, 'SELECT points, legs, drawn_at FROM tour_route WHERE tour_id = ?', [tourId])
	]);
	const { legs, missing } = fresh(points, row);
	return { points, legs, missing, drawnAt: row?.drawn_at ?? null };
}
export type DeskRoute = Awaited<ReturnType<typeof routeForDesk>>;

export async function saveRoute(db: D1Database, viewer: Viewer, tour: TourRow, sent: unknown): Promise<{ ok: true; movedToReview: boolean } | { ok: false; reason: string }> {
	const points = await routePoints(db, tour.id);
	const legs = points.length > 1 ? readLegs(sent, points) : null;
	if (!legs) return { ok: false, reason: 'The stops have changed since this was opened. Reload the page and try again.' };
	// A bend a steward made by hand must not point at what the archive keeps to itself.
	const places = await all<PlaceRow>(db, 'SELECT place.* FROM place WHERE collection_id = ? AND lat IS NOT NULL AND lng IS NOT NULL', [tour.collection_id]);
	const quiet = places.filter((place) => {
		const shown = canSeeEntity(ANONYMOUS, place) ? shownPoint(place.precision, place.lat, place.lng) : null;
		return !shown || shown.approximate;
	});
	for (const [i, { via }] of legs.entries()) {
		if (!via.some((spot) => quiet.some((place) => near(spot, [place.lng!, place.lat!], TOO_CLOSE)))) continue;
		return { ok: false, reason: `Part ${i + 1} was pulled close to a place that visitors cannot see, and the bend would point at it. Move it further away, or let that part follow the streets.` };
	}
	const movedToReview = await reopenFor(db, viewer, 'tour', tour);
	await run(
		db,
		`INSERT INTO tour_route (tour_id, points, legs, drawn_by, drawn_at) VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (tour_id) DO UPDATE SET points = excluded.points, legs = excluded.legs, drawn_by = excluded.drawn_by, drawn_at = excluded.drawn_at`,
		[tour.id, JSON.stringify(points), JSON.stringify(legs), viewer.memberId, Date.now()]
	);
	await record(db, { actor: viewer, action: 'route.drawn', targetType: 'tour', targetId: tour.id, collectionId: tour.collection_id, detail: { straight: legs.filter((leg) => leg.straight).length, legs: legs.length } });
	return { ok: true, movedToReview };
}
