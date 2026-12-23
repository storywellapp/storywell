#!/usr/bin/env node
// Packs Storywell into one folder that runs anywhere Node.js runs:
//
//   npm run build:server
//   node build/server/storywell-server.mjs

import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

if (!process.argv.includes('--packed-only')) {
	const built = spawnSync('npx', ['vite', 'build'], { cwd: at('.'), stdio: ['ignore', 'ignore', 'inherit'] });
	if (built.status !== 0) process.exit(built.status ?? 1);
}

const out = at('build/server');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const bundle = await rolldown({
	input: { 'storywell-server': at('server/run.mjs'), 'storywell-meaning': at('server/meaning-worker.mjs') },
	platform: 'node',
	resolve: { alias: { 'cloudflare:workers': at('server/env.mjs'), 'cloudflare:sockets': at('server/sockets.mjs') } },
	onLog(level, log, handler) {
		if (level === 'warn' && ['CIRCULAR_DEPENDENCY', 'EVAL', 'UNRESOLVED_IMPORT'].includes(log.code) === false) return;
		handler(level, log);
	}
});
await bundle.write({ dir: out, format: 'esm', entryFileNames: '[name].mjs', chunkFileNames: 'app/[name]-[hash].mjs' });

cpSync(at('.svelte-kit/cloudflare'), `${out}/public`, { recursive: true });
cpSync(at('LICENSE'), `${out}/LICENSE`);
cpSync(at('bin/storywell.mjs'), `${out}/storywell.mjs`);
const { version, license } = JSON.parse(readFileSync(at('package.json'), 'utf8'));
writeFileSync(`${out}/package.json`, `${JSON.stringify({ name: 'storywell-server', version, license, type: 'module', private: true, engines: { node: '>=22.18' } }, null, '\t')}\n`);
console.log(`Packed Storywell ${version} into build/server`);
