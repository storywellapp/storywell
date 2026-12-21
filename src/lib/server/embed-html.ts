/**
 * Readies a server-rendered exhibit to stand on another website. The markup
 * comes from Svelte, which escapes text and always quotes attributes, so tags
 * can be read safely with a pattern.
 */
const TAG = /<([a-z][a-z0-9-]*)((?:\s+[^\s=>/"]+(?:="[^"]*")?)*)\s*(\/?)>/gi;
const ATTRIBUTE = /\s+([^\s=>/"]+)(?:="([^"]*)")?/g;

export interface Elsewhere {
	/** The archive's own address, such as https://archive.example.org. */
	origin: string;
	/** Where files are fetched from, without a slash at the end. */
	files: string;
	/**
	 * True when the markup goes into a shadow root on someone else's page. Inline
	 * styles are then carried in data-sw-style and set by the script, because a
	 * site's content security policy may refuse them.
	 */
	shadow: boolean;
}

/** Turns an address inside the archive into one that works from another website. */
export function addressFor(value: string, { origin, files }: Pick<Elsewhere, 'origin' | 'files'>): string {
	const local = value.startsWith(`${origin}/`) ? value.slice(origin.length) : value;
	if (!local.startsWith('/') || local.startsWith('//')) return value;
	const captions = local.match(/^\/i\/[^/?#]+\/captions\/([^/?#]+)/);
	if (captions) return `${files}/${captions[1]}/captions.vtt`;
	if (local.startsWith('/file/')) return files + local.slice('/file'.length);
	return origin + local;
}

export function forElsewhere(html: string, options: Elsewhere): string {
	return html.replace(/<!--[\s\S]*?-->/g, '').replace(TAG, (_tag, name: string, attributes: string, close: string) => {
		const seen = new Set<string>();
		let out = attributes.replace(ATTRIBUTE, (whole, key: string, value: string | undefined) => {
			const known = key.toLowerCase();
			seen.add(known);
			if (value === undefined) return whole;
			if (known === 'style') return ` ${options.shadow ? 'data-sw-style' : 'style'}="${value}"`;
			if (known === 'srcset') {
				const sources = value.split(/,\s+/).map((source) => source.replace(/^\S+/, (address) => addressFor(address, options)));
				return ` srcset="${sources.join(', ')}"`;
			}
			if (['src', 'href', 'poster', 'action'].includes(known) || /^(data-[a-z0-9-]+)$/.test(known)) return ` ${key}="${addressFor(value, options)}"`;
			return whole;
		});
		// Asking with CORS is what makes the browser say which website it is on.
		if (['img', 'audio', 'video'].includes(name) && !seen.has('crossorigin')) out += ' crossorigin="anonymous"';
		if (name === 'img' && options.shadow && !seen.has('referrerpolicy')) out += ' referrerpolicy="no-referrer"';
		return `<${name}${out}${close ? ' /' : ''}>`;
	});
}
