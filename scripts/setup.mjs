#!/usr/bin/env node
// Puts Storywell on your Cloudflare account and prints the link that claims it.
// Run it with `npm run setup`. If it stops, fix what it says and run it again.
//
//   npm run setup -- --name museum-archive --domain archive.yourmuseum.org
//
// It asks for whatever is left out. The domain has to be on Cloudflare, in the
// same account. Leave it empty to start with the free workers.dev address.

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

const run = (args, options) => spawnSync('npx', args, { encoding: 'utf8', ...options });
const wrangler = (args, options) => run(['wrangler', ...args, ...config], options);

const flag = (name) => {
	const index = process.argv.indexOf(`--${name}`);
	return index === -1 ? undefined : process.argv[index + 1];
};
const config = flag('config') ? ['--config', flag('config')] : [];

function stop(message) {
	console.error(`\n${message}\n`);
	process.exit(1);
}

async function ask(question, fallback) {
	if (!process.stdin.isTTY) return fallback;
	const reader = createInterface({ input: process.stdin, output: process.stdout });
	const answer = (await reader.question(`${question} (${fallback}): `)).trim();
	reader.close();
	return answer || fallback;
}

/** Turns the failures people meet most into something they can act on. */
function explain(result) {
	const output = `${result.stdout}\n${result.stderr}`;
	if (/code: 10042|enable R2/i.test(output)) {
		stop(`File storage (Cloudflare calls it R2) is not turned on for this account yet.

Open https://dash.cloudflare.com/?to=/:account/r2/overview and complete the
checkout there. Cloudflare charges nothing for the first 10 GB, but it needs a
way to pay. Then run this again.`);
	}
	if (/workers\.dev subdomain/i.test(output)) {
		const page = output.match(/https:\/\/dash\.cloudflare\.com\/\S*\/workers\/onboarding/)?.[0];
		stop(`This Cloudflare account has not chosen its workers.dev address yet.

Open ${page ?? 'https://dash.cloudflare.com/?to=/:account/workers-and-pages'}
and choose one. It is the last part of the free address your archive starts
with, as in storywell.YOUR-CHOICE.workers.dev. Then run this again.`);
	}
	if (domain && /could not find zone|zone.*not found|code: 10082/i.test(output)) {
		stop(`Cloudflare does not look after “${domain}” in this account, so it cannot
be connected yet. You have three choices:

  - Add the domain to this Cloudflare account, wait until Cloudflare says it is
    active, and run this again.
  - Buy a new domain in this account, under Domain Registration, and run this
    again with that one.
  - Run this again without a domain. The archive starts at a free address.

docs/for-organizations.md explains how to choose.`);
	}
	if (domain && /code: (100117|100116)|already has (externally managed )?DNS records|hostname .* already/i.test(output)) {
		stop(`“${domain}” is already used for something else: it has a DNS record.
Nothing was changed there. If nobody needs that address, remove the record in
Cloudflare under DNS, then run this again. Otherwise choose another address.`);
	}
	stop(`${output.trim()}\n\nThat did not work. The message above is from Cloudflare.`);
}

/** archive.example.org, however it was typed. */
function readDomain(typed) {
	const host = typed.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '');
	if (!host || host === 'none') return '';
	if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host)) stop(`“${typed}” is not a web address. It looks like archive.yourmuseum.org.`);
	if (host.endsWith('.workers.dev')) return '';
	return host;
}

/** The account to use. Someone setting this up for others often has several. */
async function chooseAccount() {
	const accounts = () => {
		const result = run(['wrangler', 'whoami', '--json']);
		return result.status === 0 ? JSON.parse(result.stdout.slice(result.stdout.indexOf('{'))).accounts : null;
	};
	let found = accounts();
	if (!found) {
		console.log('First, sign in to Cloudflare in your browser.');
		spawnSync('npx', ['wrangler', 'login'], { stdio: 'inherit' });
		found = accounts() ?? stop('You are not signed in to Cloudflare, so nothing was set up.');
	}
	const wanted = process.env.CLOUDFLARE_ACCOUNT_ID ?? settings.match(/"account_id":\s*"(\w+)"/)?.[1];
	if (wanted) return found.find((account) => account.id === wanted) ?? { id: wanted, name: wanted };
	if (found.length === 1) return found[0];
	console.log('You can use more than one Cloudflare account:\n');
	found.forEach((account, index) => console.log(`  ${index + 1}. ${account.name}`));
	const answer = await ask('\nWhich one should own this archive? Type its number', 'none');
	return found[Number(answer) - 1] ?? stop('No account was chosen, so nothing was set up.');
}

console.log('\nStorywell setup');

const settingsFile = flag('config') ?? 'wrangler.jsonc';
let settings = readFileSync(settingsFile, 'utf8');
let domain = '';

const account = await chooseAccount();
process.env.CLOUDFLARE_ACCOUNT_ID = account.id;
console.log(`\nUsing the Cloudflare account “${account.name}”.`);

const storage = run(['wrangler', 'r2', 'bucket', 'list']);
if (storage.status !== 0) explain(storage);

const current = settings.match(/"name":\s*"([^"]+)"/)[1];
const name = flag('name') ?? (await ask('Name for your archive’s web address', current));
if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(name)) stop('Use lowercase letters, numbers and hyphens.');

// Publishing under a name that is taken would replace whatever is there, which
// could be somebody's website. A second run of this command is fine.
const ours = current === name && settings.includes(`"account_id": "${account.id}"`);
if (!ours && run(['wrangler', 'deployments', 'list', '--name', name]).status === 0) {
	stop(`This Cloudflare account already has something called “${name}”, and setting up
here would replace it. Nothing was changed. Run this again and choose another
name. If it is your archive and you want a newer version, use the folder you
set it up from.`);
}

const connected = settings.match(/"pattern":\s*"([^"]+)",\s*"custom_domain"/)?.[1] ?? '';
domain = connected || readDomain(flag('domain') ?? (await ask('Your own web address for it, such as archive.yourmuseum.org, if it is on this Cloudflare account', 'none')));

// Remember both, so that later updates and the recover command find this archive.
settings = settings.replace(/"name":\s*"[^"]+"/, `"name": "${name}"`);
if (!settings.includes('"account_id"')) settings = settings.replace(/("name":[^\n]*\n)/, `$1\t"account_id": "${account.id}",\n`);
if (domain && !connected) {
	settings = settings.replace(
		/("account_id":[^\n]*\n)/,
		`$1\t// The archive's own address. A passkey belongs to one address, so it is best not to change it.\n\t"routes": [{ "pattern": "${domain}", "custom_domain": true }],\n\t"vars": { "PUBLIC_ORIGIN": "https://${domain}" },\n`
	);
}
writeFileSync(settingsFile, settings);

console.log('\nBuilding. This takes a minute...');
if (run(['vite', 'build'], { stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0) stop('The build failed. The message above says why.');

console.log('Creating your database and file storage, and publishing...');
const deployed = wrangler(['deploy']);
if (deployed.status !== 0) {
	// A domain that did not work must not stay in the settings.
	if (domain && !connected) writeFileSync(settingsFile, settings.replace(/\t\/\/ The archive's own address\.[^\n]*\n\t"routes":[^\n]*\n\t"vars":[^\n]*\n/, ''));
	explain(deployed);
}
const url = domain ? `https://${domain}` : deployed.stdout.match(/https:\/\/[^\s]+\.workers\.dev/)?.[0] ?? `https://${name}.YOUR-SUBDOMAIN.workers.dev`;

console.log('Making a one-time setup key...');
const key = randomBytes(24).toString('base64url');
const secret = wrangler(['secret', 'put', 'SETUP_KEY'], { input: key });
if (secret.status !== 0) explain(secret);

console.log(`
Done. Your archive is at ${url}

What to do next:

1. ${domain ? `Wait until ${url} opens. A new address can take a few minutes.` : `If you want your own web address, such as archive.yourgroup.org, connect it
   now, before you claim the archive. Sign-in belongs to one address, so moving
   later means everyone signs in afresh. See docs/install.md.`}

2. Open this link to claim the archive.${domain ? '' : ' If you connected your own address, put\n   it in place of the first part.'} Anyone who has this link could claim the
   archive before you, so use it today and do not share it:

   ${url}/setup?key=${key}

   If it says "Page not found", wait a minute and reload. A new address takes a
   little while to be ready everywhere.

3. Print the recovery code it gives you, and keep it away from your devices.

4. In the Desk, open Safekeeping and follow the list there. It starts with
   inviting a second steward and making a copy.

To see whether everything is in order, now or later:

   npm run doctor -- --url ${url}
`);
