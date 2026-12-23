#!/usr/bin/env node
// Looks at an archive from outside and says what is in order and what to fix.
// It changes nothing, and it cannot see inside a collection.
//
//   npm run doctor -- --url https://archive.example.org
//
// In the folder you set the archive up from, it also looks at the Cloudflare
// account behind it. Add --json for a program to read.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { compareVersions, parseJsonc } from './update.mjs';

const flag = (name) => {
	const index = process.argv.indexOf(`--${name}`);
	return index === -1 ? undefined : process.argv[index + 1];
};
const settingsFile = flag('config') ?? 'wrangler.jsonc';
const settings = existsSync(settingsFile) ? parseJsonc(readFileSync(settingsFile, 'utf8')) : {};
const url = (flag('url') ?? settings.vars?.PUBLIC_ORIGIN ?? '').replace(/\/+$/, '');
if (!/^https?:\/\/[^/]+$/.test(url)) {
	console.error('Usage: npm run doctor -- --url https://your-archive.example');
	process.exit(2);
}

const found = [];
/** state: ok, todo (worth doing) or bad (it will not work until this is fixed). */
const say = (state, what, fix = '') => found.push({ state, what, ...(fix && { fix }) });
const get = (path, options) => fetch(url + path, { redirect: 'manual', signal: AbortSignal.timeout(15_000), ...options });

async function fromOutside() {
	const { protocol, hostname } = new URL(url);
	const here = ['localhost', '127.0.0.1'].includes(hostname);
	let robots;
	try {
		robots = await get('/robots.txt');
	} catch (error) {
		const code = error.cause?.code ?? error.name;
		if (code === 'ENOTFOUND') return say('bad', `No computer answers to ${hostname}.`, 'The web address is not connected yet, or it was not renewed. A new one can take up to a day.');
		if (/CERT|SSL|TLS/i.test(code)) return say('bad', `The certificate of ${hostname} is not right (${code}).`, 'A new address can take some minutes to get one. If it stays, look at the address in Cloudflare or at the web server in front.');
		return say('bad', `${url} does not answer (${code}).`, 'See whether the server is running, or whether the Cloudflare account has a problem with its payment.');
	}
	if (!robots.ok) return say('bad', `${url} answers with an error (${robots.status}).`, 'If it was set up a moment ago, wait a minute and try again.');
	const tool = await get('/storywell.mjs').then((r) => (r.ok ? r.text() : ''));
	if (!tool.includes('Storywell')) return say('bad', `Something answers at ${url}, and it is not Storywell.`, 'Check the address. If you set it up a moment ago, wait a minute and try again.');
	say('ok', `The archive answers at ${url}.`);
	if (protocol === 'http:' && !here) say('bad', 'The address starts with http.', 'Nobody can sign in without https. docs/self-hosting.md has the simplest ways to get it.');

	const setup = await get('/setup');
	if (setup.status === 200) {
		const page = await setup.text();
		if (page.includes('SETUP_KEY')) say('bad', 'It has no setup key, so nobody can claim it.', 'Run: npx wrangler secret put SETUP_KEY');
		else say('todo', 'Nobody has claimed it yet.', `Open ${url}/setup and enter the setup key.`);
	} else say('ok', 'It has an owner.');

	// A company between the archive and its visitors can add programs of its own to the pages, such as a visitor counter.
	const page = await get('/', { headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (storywell-doctor)' }, redirect: 'follow' }).then((r) => r.text());
	const added = [...new Set([...page.matchAll(/<script[^>]+src=["']?(?:https?:)?\/\/([^/"'\s>]+)/gi)].map(([, host]) => host).filter((host) => host !== new URL(url).host))];
	if (added.some((host) => host.endsWith('cloudflareinsights.com')))
		say('bad', 'Cloudflare adds its own visitor counter to your pages.', 'Update to version 0.4.0 or later, which keeps it out. Or turn it off in Cloudflare: open Web Analytics, choose Manage site next to your domain, and then Disable.');
	else if (added.length) say('bad', `Something adds a program from ${added.join(', ')} to your pages.`, 'Storywell never does this. Look at the settings of the company that looks after your domain.');
	else say('ok', 'The pages load no program from another company.');

	const elsewhere = settings.vars?.PUBLIC_ORIGIN;
	if (elsewhere && elsewhere !== url) say('todo', `Sign-in belongs to ${elsewhere}, and you asked about ${url}.`, 'Give people the first of these addresses.');
}

async function version() {
	const mine = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
	try {
		const response = await fetch('https://api.github.com/repos/storywellapp/storywell/releases/latest', { signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': 'storywell-doctor' } });
		if (!response.ok) throw new Error();
		const newest = (await response.json()).tag_name.replace(/^v/, '');
		if (compareVersions(newest, mine) > 0) say('todo', `The program in this folder is version ${mine}, and the newest is ${newest}.`, 'Make a copy in Safekeeping, then follow “Upgrading” in docs/install.md.');
		else say('ok', `The program in this folder is the newest version, ${mine}.`);
	} catch {
		say('todo', 'We could not ask GitHub which version is the newest.', 'Look at https://github.com/storywellapp/storywell/releases');
	}
}

function account() {
	const wrangler = (...args) => spawnSync('npx', ['wrangler', ...args], { encoding: 'utf8', env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: settings.account_id } });
	const who = wrangler('whoami', '--json');
	if (who.status !== 0) return say('todo', 'You are not signed in to Cloudflare here, so its account was not looked at.', 'Run: npx wrangler login');
	const accounts = JSON.parse(who.stdout.slice(who.stdout.indexOf('{'))).accounts ?? [];
	const ours = accounts.find((one) => one.id === settings.account_id);
	if (!ours) return say('bad', 'You are signed in to a different Cloudflare account from the one that holds this archive.', 'Run: npx wrangler login');
	say('ok', `You can open its Cloudflare account, “${ours.name}”.`);
	if (wrangler('deployments', 'list', '--name', settings.name).status !== 0) return say('bad', `That account has no program called “${settings.name}”.`, 'Run: npm run setup');
	if (wrangler('r2', 'bucket', 'list').status !== 0) say('bad', 'File storage (R2) is not turned on in that account.', 'Turn it on in Cloudflare, under Storage & databases.');
	const secrets = wrangler('secret', 'list', '--name', settings.name);
	if (secrets.status === 0 && !secrets.stdout.includes('SETUP_KEY')) say('bad', 'The setup key is gone. The nightly second copy needs it, even after the archive is claimed.', 'Run: npx wrangler secret put SETUP_KEY');
	if (!settings.routes?.length) say('todo', 'It has no web address of its own in this folder’s settings.', 'If you connected one in Cloudflare’s dashboard, all is well. See “Your own web address” in docs/install.md.');
}

await Promise.all([fromOutside(), version()]);
if (settings.account_id) account();
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) say('todo', `This computer has Node.js ${process.versions.node}.`, 'Storywell’s commands need 22.18 or newer, from nodejs.org.');

if (process.argv.includes('--json')) console.log(JSON.stringify({ url, found }, null, 2));
else {
	const mark = { ok: '  ok   ', todo: '  do   ', bad: '  FIX  ' };
	console.log(`\n${url}\n`);
	for (const { state, what, fix } of found.sort((a, b) => 'bad todo ok'.indexOf(a.state) - 'bad todo ok'.indexOf(b.state))) console.log(`${mark[state]}${what}${fix ? `\n         ${fix}` : ''}`);
	console.log(`\nWhat only a steward can see, such as when the last copy was made, is in the Desk\nunder Safekeeping.\n`);
}
process.exit(found.some(({ state }) => state === 'bad') ? 1 : 0);
