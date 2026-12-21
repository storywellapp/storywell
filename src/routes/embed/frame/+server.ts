import { embedCss, enhanceScript, exhibitCss } from '#lib/exhibit/embed-script.ts';
import frameCss from '#lib/exhibit/embed-frame.css?raw';
import frameScript from '#lib/exhibit/embed-frame.js?raw';
import type { Look } from '#lib/exhibit/types.ts';
import { findPath, makePass, renderShown } from '#lib/server/embed.ts';
import { randomToken } from '#lib/server/db.ts';
import { frameAncestors, siteAllowed } from '#lib/shared/embed.ts';
import type { RequestHandler } from './$types';

const LOOKS: Look[] = ['light', 'paper', 'dark'];
const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** A colour someone typed into an address goes into a stylesheet here, so only plain ones pass. */
const colour = (value: string | null) => (value && /^(#[0-9a-f]{3,8}|[a-z]{3,24})$/i.test(value) ? value : null);

/** The page a frame is on, when the browser says. It only ever says which website. */
function parentSite(request: Request, own: string): string | null {
	try {
		const { origin } = new URL(request.headers.get('referer') ?? '');
		return origin === own ? null : origin;
	} catch {
		return null;
	}
}

/**
 * The same content as a bare page, for website builders that take a frame but
 * no script. The browser itself refuses to show it on a site not on the list.
 */
export const GET: RequestHandler = async ({ locals, request, url }) => {
	const path = url.searchParams.get('path') ?? '';
	const found = await findPath(locals.db, locals.site.name, path);
	const parent = parentSite(request, url.origin);
	const allowed = found !== null && found.sites.length > 0 && (parent === null || siteAllowed(found.sites, parent));
	const shown = allowed ? await found.show() : null;
	const nonce = randomToken(16);

	const headers = (ancestors: string) => ({
		'Content-Type': 'text/html; charset=utf-8',
		'Cache-Control': 'private, no-store',
		'X-Robots-Tag': 'noindex',
		'Content-Security-Policy': [
			"default-src 'none'",
			`script-src 'nonce-${nonce}'`,
			`style-src 'nonce-${nonce}'`,
			"style-src-attr 'unsafe-inline'",
			`img-src ${url.origin} data:`,
			`media-src ${url.origin}`,
			`font-src ${url.origin}`,
			"base-uri 'none'",
			"form-action 'none'",
			`frame-ancestors ${ancestors}`
		].join('; ')
	});
	const page = (title: string, body: string, css: string, script = '') => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escape(title)}</title>
<style nonce="${nonce}">${css}</style>
</head>
<body>
${body}
${script ? `<script nonce="${nonce}">${script}</script>` : ''}
</body>
</html>`;

	if (!found || !shown) {
		// The same words whether it is missing, private, or on a website not allowed.
		const link = path.startsWith('/') && !path.startsWith('//') ? url.origin + path : url.origin;
		return new Response(
			page('Open this in the archive', `<p class="sw-only"><a href="${escape(link)}" target="_blank" rel="noopener">Open this at ${escape(locals.site.name)}</a></p>`, frameCss),
			{ status: 404, headers: headers('https: http:') }
		);
	}

	const look = LOOKS.find((value) => value === url.searchParams.get('look')) ?? shown.look;
	const html = renderShown(
		{ ...shown, look },
		{ origin: url.origin, files: `${url.origin}/embed/v1/pass/${await makePass(locals.db, found.collection.id)}`, shadow: false, heading: 1 }
	);
	const accent = colour(url.searchParams.get('accent')) ?? locals.site.accent;
	const intro = url.searchParams.get('intro') === 'off' ? 'off' : 'on';
	return new Response(
		page(
			shown.title,
			`<main class="sw-embed sw-framed" data-look="${look}" data-intro="${intro}">${html}</main>`,
			`${exhibitCss}\n${embedCss}\n${frameCss}\n.sw-embed { --sw-accent: ${accent}; }`,
			`(() => {\n${enhanceScript}\n${frameScript}\n})();`
		),
		{ headers: headers(frameAncestors(found.sites)) }
	);
};
