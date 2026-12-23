import { getContext, setContext, type Snippet } from 'svelte';
import { safeHref } from '#lib/shared/markdown.ts';
import type { Entry, ExhibitImage, ExhibitItem, ExhibitPlace } from './types.ts';

/** Where links and pictures point. `base` is empty on the archive's own pages. */
export interface Site {
	base: string;
	filePath: string;
	/** The archive's own street map, on its own pages. Without it, places stand on a drawn grid. */
	map?: Snippet<[Entry<ExhibitPlace>[]]>;
}

const KEY = Symbol('exhibit site');
export const setSite = (site: Site) => setContext(KEY, site);
export const getSite = () => getContext<Site>(KEY);

export const recordUrl = (site: Site, item: ExhibitItem, seconds?: number | null) =>
	`${site.base}/i/${encodeURIComponent(item.accession)}${seconds ? `?t=${Math.floor(seconds)}` : ''}`;

export const imageUrl = (site: Site, image: ExhibitImage) => `${site.base}${site.filePath}${encodeURIComponent(image.id)}?size=web`;

/** Links typed by a curator. A same-site address has to keep pointing at the archive from another website. */
export function wordsUrl(site: Site, href: string | null): string | null {
	const safe = href && safeHref(href);
	if (!safe) return null;
	if (safe.startsWith('./')) return `${site.base}${safe.slice(1)}`;
	return safe.startsWith('/') ? site.base + safe : safe;
}
