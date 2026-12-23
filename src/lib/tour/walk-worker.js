// @ts-nocheck: a worker has other names around it than a page.
import { DAY, NAME, WHEN } from './offline-names.js';

/* Runs beside the page of one walk, and nowhere else in the archive. It asks the
   archive first, always. Only when the archive cannot be reached does it hand out
   what the page put away, and never after a day. */
const name = NAME + new URL(self.registration.scope).pathname;

async function kept(request, page) {
	if (!(await caches.has(name))) return null;
	const cache = await caches.open(name);
	const when = await cache.match(WHEN);
	if (!when) return null;
	if (Date.now() - Number(await when.text()) > DAY) {
		await caches.delete(name);
		return null;
	}
	return (await cache.match(request, { ignoreVary: true, ignoreSearch: page })) ?? null;
}

const tooSlow = (ms) => new Promise((_, no) => setTimeout(no, ms, new Error('slow')));

async function answer(request, page) {
	const asked = fetch(request);
	asked.catch(() => {});
	try {
		// A phone with one bar can wait for minutes. After eight seconds the kept page is better.
		const response = await (page ? Promise.race([asked, tooSlow(8000)]) : asked);
		if (page && response.status >= 500) return (await kept(request, page)) ?? response;
		// The tour was taken down, or can no longer be walked. What was kept goes too.
		if (page && (response.status >= 400 || response.type === 'opaqueredirect')) await caches.delete(name);
		return response;
	} catch {
		return (await kept(request, page)) ?? asked;
	}
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
	event.respondWith(answer(request, request.mode === 'navigate'));
});
