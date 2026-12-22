import { embedCss, exhibitCss } from '#lib/exhibit/embed-script.ts';
import type { Look } from '#lib/exhibit/types.ts';
import { asData, findPath, mayAsk, notFound, openTo, preflight, renderShown, revalidated } from '#lib/server/embed.ts';
import type { RequestHandler } from './$types';

const LOOKS: Look[] = ['light', 'paper', 'dark'];

/** One public page, ready to stand on another website, or as plain data with format=json. */
export const GET: RequestHandler = async ({ locals, request, url }) => {
	const found = await findPath(locals.db, locals.site.name, url.searchParams.get('path') ?? '');
	if (!found || !mayAsk(request, found.sites)) return notFound();
	const shown = await found.show();
	if (!shown) return notFound();

	const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8' });
	openTo(request, headers);
	if (url.searchParams.get('format') === 'json') return revalidated(request, JSON.stringify(asData(shown, url.origin)), headers);

	const look = LOOKS.find((value) => value === url.searchParams.get('look')) ?? shown.look;
	const heading = Math.min(5, Math.max(1, Math.floor(Number(url.searchParams.get('heading'))) || 2));
	const html = renderShown({ ...shown, look }, { origin: url.origin, files: `${url.origin}/embed/v1/file`, shadow: true, heading });
	return revalidated(
		request,
		JSON.stringify({ title: shown.title, url: url.origin + shown.path, archive: shown.archive, accent: locals.site.accent, html, css: exhibitCss }),
		headers
	);
};

/** Says yes only to what GET would answer, so that asking first cannot tell a hidden page from a missing one. */
export const OPTIONS: RequestHandler = async ({ locals, request, url }) => {
	const found = await findPath(locals.db, locals.site.name, url.searchParams.get('path') ?? '');
	return found && mayAsk(request, found.sites) && (await found.show()) ? preflight(request) : notFound();
};
