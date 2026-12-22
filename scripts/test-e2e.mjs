#!/usr/bin/env node
// Starts a throwaway copy of Storywell on the real Workers runtime and tests it.

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, openSync, readdirSync, rmSync } from 'node:fs';

const PORT = process.env.TEST_PORT ?? '8844';
const STATE = `.wrangler/test-state-${PORT}`;
const args = ['--config', 'tests/wrangler.test.jsonc', '--persist-to', STATE];

rmSync(STATE, { recursive: true, force: true });

// The server's own log, for when a test fails with "fetch failed".
mkdirSync('.wrangler', { recursive: true });
const log = openSync('.wrangler/test-server.log', 'w');
const server = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--ip', '127.0.0.1', '--inspector-port', '0', '--var', 'SETUP_KEY:local-setup-key', ...args, '--config', 'tests/support/speech/wrangler.jsonc'], {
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
	// The first file sets the archive up. The rest run after it, one at a time,
	// against the same archive. Name some to run only those: npm run test:e2e -- exhibits
	const named = process.argv.slice(2);
	const more = readdirSync('tests/e2e')
		.filter((name) => name.endsWith('.test.mjs') && (named.length === 0 || named.some((word) => name.startsWith(word))))
		.sort()
		.map((name) => `tests/e2e/${name}`);
	const first = named.length ? 'tests/e2e/00-setup.mjs' : 'tests/e2e.test.mjs';
	for (const file of [first, ...more]) {
		try {
			execFileSync('node', ['--no-warnings', '--test', '--test-concurrency=1', file], {
				stdio: 'inherit',
				env: { ...process.env, STORYWELL_URL: origin, WRANGLER_ARGS: args.join(' ') }
			});
		} catch {
			// The others still run, so one failure does not hide the next.
			process.exitCode = 1;
			if (file === first) break;
		}
	}
} catch {
	process.exitCode = 1;
}
stop();
