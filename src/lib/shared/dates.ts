import { localeOf } from '../i18n/languages.ts';
import { english, type Translate } from '../i18n/say.ts';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Whole words only, so that "maybe 1893" is not in May. */
const MONTH = /(?<![a-z])(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])/;

const number = (year: number, month = 1, day = 1) =>
	year * 10000 + (month >= 1 && month <= 12 ? month : 1) * 100 + (month >= 1 && month <= 12 && day >= 1 && day <= 31 ? day : 1);

/**
 * Turns the date as a person wrote it into a number for sorting: YYYYMMDD, the
 * beginning of the time it names. Accepts what archives really contain: "1893",
 * "c1890", "1890s", "March 1893", "14 Mar. 1893", "3/14/1893", "1893-03-14",
 * "1890-95", "[189-?]", "19th century", "undated". Returns null when no year can
 * be found. The original text is always kept.
 */
export function dateSort(text: string): number | null {
	const value = text.trim().toLowerCase();
	const iso = value.match(/(?<!\d)(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?!\d)/);
	// "1890-95" is a span of years, and not a month.
	if (iso && Number(iso[2]) >= 1 && Number(iso[2]) <= 12) return number(Number(iso[1]), Number(iso[2]), Number(iso[3] ?? 1));

	const slashes = value.match(/(?<!\d)(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/);
	if (slashes) {
		const [first, second, year] = slashes.slice(1).map(Number);
		// The month comes first, as in the United States, unless it cannot.
		return first > 12 ? number(year, second, first) : number(year, first, second);
	}

	const year = value.match(/(?<!\d)(?!0000)(\d{4})(?!\d)/);
	if (!year) {
		const decade = value.match(/(?<!\d)(1\d{2}|20\d)[-_?x](?!\d)/);
		if (decade) return number(Number(decade[1]) * 10);
		const century = value.match(/(?<!\d)(1\d|2[01])(?:st|th)[ -]?c(?:ent(?:ury|\.)?|\.)?(?![a-z])/);
		return century ? number((Number(century[1]) - 1) * 100) : null;
	}

	const month = value.match(MONTH);
	if (!month) return number(Number(year[1]));
	const day = value.match(/(?<!\d)(\d{1,2})(?:st|nd|rd|th)?(?![\da-z])/);
	return number(Number(year[1]), MONTHS.indexOf(month[1].slice(0, 3)) + 1, Number(day?.[1] ?? 1));
}

export function decade(sort: number | null): string | null {
	if (sort === null) return null;
	return `${Math.floor(sort / 100000) * 10}s`;
}

/** "1950s" in the language of the page. */
export const decadeWords = (year: number | string, t: Translate = english): string => t('{year}s', { year });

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

/** No browser has the names of the months in Haitian Creole. */
const CREOLE_MONTHS = ['janvye', 'fevriye', 'mas', 'avril', 'me', 'jen', 'jiyè', 'out', 'septanm', 'oktòb', 'novanm', 'desanm'];

function day(ms: number, timeZone: string, lang: string): string {
	const date = new Date(ms);
	if (lang !== 'ht') return date.toLocaleDateString(localeOf(lang), { year: 'numeric', month: 'long', day: 'numeric', timeZone });
	const [m, d, y] = date.toLocaleDateString('en-US', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone }).split('/').map(Number);
	return `${d === 1 ? '1ye' : d} ${CREOLE_MONTHS[m - 1]} ${y}`;
}

/** The day something happened, where the archive is. */
export function formatDay(ms: number, lang = 'en'): string {
	return day(ms, zone, lang);
}

/** A day that someone chose from a calendar. It is kept as midnight UTC and is the same day everywhere. */
export function formatChosenDay(ms: number, lang = 'en'): string {
	return day(ms, 'UTC', lang);
}

/** "2026-10-12" as a person would write it. Anything else stays as it was typed. */
export function spokenDate(text: string, lang = 'en'): string {
	const [, y, m, d] = text.match(/^(\d{4})-(\d\d)-(\d\d)$/) ?? [];
	return y ? formatChosenDay(Date.UTC(+y, +m - 1, +d), lang) : text;
}

export function formatMoment(ms: number, lang = 'en'): string {
	return new Date(ms).toLocaleString(localeOf(lang), {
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
