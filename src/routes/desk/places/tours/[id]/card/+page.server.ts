import { all } from '#lib/server/db.ts';
import { qrPath } from '#lib/server/qr.ts';
import { deskTour, stopsForDesk } from '#lib/server/tour-desk.ts';
import type { PageServerLoad } from './$types';

/** What to photograph and record at each stop, to print and take along. */
export const load: PageServerLoad = async (event) => {
	const { viewer, tour, db } = await deskTour(event);
	const [stops, places] = await Promise.all([
		stopsForDesk(db, viewer, tour),
		all<{ id: string; name: string; precision: string; lat: number | null; lng: number | null }>(db, 'SELECT id, name, precision, lat, lng FROM place WHERE collection_id = ?', [tour.collection_id])
	]);
	return {
		tour: { id: tour.id, title: tour.title },
		stops: stops.map((stop, index) => {
			const place = places.find(({ id }) => id === stop.place_id);
			const has = (role: string) => stop.pictures.find((picture) => picture.role === role);
			return {
				n: index + 1,
				title: stop.title || place?.name || '',
				place: place?.name ?? '',
				// Paper gets lost, so a place kept off maps is not written on it either.
				point: place?.precision === 'exact' && place.lat !== null ? `${place.lat.toFixed(5)}, ${place.lng!.toFixed(5)}` : '',
				hidden: place?.precision === 'hidden',
				landmark: stop.landmark,
				onward: stop.onward,
				voice: stop.voice?.item.title ?? '',
				then: has('then')?.item ?? null,
				now: Boolean(has('now')),
				around: Boolean(has('around')),
				pictures: stop.pictures.filter((picture) => picture.role === 'picture').length,
				qr: qrPath(`${event.url.origin}/desk/places/tours/${tour.id}#stop-${index + 1}`)
			};
		})
	};
};
