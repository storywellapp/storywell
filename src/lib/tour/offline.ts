/**
 * Keeps a walk on the phone for a day, so that it opens again where there is no
 * signal: phones drop pages they are not showing, and streets have dead spots.
 * It is kept only after somebody has pressed Start, and only when it is open to
 * everyone. `walk-worker.js` hands it out when the archive cannot be reached.
 */
import { DAY, MARK, NAME, WHEN } from './offline-names.js';

/** Lettering for the street names. The map asks for it when it first draws a name. */
const LETTERS = ['regular', 'medium', 'italic'].flatMap((face) => ['0-255', '8192-8447'].map((part) => `/glyphs/${face}/${part}.pbf`));

/** The answer to keep. The browser has already unpacked it, so the note that it was packed must go. */
async function asIs(response: Response, more: Record<string, string> = {}): Promise<Response> {
	const headers = new Headers({ ...Object.fromEntries(response.headers), ...more });
	headers.delete('content-encoding');
	headers.delete('content-length');
	return new Response(await response.blob(), { headers });
}

/** Puts the page, its programs and its files away. `more` is what a map may ask for later. False when this browser cannot, or the page is not for everyone. */
export async function keepWalk(files: Iterable<[url: string, file: Blob]>, more: string[] | null = null): Promise<boolean> {
	if (!('serviceWorker' in navigator) || !('caches' in window)) return false;
	const path = location.pathname;
	const name = NAME + path;
	try {
		const page = await fetch(location.href, { headers: { accept: 'text/html' }, cache: 'no-cache' });
		// This is the kept page itself, handed out because there is no signal. It stays as it is.
		if (page.headers.has(MARK)) return true;
		// What a signed-in person sees is marked no-store, and is not kept.
		if (!page.ok || page.redirected || /no-store/.test(page.headers.get('cache-control') ?? '')) return false;

		// Everything is fetched first, so that losing the signal halfway does not spoil a copy from before.
		const put = new Map<string, Response>([[path, await asIs(page, { [MARK]: '1' })]]);
		for (const [url, file] of files) put.set(url, new Response(file, { headers: { 'content-type': file.type } }));
		const loaded = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((entry) => new URL(entry.name)).filter((url) => url.origin === location.origin);
		await Promise.all(
			[...new Set([...loaded.map((url) => url.pathname + url.search), ...(more ? [...LETTERS, ...more] : [])])].map(async (url) => {
				if (put.has(url)) return;
				const response = await fetch(url);
				if (response.status === 200 && !/no-store/.test(response.headers.get('cache-control') ?? '')) put.set(url, await asIs(response));
				else await response.body?.cancel();
			})
		);

		await navigator.serviceWorker.register('/walk-worker.js', { scope: path });
		await caches.delete(name);
		const cache = await caches.open(name);
		for (const [url, response] of put) await cache.put(url, response);
		// Written last, so that half a walk is never handed out as a whole one.
		await cache.put(WHEN, new Response(String(Date.now())));
		return true;
	} catch {
		// The signal went, the phone is full, or a private window keeps nothing. The walk works as long as the page stays open.
		return false;
	}
}

/** Clears away walks that were kept longer than a day ago. */
export async function forgetOldWalks() {
	for (const name of (await caches.keys()).filter((one) => one.startsWith(NAME))) {
		const when = await (await caches.open(name)).match(WHEN);
		if (when && Date.now() - Number(await when.text()) < DAY) continue;
		await caches.delete(name);
		await (await navigator.serviceWorker.getRegistration(name.slice(NAME.length)))?.unregister();
	}
}
