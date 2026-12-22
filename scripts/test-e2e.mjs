#!/usr/bin/env node
// Starts a throwaway copy of Storywell and tests it: on the real Workers runtime,
// or, with --self-hosted, as the server that runs without Cloudflare.

import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';

if (process.argv.includes('--self-hosted')) process.env.STORYWELL_TEST_HOST = 'node';
const { selfHosted, startServer } = await import('../tests/support/server.mjs');

const port = process.env.TEST_PORT ?? (selfHosted ? '8845' : '8844');
const state = `.wrangler/test-state-${port}`;
rmSync(state, { recursive: true, force: true });
const { origin, where, stop } = await startServer({ port, state, speech: true });

execFileSync('node', ['--no-warnings', 'scripts/seed-demo.mjs', '--test'], {
	stdio: 'inherit',
	env: { ...process.env, ...where }
});

try {
	// The first file sets the archive up. The rest run after it, one at a time,
	// against the same archive. Name some to run only those: npm run test:e2e -- exhibits
	// "main" is the long first file without the rest, and "rest" is everything but it, for running parts side by side.
	const named = process.argv.slice(2).filter((word) => !word.startsWith('--'));
	const rest = named.includes('rest');
	const more = readdirSync('tests/e2e')
		.filter((name) => name.endsWith('.test.mjs') && (named.length === 0 || rest || named.some((word) => name.startsWith(word))))
		.sort()
		.map((name) => `tests/e2e/${name}`);
	const first = named.length && !named.includes('main') ? 'tests/e2e/00-setup.mjs' : 'tests/e2e.test.mjs';
	for (const file of [first, ...more]) {
		try {
			execFileSync('node', ['--no-warnings', '--test', '--test-concurrency=1', file], {
				stdio: 'inherit',
				env: { ...process.env, STORYWELL_URL: origin, ...where }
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
