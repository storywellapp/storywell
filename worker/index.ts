// Wraps the SvelteKit worker so the regular jobs can run beside it.
// @ts-expect-error Built by `vite build`.
import app from '../.svelte-kit/cloudflare-worker/worker.js';
import { runJobs } from '../src/lib/server/jobs.ts';
import { squeeze } from './squeeze.ts';

/**
 * Library systems may send an OAI-PMH question as a form, from anywhere. It
 * only reads public records, so it is answered as if it were a link, with no
 * cookies.
 */
async function asLink(request: Request): Promise<Request> {
	const url = new URL(request.url);
	if (request.method !== 'POST' || url.pathname !== '/oai') return request;
	url.search = (await request.text()).slice(0, 4000);
	return new Request(url);
}

export default {
	fetch: async (request: Request, env: Env, context: ExecutionContext) => squeeze(request, await app.fetch(await asLink(request), env, context)),
	scheduled(event: ScheduledEvent, env: Env, context: ExecutionContext) {
		// Cloudflare calls every hour. A computer of its own says which kind it is,
		// because it may have been asleep at four in the morning.
		const daily = ['daily', 'hourly'].includes(event.cron) ? event.cron === 'daily' : new Date(event.scheduledTime).getUTCHours() === 4;
		// Before the first visit there is nothing to check yet.
		context.waitUntil(runJobs(env, daily).catch((error) => console.error(error)));
	}
};
