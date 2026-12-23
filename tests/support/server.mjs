// Starts a throwaway archive for the tests: on the real Workers runtime, or, when
// STORYWELL_TEST_HOST is "node", as the server that runs without Cloudflare.

import { spawn } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';
import { resolve } from 'node:path';

export const selfHosted = process.env.STORYWELL_TEST_HOST === 'node';

export async function startServer({ port, state, speech = false }) {
	// Where the test copy asks for streets, so that no test asks the real service. tours.test.mjs answers there.
	const maps = `http://127.0.0.1:${Number(port) + 1000}/api/interpreter`;
	// And where it copies today's streets from. maps.test.mjs answers there, with an invented map.
	const world = `http://127.0.0.1:${Number(port) + 1000}/world.pmtiles`;
	const args = ['--config', 'tests/wrangler.test.jsonc', '--persist-to', state];
	// How the sample data and the tests find the same archive.
	const where = selfHosted ? { STORYWELL_DATA: resolve(state) } : { WRANGLER_ARGS: args.join(' ') };
	const [command, ...parameters] = selfHosted
		? ['node', '--no-warnings', 'build/server/storywell-server.mjs', '--port', String(port)]
		: ['npx', 'wrangler', 'dev', '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', '0', '--var', 'SETUP_KEY:local-setup-key', '--var', `OVERPASS_URL:${maps}`, '--var', `BASEMAP_URL:${world}`, ...args, ...(speech ? ['--config', 'tests/support/speech/wrangler.jsonc'] : [])];
	// The server's own log, for when a test fails with "fetch failed".
	mkdirSync('.wrangler', { recursive: true });
	const log = openSync(`.wrangler/test-server-${port}.log`, 'w');
	const server = spawn(command, parameters, {
		stdio: ['ignore', log, log],
		detached: true,
		env: {
			...process.env,
			OVERPASS_URL: maps,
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
	for (let attempt = 0; ; attempt++) {
		try {
			await fetch(origin, { redirect: 'manual' });
			return { origin, where: { ...where, STORYWELL_SERVER_PID: String(server.pid) }, args, stop };
		} catch {
			if (attempt > 360 || server.exitCode !== null) throw new Error('The test server did not start. Its log is in .wrangler.');
			await new Promise((resolve) => setTimeout(resolve, 500));
		}
	}
}
