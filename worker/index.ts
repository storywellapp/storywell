// Wraps the SvelteKit worker so the daily job can run beside it.
// @ts-expect-error Built by `vite build`.
import app from '../.svelte-kit/cloudflare-worker/worker.js';
import { runDailyJobs } from '../src/lib/server/jobs.ts';

export default {
	fetch: app.fetch,
	scheduled(_event: ScheduledEvent, env: Env, context: ExecutionContext) {
		// Before the first visit there is nothing to check yet.
		context.waitUntil(runDailyJobs(env).catch((error) => console.error(error)));
	}
};
