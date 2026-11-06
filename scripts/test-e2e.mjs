#!/usr/bin/env node
// Starts a throwaway copy of Storywell on the real Workers runtime and tests it.

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync, rmSync } from 'node:fs';

const PORT = process.env.TEST_PORT ?? '8844';
const STATE = '.wrangler/test-state';
const args = ['--config', 'tests/wrangler.test.jsonc', '--persist-to', STATE];

rmSync(STATE, { recursive: true, force: true });

// The server's own log, for when a test fails with "fetch failed".
mkdirSync('.wrangler', { recursive: true });
const log = openSync('.wrangler/test-server.log', 'w');
const server = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--ip', '127.0.0.1', '--inspector-port', '0', '--var', 'SETUP_KEY:local-setup-key', ...args], {
	stdio: ['ignore', log, log],
	detached: true
});
const stop = () => {
	try {
		process.kill(-server.pid);
	} catch {}
};
process.on('exit', stop);

const origin = `http://localhost:${PORT}`;
for (let attempt = 0; ; attempt++) {
	try {
		await fetch(origin, { redirect: 'manual' });
		break;
	} catch {
		if (attempt > 360) throw new Error('The test server did not start within three minutes.');
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

execFileSync('node', ['scripts/seed-demo.mjs', '--test'], {
	stdio: 'inherit',
	env: { ...process.env, WRANGLER_ARGS: args.join(' ') }
});

try {
	execFileSync('node', ['--no-warnings', '--test', '--test-concurrency=1', 'tests/e2e.test.mjs'], {
		stdio: 'inherit',
		env: { ...process.env, STORYWELL_URL: origin, WRANGLER_ARGS: args.join(' ') }
	});
} catch {
	process.exitCode = 1;
}
stop();
