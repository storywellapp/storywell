import { error, redirect } from '@sveltejs/kit';
import type { Handle, HandleServerError } from '@sveltejs/kit/hooks';
import { env as bindings, waitUntil } from 'cloudflare:workers';
import { ANONYMOUS, loadViewer } from '#lib/server/access.ts';
import { readSession, sessionCookieName } from '#lib/server/auth.ts';
import { readSome } from '#lib/server/meaning.ts';
import { ensureSchema } from '#lib/server/schema.ts';
import { loadSite } from '#lib/server/site.ts';
import { readFront } from '#lib/shared/front.ts';
import { lookAttributes, lookFonts, readLook, type ChosenLook } from '#lib/shared/looks.ts';

const OPEN_DURING_SETUP = ['/setup', '/auth/', '/robots.txt', '/_app/', '/fonts/'];
const JSON_ROUTES = ['/auth/', '/desk/api/', '/deposit/'];

function addSecurityHeaders(response: Response, url: URL, signedIn: boolean, owner: boolean) {
	const headers = response.headers;
	headers.set('X-Content-Type-Options', 'nosniff');
	// A narrator's link is a key, so it is never sent anywhere, even to this site.
	headers.set('Referrer-Policy', url.pathname.startsWith('/narrator/') ? 'no-referrer' : 'same-origin');
	// The link that stops email alerts is a key too. It keeps the usual policy, because without a sender its form would be refused.
	if (/^\/(narrator|alerts)\//.test(url.pathname)) headers.set('Cache-Control', 'private, no-store');
	// Showing on other websites. Those routes check the website first and then open
	// one answer at a time. The framed version is held by its frame-ancestors rule.
	const elsewhere = url.pathname.startsWith('/embed/');
	// The Look page of the Desk shows the archive's own pages in a frame, to the owner only. Nothing else may be framed.
	const shownInLook = owner && !/^\/(desk|auth|account|alerts|recover|signin)/.test(url.pathname);
	if (!(url.pathname === '/embed/frame' && headers.has('Content-Security-Policy'))) {
		headers.set('X-Frame-Options', shownInLook ? 'SAMEORIGIN' : 'DENY');
		const policy = headers.get('Content-Security-Policy');
		if (policy && shownInLook) headers.set('Content-Security-Policy', policy.replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
		if (policy && owner && url.pathname === '/desk/look') headers.set('Content-Security-Policy', `${policy}; frame-src 'self'`);
	}
	headers.set('Cross-Origin-Opener-Policy', 'same-origin');
	// IIIF is for viewers on other websites. Each route there checks that the stewards allow it.
	if (!(elsewhere && headers.has('Cross-Origin-Resource-Policy'))) headers.set('Cross-Origin-Resource-Policy', url.pathname.startsWith('/iiif/') ? 'cross-origin' : 'same-origin');
	headers.set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self), browsing-topics=()');
	if (url.protocol === 'https:') {
		headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
	}
	if (signedIn) headers.set('Cache-Control', 'private, no-store');
}

const fontLinks = (look: ChosenLook) =>
	lookFonts(look)
		.map((file) => `<link rel="preload" href="/fonts/${file}" as="font" type="font/woff2" crossorigin />`)
		.join('');

export const handle: Handle = async ({ event, resolve }) => {
	const env = bindings as unknown as Env;
	const { url, request, cookies } = event;
	const db = env.DB;
	await ensureSchema(db);
	event.locals.env = env;
	event.locals.db = db;
	event.locals.site = await loadSite(db);
	event.locals.viewer = ANONYMOUS;
	event.locals.sessionHash = null;
	event.locals.sessionVerifiedAt = null;

	// Passkey and upload routes take JSON, which SvelteKit's form check does not cover.
	const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
	if (unsafe && JSON_ROUTES.some((route) => url.pathname.startsWith(route))) {
		const origin = request.headers.get('origin');
		if (origin && origin !== url.origin && origin !== env.PUBLIC_ORIGIN) {
			error(403, 'This request came from another site.');
		}
	}

	if (!event.locals.site.ready && !OPEN_DURING_SETUP.some((path) => url.pathname.startsWith(path))) {
		redirect(303, '/setup');
	}

	// Other websites are only ever shown what a visitor sees, so nobody is signed in there.
	const session = url.pathname.startsWith('/embed/') ? null : await readSession(db, cookies.get(sessionCookieName(url)));
	if (session) {
		const viewer = await loadViewer(db, session.memberId);
		if (viewer) {
			event.locals.viewer = viewer;
			event.locals.sessionHash = session.hash;
			event.locals.sessionVerifiedAt = session.verifiedAt;
		}
	}

	// On the Look page an owner tries things out on the real home page before saving them. Nobody else can.
	if (url.pathname === '/' && url.searchParams.has('try') && event.locals.viewer.isOwner) {
		const { site } = event.locals;
		event.locals.site = { ...site, look: readLook(url.searchParams.get('look')), frontPage: readFront(url.searchParams.get('try')), front: 'wall' };
	}

	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html.replace('data-look="%sw.look%"', () => lookAttributes(event.locals.site.look)).replace('%sw.fonts%', () => fontLinks(event.locals.site.look))
	});

	// Whatever was just saved can be found by its meaning a moment later. The Desk page for it does its own reading.
	if (unsafe && event.locals.site.meaning && url.pathname !== '/desk/api/meaning') waitUntil(readSome(env, { steps: 2, changes: true }).catch((problem) => console.error(problem)));

	addSecurityHeaders(response, url, event.locals.viewer.memberId !== null, event.locals.viewer.isOwner);
	if (env.DEMO_MODE === '1') response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	return response;
};

export const handleError: HandleServerError = ({ kind, error }) => {
	if (kind === 'framework' && error.status === 404) return { message: 'We could not find that.' };
	if (kind === 'unknown') {
		console.error(error);
		return { message: 'Something went wrong on our side. Please try again.' };
	}
};
