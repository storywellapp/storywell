// Wraps the SvelteKit worker so the daily job can run beside it.
// @ts-expect-error Built by `vite build`.
import app from '../.svelte-kit/cloudflare-worker/worker.js';
import { runDailyJobs } from '../src/lib/server/jobs.ts';

export default {
	fetch: app.fetch,
	scheduled(_event: ScheduledEvent, env: Env, context: ExecutionContext) {
		context.waitUntil(runDailyJobs(env));
	}
};
