#!/usr/bin/env node
// Puts Storywell on your Cloudflare account and prints the link that claims it.
// Run it once: `npm run setup`. You need a free Cloudflare account.

import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';

const wrangler = (args, options = {}) => spawnSync('npx', ['wrangler', ...args], { encoding: 'utf8', ...options });

const flag = (name) => {
	const index = process.argv.indexOf(`--${name}`);
	return index === -1 ? undefined : process.argv[index + 1];
};

async function ask(question, fallback) {
	if (!process.stdin.isTTY) return fallback;
	const reader = createInterface({ input: process.stdin, output: process.stdout });
	const answer = (await reader.question(`${question} (${fallback}): `)).trim();
	reader.close();
	return answer || fallback;
}

console.log('\nStorywell setup\n');

if (wrangler(['whoami']).stdout?.includes('not authenticated') || wrangler(['whoami']).status !== 0) {
	console.log('First, sign in to Cloudflare in your browser.');
	spawnSync('npx', ['wrangler', 'login'], { stdio: 'inherit' });
}

const name = flag('name') ?? (await ask('Name for your archive’s web address', 'storywell'));
if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(name)) {
	console.error('Use lowercase letters, numbers and hyphens.');
	process.exit(1);
}
const config = flag('config') ? ['--config', flag('config')] : [];

console.log('\nBuilding...');
execFileSync('npx', ['vite', 'build'], { stdio: ['ignore', 'ignore', 'inherit'] });

console.log('Creating your database and file storage, and publishing...');
const deployed = wrangler(['deploy', '--name', name, ...config]);
if (deployed.status !== 0) {
	console.error(deployed.stdout, deployed.stderr);
	process.exit(1);
}
const url = deployed.stdout.match(/https:\/\/[^\s]+\.workers\.dev/)?.[0];

console.log('Making a one-time setup key...');
const key = randomBytes(24).toString('base64url');
const secret = wrangler(['secret', 'put', 'SETUP_KEY', '--name', name, ...config], { input: key });
if (secret.status !== 0) {
	console.error(secret.stdout, secret.stderr);
	process.exit(1);
}

const link = `${url ?? `https://${name}.YOUR-SUBDOMAIN.workers.dev`}/setup?key=${key}`;
console.log(`
Done. Open this link to claim your archive. Anyone with it could claim the
archive before you do, so use it now and do not share it:

  ${link}

After that you can use your own domain. See docs/install.md.
`);
