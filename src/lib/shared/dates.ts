const MONTHS = [
	'january',
	'february',
	'march',
	'april',
	'may',
	'june',
	'july',
	'august',
	'september',
	'october',
	'november',
	'december'
];

/**
 * Turns the date as a person wrote it into a number for sorting: YYYYMMDD.
 * Accepts what archives really contain: "1893", "about 1890", "1890s",
 * "March 1893", "March 14, 1893", "1893-03-14", "1890-1895", "undated".
 * Returns null when no year can be found. The original text is always kept.
 */
export function dateSort(text: string): number | null {
	const value = text.trim().toLowerCase();
	const iso = value.match(/\b(\d{4})-(\d{2})(?:-(\d{2}))?\b/);
	if (iso) return Number(iso[1]) * 10000 + Number(iso[2]) * 100 + Number(iso[3] ?? 1);

	const year = value.match(/\b(\d{4})\b/);
	if (!year) return null;

	const monthIndex = MONTHS.findIndex((m) => value.includes(m) || value.includes(m.slice(0, 3) + '.'));
	if (monthIndex === -1) return Number(year[1]) * 10000 + 101;

	const day = value.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b(?!\d)/);
	return Number(year[1]) * 10000 + (monthIndex + 1) * 100 + Number(day?.[1] ?? 1);
}

export function decade(sort: number | null): string | null {
	if (sort === null) return null;
	return `${Math.floor(sort / 100000) * 10}s`;
}

// One installation is one archive, so its time zone can be kept here for every page.
let zone = 'UTC';

/** A time zone's name, such as America/New_York, if this computer knows it. */
export function knownTimeZone(name: unknown): string {
	try {
		return typeof name === 'string' && name ? new Intl.DateTimeFormat('en-US', { timeZone: name }).resolvedOptions().timeZone : '';
	} catch {
		return '';
	}
}

/** The root layout calls this before anything on the page is drawn. */
export function useTimeZone(name: string) {
	zone = knownTimeZone(name) || 'UTC';
}

const day = (ms: number, timeZone: string) => new Date(ms).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone });

/** The day something happened, where the archive is. */
export function formatDay(ms: number): string {
	return day(ms, zone);
}

/** A day that someone chose from a calendar. It is kept as midnight UTC and is the same day everywhere. */
export function formatChosenDay(ms: number): string {
	return day(ms, 'UTC');
}

export function formatMoment(ms: number): string {
	return new Date(ms).toLocaleString('en-US', {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		timeZone: zone,
		timeZoneName: 'short'
	});
}

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
	if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
	return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
