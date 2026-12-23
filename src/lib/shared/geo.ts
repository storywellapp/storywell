import { english, phrase, type Translate } from '../i18n/say.ts';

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

export function compass(degrees: number, t: Translate = english): string {
	const ways = [phrase('north'), phrase('northeast'), phrase('east'), phrase('southeast'), phrase('south'), phrase('southwest'), phrase('west'), phrase('northwest')];
	return t(ways[Math.round(degrees / 45) % 8]);
}

/** Closer than this, in meters, is "here". Further than FAR, a distance no longer helps. */
export const HERE = 60 / 3.28084;
export const FAR = 80000;

/** In plain words, in feet and miles, since most users will be walking in the US. */
export function describeDistance(meters: number, t: Translate = english): string {
	if (meters > FAR) return t('far from here');
	const feet = meters * 3.28084;
	if (meters < HERE) return t('here');
	if (feet < 1000) return t('{n} feet', { n: Math.round(feet / 10) * 10 });
	const miles = meters / 1609.34;
	return t('{n} miles', { n: miles < 10 ? miles.toFixed(1) : t.number(Math.round(miles)) });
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
