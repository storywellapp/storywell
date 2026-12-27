import { isLicense } from '../shared/vocab.ts';

/**
 * Reads the public record of something another place keeps, so that a steward can
 * point to it without typing it all again. It happens only when they press the
 * button, and only at the four places below, each at its own published address.
 * An address of any other kind is typed in by hand: a server that fetches
 * whatever it is told to can be sent to places it should not go.
 */
export interface Found {
	title: string;
	creator: string;
	date_text: string;
	place: string;
	summary: string;
	publisher: string;
	kind: string;
	/** Who keeps it. */
	source: string;
	source_url: string;
	rights: string;
	/** What the place itself writes about rights, word for word. */
	rights_note: string;
}

/** The Library of Congress can need more than ten seconds on a busy day. */
const PATIENCE = 25000;
const LARGEST = 3_000_000;

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** Words without the markup these records carry. It is only ever shown as text. */
export function plain(value: unknown, max: number): string {
	const first = Array.isArray(value) ? value.filter((one) => typeof one === 'string' || typeof one === 'number').join('; ') : value;
	if (typeof first !== 'string' && typeof first !== 'number') return '';
	return String(first)
		.slice(0, 20000)
		.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
			if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? whole;
			const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
			return point > 31 && point < 0x110000 ? String.fromCodePoint(point) : ' ';
		})
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, max);
}

/** Only an exact statement or a license of the version this archive offers becomes a status. The rest stays in their words. */
export function rightsFrom(words: string): string {
	const statement = /rightsstatements\.org\/(?:vocab|page)\/([A-Za-z-]+)\//.exec(words)?.[1];
	if (statement) return statement;
	if (/creativecommons\.org\/publicdomain\/zero\//i.test(words)) return 'CC0';
	const license = /creativecommons\.org\/licenses\/([a-z-]+)\/4\.0/i.exec(words)?.[1];
	const code = license ? `CC-${license.toUpperCase()}` : '';
	if (code && isLicense(code)) return code;
	if (/no known (copyright )?restrictions/i.test(words)) return 'NKC';
	return 'CNE';
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {});
const first = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);
const kindFrom = (words: string) => (/photo|still ?image/i.test(words) ? 'photograph' : /\bmaps?\b/i.test(words) ? 'map' : /audio|sound/i.test(words) ? 'audio' : /movie|video|moving ?image|film/i.test(words) ? 'video' : 'document');

interface Place {
	name: string;
	/** The address of the record as data, or null when the page is not about one thing. */
	record: (url: URL) => string | null;
	read: (json: Json, url: URL) => Omit<Found, 'source_url'> | null;
}

const PLACES: Record<string, Place> = {
	'www.loc.gov': {
		name: 'Library of Congress',
		record: (url) => (/^\/(item|resource)\/[\w.-]+/.test(url.pathname) ? `https://www.loc.gov/${url.pathname.split('/').slice(1, 3).join('/')}/?fo=json&at=item` : null),
		read: (json) => {
			const item = object(json.item);
			const rights = plain(item.rights_advisory || item.rights_information || first(item.rights), 1000);
			return {
				title: plain(item.title, 300),
				creator: plain(item.contributor_names, 300),
				date_text: plain(item.date, 120),
				place: plain(item.location, 300),
				summary: plain(item.summary || first(item.description), 500),
				publisher: '',
				kind: kindFrom(JSON.stringify([item.original_format, item.type]) ?? ''),
				source: plain(first(item.repository), 500) || 'Library of Congress',
				rights: rightsFrom(rights),
				rights_note: rights
			};
		}
	},
	'commons.wikimedia.org': {
		name: 'Wikimedia Commons',
		record: (url) => {
			const title = /^\/wiki\/(File:.+)$/.exec(url.pathname)?.[1];
			return title ? `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: 'query', titles: decodeURIComponent(title), prop: 'imageinfo', iiprop: 'extmetadata', format: 'json', formatversion: '2' })}` : null;
		},
		read: (json) => {
			const page = object(first(object(json.query).pages));
			const facts = object(object(first(page.imageinfo)).extmetadata);
			const fact = (key: string, max: number) => plain(object(facts[key]).value, max);
			if (!page.title || page.missing) return null;
			const rights = [fact('UsageTerms', 300), fact('LicenseUrl', 200)].filter(Boolean).join('. ');
			return {
				title: fact('ObjectName', 300) || plain(page.title, 300).replace(/^File:/, '').replace(/\.\w{2,5}$/, ''),
				creator: fact('Artist', 300),
				date_text: fact('DateTimeOriginal', 120),
				place: '',
				summary: fact('ImageDescription', 500),
				publisher: '',
				kind: 'photograph',
				source: fact('Credit', 400) ? `Wikimedia Commons. ${fact('Credit', 400)}` : 'Wikimedia Commons',
				rights: rightsFrom(rights),
				rights_note: rights
			};
		}
	},
	'archive.org': {
		name: 'Internet Archive',
		record: (url) => {
			const id = /^\/details\/([\w.-]+)/.exec(url.pathname)?.[1];
			return id ? `https://archive.org/metadata/${id}` : null;
		},
		read: (json) => {
			const facts = object(json.metadata);
			if (!facts.identifier) return null;
			const rights = [plain(facts.rights, 700), plain(facts.licenseurl, 200), plain(facts['possible-copyright-status'], 100)].filter(Boolean).join('. ');
			return {
				title: plain(facts.title, 300),
				creator: plain(facts.creator, 300),
				date_text: plain(facts.date || facts.year, 120),
				place: plain(facts.coverage, 300),
				summary: plain(first(facts.description), 500),
				publisher: plain(facts.publisher, 300),
				kind: facts.mediatype === 'texts' ? 'book' : kindFrom(String(facts.mediatype)),
				source: ['Internet Archive', plain(facts.contributor, 300)].filter(Boolean).join('. From '),
				rights: rightsFrom(rights),
				rights_note: rights
			};
		}
	},
	'dlg.usg.edu': {
		name: 'Digital Library of Georgia',
		record: (url) => {
			const id = /^\/record\/([\w-]+)/.exec(url.pathname)?.[1];
			return id ? `https://dlg.usg.edu/record/${id}.json` : null;
		},
		read: (json) => {
			const facts = object(object(json.data).attributes);
			/** Each fact comes as { attributes: { value, label } }, with links to searches in the value. */
			const fact = (names: string[], max: number) => {
				for (const [key, held] of Object.entries(facts))
					if (names.some((name) => key.startsWith(name))) {
						const words = plain(object(object(held).attributes).value ?? held, max);
						if (words) return words;
					}
				return '';
			};
			const rights = fact(['dc_right', 'dlg_local_right'], 1000);
			const raw = JSON.stringify(Object.entries(facts).filter(([key]) => key.startsWith('dc_right'))) ?? '';
			return {
				title: plain(facts.title, 300) || fact(['dcterms_title'], 300),
				creator: fact(['dcterms_creator'], 300),
				date_text: fact(['dc_date'], 120),
				// Theirs ends with the point on the map.
				place: fact(['dcterms_spatial'], 300).replace(/(, -?\d+(\.\d+)?){2}$/, ''),
				summary: fact(['dcterms_description'], 500),
				publisher: fact(['dcterms_publisher'], 300),
				kind: kindFrom(`${fact(['dcterms_type'], 200)} ${fact(['dcterms_medium'], 300)}`),
				source: fact(['dcterms_provenance'], 300) || 'Digital Library of Georgia',
				rights: rightsFrom(raw),
				rights_note: rights
			};
		}
	}
};
const ALSO: Record<string, string> = { 'loc.gov': 'www.loc.gov', 'www.archive.org': 'archive.org', 'commons.m.wikimedia.org': 'commons.wikimedia.org' };
export const PLACES_READ = Object.values(PLACES).map((place) => place.name);

export type Looked = { found: Found; from: string } | { problem: string };

export async function lookElsewhere(address: string, ask: typeof fetch = fetch): Promise<Looked> {
	let url: URL;
	try {
		url = new URL(address.trim());
	} catch {
		return { problem: 'That is not a web address. It starts with https://' };
	}
	const host = ALSO[url.hostname] ?? url.hostname;
	const place = url.protocol === 'https:' || url.protocol === 'http:' ? PLACES[host] : undefined;
	if (!place || url.port) return { problem: 'Storywell cannot read records from there. Fill in the form yourself, and keep the address.' };
	const record = place.record(url);
	const they = place.name === 'Wikimedia Commons' ? place.name : `the ${place.name}`;
	if (!record) return { problem: `Open the page of the one thing you mean at ${they}, and copy that address.` };
	const They = they[0].toUpperCase() + they.slice(1);
	const silent = { problem: `${They} did not answer. Try again in a few minutes, or fill in the form yourself.` };
	const none = { problem: `${They} has no record at that address.` };
	try {
		// Never follows them to another address.
		const how: RequestInit = { headers: { Accept: 'application/json', 'User-Agent': 'Storywell' }, signal: AbortSignal.timeout(PATIENCE), redirect: 'manual' };
		let answer = await ask(record, how);
		if (answer.status === 503) answer = await ask(record, how);
		// Georgia sends an address it does not have to its page for that.
		if (answer.status === 404 || answer.status === 410 || /\/404$/.test(answer.headers.get('location') ?? '')) return none;
		if (!answer.ok || !/json/.test(answer.headers.get('content-type') ?? '') || Number(answer.headers.get('content-length') ?? 0) > LARGEST) return silent;
		const words = await answer.text();
		if (words.length > LARGEST) return silent;
		const found = place.read(object(JSON.parse(words)), url);
		if (!found?.title) return none;
		return { from: place.name, found: { ...found, source_url: `https://${host}${url.pathname}` } };
	} catch {
		return silent;
	}
}
