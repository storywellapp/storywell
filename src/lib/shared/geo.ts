export interface Point {
	lat: number;
	lng: number;
}

const EARTH = 6371000;

/** Distance along the ground, in meters. */
export function distance(a: Point, b: Point): number {
	const rad = Math.PI / 180;
	const dLat = (b.lat - a.lat) * rad;
	const dLng = (b.lng - a.lng) * rad;
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
	return 2 * EARTH * Math.asin(Math.sqrt(h));
}

/** Compass direction from a to b, in degrees from north. */
export function bearing(a: Point, b: Point): number {
	const rad = Math.PI / 180;
	const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
	const x =
		Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
	return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function compass(degrees: number): string {
	return ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(degrees / 45) % 8];
}

/** In plain words, in feet and miles, since most users will be walking in the US. */
export function describeDistance(meters: number): string {
	if (meters > 80000) return 'far from here';
	const feet = meters * 3.28084;
	if (feet < 60) return 'here';
	if (feet < 1000) return `${Math.round(feet / 10) * 10} feet`;
	const miles = meters / 1609.34;
	return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} miles`;
}

/**
 * What a visitor may learn about where a place is. Exact places keep their
 * point. Approximate places are rounded to about a kilometer. Hidden places
 * have no point at all.
 */
export function shownPoint(precision: string, lat: number | null, lng: number | null): (Point & { approximate: boolean }) | null {
	if (lat === null || lng === null || precision === 'hidden') return null;
	if (precision === 'approximate') {
		return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100, approximate: true };
	}
	return { lat, lng, approximate: false };
}

export function validCoordinates(lat: number, lng: number): boolean {
	return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}
