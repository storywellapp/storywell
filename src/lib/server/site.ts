import { all, one, run } from './db.ts';
import { readLanguages, type Languages } from '../i18n/languages.ts';
import { readFront, type FrontPage } from '../shared/front.ts';
import { DEFAULT_LOOK, readLook, wholeLook, type ChosenLook } from '../shared/looks.ts';

export interface Site {
	name: string;
	tagline: string;
	/** The color of the look, for exhibits shown on other websites. */
	accent: string;
	look: ChosenLook;
	frontPage: FrontPage;
	contact: string;
	aiCrawlers: boolean;
	ready: boolean;
	logo: Logo | null;
	/** The organization's own website, linked from the top of every page. Empty for none. */
	homeUrl: string;
	/** What the home page opens with: 'wall', 'collections', or 'exhibit:' and an id. */
	front: string;
	/** Where the archive keeps its time, such as America/New_York. Empty means UTC. */
	timeZone: string;
	/** Whether visitors can search by meaning. See meaning.ts. */
	meaning: boolean;
	/** What the archive writes in, and the languages visitors may choose. */
	languages: Languages;
	/** The languages in which something of the archive's own has been published. */
	translated: string[];
}

export interface Logo {
	sha256: string;
	mime: string;
	size: number;
	width: number | null;
	height: number | null;
	/** The picture already shows the name, so the name is not written beside it. */
	alone: boolean;
}

export function readLogo(value: string | undefined | null): Logo | null {
	try {
		const logo = JSON.parse(value ?? 'null') as Logo | null;
		return logo && /^[0-9a-f]{64}$/.test(logo.sha256) ? logo : null;
	} catch {
		return null;
	}
}

const DEFAULTS: Site = {
	name: 'Storywell',
	tagline: '',
	accent: wholeLook({ look: DEFAULT_LOOK }).accent,
	look: { look: DEFAULT_LOOK },
	frontPage: readFront(null),
	contact: '',
	aiCrawlers: false,
	ready: false,
	logo: null,
	homeUrl: '',
	front: 'wall',
	timeZone: '',
	meaning: false,
	languages: readLanguages(null),
	translated: []
};

export async function loadSite(db: D1Database): Promise<Site> {
	const [rows, translated] = await Promise.all([
		all<{ key: string; value: string }>(db, 'SELECT key, value FROM setting'),
		all<{ lang: string }>(db, "SELECT DISTINCT lang FROM translation WHERE status = 'published'")
	]);
	const map = new Map(rows.map((row) => [row.key, row.value]));
	// Before there were looks, an archive had one color. It keeps it, unless it was the one everybody had.
	const old = validAccent(map.get('accent'));
	const look = readLook(map.get('look') ?? { accent: old === '#a63d2f' ? null : old });
	return {
		name: map.get('name') ?? DEFAULTS.name,
		tagline: map.get('tagline') ?? DEFAULTS.tagline,
		accent: wholeLook(look).accent,
		look,
		// An archive that chose a list of collections before there were parts to choose keeps it.
		frontPage: readFront(map.get('front_page') ?? (map.get('front') === 'collections' ? { opening: 'words', parts: [{ kind: 'collections', on: true }] } : null)),
		contact: map.get('contact') ?? DEFAULTS.contact,
		aiCrawlers: map.get('ai_crawlers') === '1',
		ready: map.get('ready') === '1',
		logo: readLogo(map.get('logo')),
		homeUrl: map.get('home_url') ?? DEFAULTS.homeUrl,
		front: map.get('front') ?? DEFAULTS.front,
		timeZone: map.get('time_zone') ?? DEFAULTS.timeZone,
		meaning: map.has('meaning'),
		languages: readLanguages(map.get('languages')),
		translated: translated.map((row) => row.lang)
	};
}

export async function saveSetting(db: D1Database, key: string, value: string) {
	await run(
		db,
		'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
		[key, value]
	);
}

/** A color goes into a style attribute, so only a plain hex color is accepted. */
export function validAccent(value: string | undefined | null): string | null {
	return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
}

export async function memberCount(db: D1Database): Promise<number> {
	return (await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM member'))?.n ?? 0;
}
