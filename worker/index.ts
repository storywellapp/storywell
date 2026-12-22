// Wraps the SvelteKit worker so the daily job can run beside it.
// @ts-expect-error Built by `vite build`.
import app from '../.svelte-kit/cloudflare-worker/worker.js';
import { runDailyJobs } from '../src/lib/server/jobs.ts';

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
	fetch: async (request: Request, env: Env, context: ExecutionContext) => app.fetch(await asLink(request), env, context),
	scheduled(_event: ScheduledEvent, env: Env, context: ExecutionContext) {
		// Before the first visit there is nothing to check yet.
		context.waitUntil(runDailyJobs(env).catch((error) => console.error(error)));
	}
};
