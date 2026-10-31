import { all, one, run } from './db.ts';

export interface Site {
	name: string;
	tagline: string;
	accent: string;
	contact: string;
	aiCrawlers: boolean;
	ready: boolean;
}

const DEFAULTS: Site = {
	name: 'Storywell',
	tagline: '',
	accent: '#a63d2f',
	contact: '',
	aiCrawlers: false,
	ready: false
};

export async function loadSite(db: D1Database): Promise<Site> {
	const rows = await all<{ key: string; value: string }>(db, 'SELECT key, value FROM setting');
	const map = new Map(rows.map((row) => [row.key, row.value]));
	return {
		name: map.get('name') ?? DEFAULTS.name,
		tagline: map.get('tagline') ?? DEFAULTS.tagline,
		accent: validAccent(map.get('accent')) ?? DEFAULTS.accent,
		contact: map.get('contact') ?? DEFAULTS.contact,
		aiCrawlers: map.get('ai_crawlers') === '1',
		ready: map.get('ready') === '1'
	};
}

export async function saveSetting(db: D1Database, key: string, value: string) {
	await run(
		db,
		'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
		[key, value]
	);
}

/** The accent goes into a style block, so only a plain hex colour is accepted. */
export function validAccent(value: string | undefined | null): string | null {
	return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
}

export async function memberCount(db: D1Database): Promise<number> {
	return (await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM member'))?.n ?? 0;
}
