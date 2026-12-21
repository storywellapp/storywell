import { findPath, notFound } from '#lib/server/embed.ts';
import { frameAddress } from '#lib/shared/embed.ts';
import type { RequestHandler } from './$types';

const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const size = (value: string | null, usual: number) => Math.min(usual, Math.max(200, Math.floor(Number(value)) || usual));

/**
 * oEmbed, which lets WordPress and others turn a pasted address into the thing
 * itself. The other side keeps this answer, perhaps for years, so it names the
 * archive and never the item: a title kept elsewhere would outlive a withdrawal.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	if ((url.searchParams.get('format') ?? 'json') !== 'json') return new Response('Only JSON is available.', { status: 501 });
	let page: URL;
	try {
		page = new URL(url.searchParams.get('url') ?? '');
	} catch {
		return notFound();
	}
	if (page.origin !== url.origin) return notFound();
	const path = page.pathname + page.search;
	const found = await findPath(locals.db, locals.site.name, path);
	if (!found || !found.sites.length || !(await found.show())) return notFound();

	const width = size(url.searchParams.get('maxwidth'), 800);
	const height = size(url.searchParams.get('maxheight'), 720);
	const title = `From ${locals.site.name}`;
	const link = `<blockquote><a href="${escape(url.origin + path)}">${escape(`Open this at ${locals.site.name}`)}</a></blockquote>`;
	const frame = `<iframe src="${escape(frameAddress(url.origin, path))}" width="${width}" height="${height}" title="${escape(title)}" frameborder="0" allowfullscreen></iframe>`;
	return Response.json(
		{ version: '1.0', type: 'rich', provider_name: locals.site.name, provider_url: url.origin, title, width, height, html: link + frame },
		{ headers: { 'Cache-Control': 'private, no-cache', 'Access-Control-Allow-Origin': '*', 'X-Robots-Tag': 'noindex' } }
	);
};
