/** Which other websites may show a collection's public material. */
export function readEmbedSites(value: string | null | undefined): string[] {
	try {
		const parsed: unknown = JSON.parse(value ?? '[]');
		return Array.isArray(parsed) ? parsed.filter((site): site is string => typeof site === 'string') : [];
	} catch {
		return [];
	}
}

export const ANY_SITE = '*';
export const MOST_SITES = 50;

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const bare = (host: string) => host.replace(/^www\./, '');

/**
 * Turns what someone typed or pasted into the host kept on the list. A whole
 * address is fine: "https://www.yourmuseum.org/visit" becomes "yourmuseum.org".
 * Null means it does not name a website.
 */
export function cleanSite(input: string): string | null {
	const typed = input.trim().toLowerCase();
	if (!typed || /[\s*@\\]/.test(typed)) return null;
	let url: URL;
	try {
		url = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(typed) ? typed : `https://${typed}`);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
	const name = url.hostname.replace(/\.$/, '');
	if (!LOCAL.has(name) && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(name)) return null;
	return bare(name) + (url.port ? `:${url.port}` : '');
}

/** Reads the list as a steward types it: one website to a line, or separated by commas or spaces. */
export function parseSites(text: string): { sites: string[] } | { problem: string } {
	const sites: string[] = [];
	for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
		const site = cleanSite(part);
		if (!site) return { problem: `“${part.slice(0, 80)}” is not a website address. Write it like yourmuseum.org.` };
		if (!sites.includes(site)) sites.push(site);
	}
	if (sites.length > MOST_SITES) return { problem: `A collection can list up to ${MOST_SITES} websites.` };
	return { sites };
}

/**
 * Whether a page at this origin may show the collection.
 *
 * A listed website covers its own name with and without "www", and nothing
 * else. Subdomains are listed one by one, because on many services each one
 * belongs to someone different, as with name.squarespace.com. A port counts
 * only if it is listed. A test copy on localhost has to be listed by name, even
 * when any website is allowed, and then every port on it counts.
 */
export function siteAllowed(sites: string[], origin: string | null | undefined): boolean {
	if (!origin) return false;
	let url: URL;
	try {
		url = new URL(origin);
	} catch {
		return false;
	}
	if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.origin !== origin) return false;
	const name = bare(url.hostname);
	if (LOCAL.has(name)) return sites.includes(name) || (url.port !== '' && sites.includes(`${name}:${url.port}`));
	return sites.includes(ANY_SITE) || sites.includes(name + (url.port ? `:${url.port}` : ''));
}

/**
 * The same list as a rule for the version shown in a frame. When any website may show it
 * there is no rule: Google Sites refuses every page that has one, whatever it says.
 */
export function frameAncestors(sites: string[]): string {
	if (sites.length === 0) return "frame-ancestors 'none'";
	if (sites.includes(ANY_SITE)) return '';
	const list = sites
		.flatMap((site) => {
			if (LOCAL.has(site)) return [`http://${site}:*`, `https://${site}:*`];
			// Browsers let an http rule match https as well, so one entry covers both.
			return LOCAL.has(site.replace(/:\d+$/, '')) ? [`http://${site}`] : [`http://${site}`, `https://${site}`, `http://www.${site}`, `https://www.${site}`];
		})
		.join(' ');
	return `frame-ancestors ${list}`;
}

/** Looks a page can ask for. `page` takes its colours from the website around it. */
export const EMBED_LOOKS = ['page', 'light', 'paper', 'dark'] as const;
export type EmbedLook = (typeof EMBED_LOOKS)[number];

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export interface EmbedChoices {
	accent?: string;
	look?: string;
	full?: boolean;
	intro?: boolean;
}

/** The two lines a museum pastes into its page. */
export function embedSnippet(archive: string, path: string, linkText: string, choices: EmbedChoices = {}): string {
	const address = escape(archive + path);
	const attributes = [
		`src="${address}"`,
		choices.look && choices.look !== 'page' ? `look="${escape(choices.look)}"` : '',
		choices.accent ? `accent="${escape(choices.accent)}"` : '',
		choices.full ? 'width="full"' : '',
		choices.intro === false ? 'intro="off"' : ''
	].filter(Boolean);
	return `<script src="${escape(archive)}/embed/v1.js" async></script>\n<storywell-embed ${attributes.join(' ')}><a href="${address}">${escape(linkText)}</a></storywell-embed>`;
}

/** The address of the bare page, for website builders that only take a frame. */
export function frameAddress(archive: string, path: string, choices: EmbedChoices = {}): string {
	const query = new URLSearchParams({ path });
	if (choices.look && choices.look !== 'page') query.set('look', choices.look);
	if (choices.accent) query.set('accent', choices.accent);
	if (choices.intro === false) query.set('intro', 'off');
	return `${archive}/embed/frame?${query}`;
}
