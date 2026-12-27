// Starts a throwaway archive for the tests: on the real Workers runtime, or, when
// STORYWELL_TEST_HOST is "node", as the server that runs without Cloudflare.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync } from 'node:fs';
import { resolve } from 'node:path';

export const selfHosted = process.env.STORYWELL_TEST_HOST === 'node';

export async function startServer({ port, state, speech = false }) {
	const program = selfHosted ? 'build/server/storywell-server.mjs' : '.svelte-kit/cloudflare-worker/worker.js';
	if (!existsSync(program)) throw new Error(`There is nothing to test: ${program} is missing. Run npm run build${selfHosted ? ':server' : ''}, and see how it ends.`);
	// Where the test copy gets its map, so that no test asks the real service. maps.test.mjs answers there, with an invented one.
	const world = `http://127.0.0.1:${Number(port) + 1000}/world.pmtiles`;
	const args = ['--config', 'tests/wrangler.test.jsonc', '--persist-to', state];
	// How the sample data and the tests find the same archive.
	const where = selfHosted ? { STORYWELL_DATA: resolve(state) } : { WRANGLER_ARGS: args.join(' ') };
	const [command, ...parameters] = selfHosted
		? ['node', '--no-warnings', 'build/server/storywell-server.mjs', '--port', String(port)]
		: ['npx', 'wrangler', 'dev', '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', '0', '--var', 'SETUP_KEY:local-setup-key', '--var', `BASEMAP_URL:${world}`, ...args, ...(speech ? ['--config', 'tests/support/speech/wrangler.jsonc'] : [])];
	// The server's own log, for when a test fails with "fetch failed".
	mkdirSync('.wrangler', { recursive: true });
	const log = openSync(`.wrangler/test-server-${port}.log`, 'w');
	const server = spawn(command, parameters, {
		stdio: ['ignore', log, log],
		detached: true,
		env: {
			...process.env,
			BASEMAP_URL: world,
			...(selfHosted ? { ...where, SETUP_KEY: 'local-setup-key', RATE_LIMITS: 'off', ...(speech ? { STORYWELL_AI: resolve('tests/support/speech/answer.mjs'), STORYWELL_MEANING: resolve('tests/support/speech/meaning.mjs') } : {}) } : {})
		}
	});
	const stop = () => {
		try {
			process.kill(-server.pid);
		} catch {}
	};
	process.on('exit', stop);
	const origin = `http://localhost:${port}`;
	// Wrangler takes requests before it has a program to answer them, and without one it never does. So no try may wait for ever.
	const until = Date.now() + 180000;
	for (;;) {
		try {
			await fetch(origin, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
			return { origin, where: { ...where, STORYWELL_SERVER_PID: String(server.pid) }, args, stop };
		} catch {
			if (Date.now() > until || server.exitCode !== null) throw new Error('The test server did not start. Its log is in .wrangler.');
			await new Promise((resolve) => setTimeout(resolve, 500));
		}
	}
}
