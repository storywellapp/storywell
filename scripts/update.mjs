#!/usr/bin/env node
// Brings the newest release of Storywell into your copy of the code.
//
//   npm run update        in a terminal: updates the files, then says what to run
//   GitHub Actions        .github/workflows/update.yml: opens a pull request
//
// A copy made by the Deploy to Cloudflare button shares no history with
// Storywell, so an ordinary git merge cannot work. This compares three sets of
// files instead: the release your copy came from, the newest release, and your
// copy. Your own settings and changes stay unless the new release changed the
// same lines. It has no dependencies, so it runs before anything is installed.

import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Reads JSON that may hold comments and trailing commas, as wrangler.jsonc does. */
export function parseJsonc(text) {
	const plain = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, string) => string ?? '');
	return JSON.parse(plain.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, string) => string ?? ''));
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const sorted = (value) =>
	Array.isArray(value)
		? value.map(sorted)
		: isObject(value)
			? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
			: value;
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const nameOf = (entry) => (isObject(entry) ? (entry.binding ?? entry.name ?? entry.pattern) : undefined);
const isNamedList = (value) => Array.isArray(value) && value.every((entry) => nameOf(entry) !== undefined);
const byName = (list) => Object.fromEntries((list ?? []).map((entry) => [nameOf(entry), entry]));

/** Settings: take what the new release changed, and keep what this copy changed. */
export function mergeSettings(base, ours, theirs) {
	if (ours === undefined) return base === undefined || !same(base, theirs) ? theirs : undefined;
	if (same(ours, base)) return theirs;
	if (same(theirs, base)) return ours;
	if (isNamedList(ours) && isNamedList(theirs)) {
		return Object.values(mergeSettings(isNamedList(base) ? byName(base) : {}, byName(ours), byName(theirs)));
	}
	if (!isObject(ours) || !isObject(theirs)) return ours;
	const merged = {};
	for (const key of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
		const value = mergeSettings(isObject(base) ? base[key] : undefined, ours[key], theirs[key]);
		if (value !== undefined) merged[key] = value;
	}
	return merged;
}

const parseVersion = (text) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text)?.slice(1).map(Number);
export function compareVersions(a, b) {
	const [left, right] = [parseVersion(a), parseVersion(b)];
	for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] - right[i];
	return 0;
}

/** The parts of CHANGELOG.md for releases after `from`, up to and including `to`. */
export function notesBetween(changelog, from, to) {
	return changelog
		.split(/^(?=## )/m)
		.filter((part) => {
			const version = /^## v?(\d+\.\d+\.\d+)/.exec(part)?.[1];
			return version && compareVersions(version, from) > 0 && compareVersions(version, to) <= 0;
		})
		.map((part) => part.trim().replace(/^## /, '### '))
		.join('\n\n');
}

const git = (args, options = {}) =>
	execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], ...options });
const gitLine = (args, options) => git(args, options).trim();

function files(tree) {
	const entries = git(['ls-tree', '-r', '-z', '--full-tree', tree]).split('\0').filter(Boolean);
	return new Map(
		entries.map((entry) => {
			const [, mode, oid, path] = /^(\d+) \w+ (\w+)\t([\s\S]+)$/.exec(entry);
			return [path, { mode, oid }];
		})
	);
}

const text = (entry) => git(['cat-file', 'blob', entry.oid]);
const store = (content) => gitLine(['hash-object', '-w', '--stdin'], { input: content });
const WORKFLOWS = '.github/workflows/';
const UPDATER = `${WORKFLOWS}update.yml`;

/** Builds the new set of files. Returns its tree, and what a person should know about it. */
function combine(baseTree, ourTree, newTree, { skipWorkflows, scratch }) {
	const [base, ours, theirs] = [baseTree, ourTree, newTree].map(files);
	const env = { ...process.env, GIT_INDEX_FILE: join(scratch, 'index') };
	git(['read-tree', ourTree], { env });
	const kept = [];
	const replaced = [];
	const put = (path, entry) =>
		entry
			? git(['update-index', '--add', '--cacheinfo', `${entry.mode},${entry.oid},${path}`], { env })
			: git(['update-index', '--force-remove', '--', path], { env });

	for (const path of new Set([...base.keys(), ...theirs.keys()])) {
		const [was, mine, next] = [base.get(path), ours.get(path), theirs.get(path)];
		if (was?.oid === next?.oid && was?.mode === next?.mode) continue;
		if (mine?.oid === next?.oid) continue;
		// GitHub does not let an Action change workflow files.
		if (skipWorkflows && path.startsWith(WORKFLOWS)) continue;

		const untouched = mine?.oid === was?.oid;
		if (untouched || path === 'package-lock.json') {
			put(path, next);
		} else if (mine && next && (path === 'wrangler.jsonc' || path === 'package.json')) {
			const [before, own, after] = [was ? parseJsonc(text(was)) : {}, parseJsonc(text(mine)), parseJsonc(text(next))];
			const merged = mergeSettings(before, own, after);
			if (path === 'package.json') merged.version = after.version;
			put(path, same(merged, after) ? next : { ...next, oid: store(`${JSON.stringify(merged, null, '\t')}\n`) });
			if (path === 'wrangler.jsonc') kept.push(path);
		} else if (was && mine && next) {
			const names = ['mine', 'was', 'next'].map((name) => join(scratch, name));
			[mine, was, next].forEach((entry, i) => writeFileSync(names[i], git(['cat-file', 'blob', entry.oid], { encoding: 'buffer' })));
			const result = spawnSync('git', ['merge-file', '-p', ...names], { maxBuffer: 1 << 28 });
			put(path, result.status === 0 ? { ...next, oid: store(result.stdout) } : next);
			(result.status === 0 ? kept : replaced).push(path);
		} else {
			put(path, next);
			if (mine) replaced.push(path);
		}
	}
	const updater = ours.get(UPDATER);
	return {
		tree: gitLine(['write-tree'], { env }),
		kept,
		replaced,
		updaterChanged: Boolean(skipWorkflows && updater && theirs.has(UPDATER) && updater.oid !== theirs.get(UPDATER).oid)
	};
}

function letter({ from, to, notes, kept, replaced, updaterChanged, source }) {
	const list = (paths) => paths.map((path) => `- \`${path}\``).join('\n');
	return [
		`Storywell ${to} is ready for your archive. You are using ${from}.`,
		`## What is new\n\n${notes || `See ${source}/releases.`}`,
		`## What to do

1. Make a safekeeping copy of your archive first. In the Desk, open Safekeeping.
2. Press **Merge pull request** below, then **Confirm merge**.
3. Wait about five minutes. Cloudflare publishes the new version by itself.
4. Open your archive, sign in, and look at a few items. The database brings itself up to date on that first visit.

There is no hurry unless the notes above mention a security fix. Your records and files are kept in Cloudflare, outside this code, and merging does not move them.`,
		kept.length ? `## Kept from your copy\n\nYour own settings or changes in these files were kept:\n\n${list(kept)}` : '',
		replaced.length
			? `## Please check\n\nThese files differed from the release your copy came from, in the same places the new version changes them. The new version was used. If you or someone else changed them on purpose, ask that person to look before you merge:\n\n${list(replaced)}`
			: '',
		updaterChanged
			? `## One thing to do by hand\n\nThe file that checks for updates has changed too, and GitHub does not let it change itself. After merging, replace the contents of \`${UPDATER}\` with [the new version](${source}/blob/v${to}/${UPDATER}).`
			: '',
		`## If something goes wrong

In the Cloudflare dashboard, open your Worker, then Deployments, and roll back to the version before this one. If these notes say the database changed, ask for help before you roll back: [the install guide](${source}/blob/v${to}/docs/install.md#upgrading) explains why.`
	]
		.filter(Boolean)
		.join('\n\n');
}

async function github(path, method = 'GET', body) {
	const { GITHUB_API_URL = 'https://api.github.com', GITHUB_REPOSITORY, GH_TOKEN } = process.env;
	const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
		method,
		headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'storywell-update' },
		body: body && JSON.stringify(body)
	});
	const data = await response.json();
	if (!response.ok) throw Object.assign(new Error(data.message ?? `GitHub answered ${response.status}`), { status: response.status });
	return data;
}

/** Says something in the log, and on the page GitHub shows for this run. */
function say(message) {
	console.log(message);
	if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n\n`);
}

class Problem extends Error {}

async function openPullRequest({ commit, from, to, body }) {
	const { GITHUB_REPOSITORY, GITHUB_SERVER_URL = 'https://github.com', GITHUB_REF_NAME = 'main', GITHUB_EVENT_NAME } = process.env;
	const prefix = 'storywell-update-';
	const branch = `${prefix}${to}`;
	const owner = GITHUB_REPOSITORY.split('/')[0];

	const earlier = await github(`/pulls?state=all&head=${owner}:${branch}`);
	const waiting = earlier.find((pull) => pull.state === 'open');
	if (!waiting && earlier.length && GITHUB_EVENT_NAME === 'schedule') {
		say(`Version ${to} was offered before and closed, so it is not offered again. To get it anyway, press Run workflow.`);
		return;
	}
	git(['push', '--force', 'origin', `${commit}:refs/heads/${branch}`]);
	if (waiting) {
		await github(`/pulls/${waiting.number}`, 'PATCH', { body });
		say(`Version ${to} is waiting for you: ${waiting.html_url}`);
		return;
	}
	const title = `Update Storywell from ${from} to ${to}`;
	let pull;
	try {
		pull = await github('/pulls', 'POST', { title, head: branch, base: GITHUB_REF_NAME, body });
	} catch (error) {
		if (error.status !== 403) throw error;
		const link = `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/compare/${GITHUB_REF_NAME}...${branch}?quick_pull=1&title=${encodeURIComponent(title)}`;
		throw new Problem(`Version ${to} is ready, but this repository does not let Actions open pull requests.

**To use it now:** open ${link} and press **Create pull request**.

**To fix this for next time:** open ${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/settings/actions, scroll to **Workflow permissions**, tick **Allow GitHub Actions to create and approve pull requests**, and press **Save**. If the box cannot be ticked, an owner of your GitHub organization has to allow it in the organization's settings first.

${body}`);
	}
	// An older offer that was never merged would now take the archive backwards.
	for (const old of await github('/pulls?state=open&per_page=100')) {
		if (old.head.ref.startsWith(prefix) && old.head.ref !== branch) await github(`/pulls/${old.number}`, 'PATCH', { state: 'closed' });
	}
	say(`Version ${to} is ready for you to read and merge: ${pull.html_url}`);
}

async function main() {
	process.chdir(gitLine(['rev-parse', '--show-toplevel']));
	const inAction = process.env.GITHUB_ACTIONS === 'true';
	const product = readFileSync('src/lib/shared/product.ts', 'utf8');
	const source = process.env.STORYWELL_SOURCE || /SOURCE_URL = '([^']+)'/.exec(product)[1];
	if (inAction && source.toLowerCase().endsWith(`/${process.env.GITHUB_REPOSITORY.toLowerCase()}`)) {
		console.log('This is Storywell itself, so there is nothing to update from.');
		return;
	}

	const scratch = mkdtempSync(join(tmpdir(), 'storywell-update-'));
	try {
		const identity = ['-c', 'user.name=Storywell update', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', '-c', 'commit.gpgsign=false'];
		const commitTree = (tree, message) => gitLine([...identity, 'commit-tree', tree, '-p', 'HEAD', '-m', message]);

		// Anything changed but not committed is saved as its own commit first.
		if (gitLine(['status', '--porcelain'])) {
			if (inAction) throw new Problem('The checkout has changes in it, which should not happen in a GitHub Action.');
			git(['add', '--all']);
			git(['update-ref', 'HEAD', commitTree(gitLine(['write-tree']), 'Your copy, before the Storywell update')]);
		}

		const from = JSON.parse(readFileSync('package.json', 'utf8')).version;
		try {
			git(['fetch', '--quiet', '--no-tags', source, '+refs/tags/v*:refs/storywell/v*']);
		} catch {
			throw new Problem(`Could not reach ${source}. Try again later. If this keeps happening, Storywell may have moved: look at https://storywell.app for its new address.`);
		}
		const releases = git(['for-each-ref', '--format=%(refname:lstrip=2)', 'refs/storywell'])
			.split('\n')
			.filter(parseVersion)
			.sort(compareVersions);
		const newest = releases.at(-1);
		if (!newest || compareVersions(newest, from) <= 0) {
			say(`Your archive has the newest version of Storywell, ${from}. There is nothing to do.`);
			return;
		}
		const base = releases.filter((version) => compareVersions(version, from) <= 0).at(-1);
		if (!base) throw new Problem(`Your copy says it is version ${from}, which is older than any published release, so it cannot be updated automatically. Ask for help at ${source}/issues.`);

		const to = newest.slice(1);
		const tree = (version) => `refs/storywell/${version}^{tree}`;
		const result = combine(tree(base), 'HEAD^{tree}', tree(newest), { skipWorkflows: inAction, scratch });
		const changelog = files(tree(newest)).get('CHANGELOG.md');
		const notes = changelog ? notesBetween(text(changelog), from, to) : '';
		const commit = commitTree(result.tree, `Update Storywell from ${from} to ${to}`);

		if (inAction) {
			await openPullRequest({ commit, from, to, body: letter({ from, to, notes, source, ...result }) });
			return;
		}
		git(['reset', '--quiet', '--hard', commit]);
		console.log(`\nYour files are now Storywell ${to}. They were ${from}.\n\n${notes}\n`);
		if (result.replaced.length) console.log(`The new version replaced changes in these files:\n  ${result.replaced.join('\n  ')}\nYour version of them is still in the commit before this one.\n`);
		console.log('To publish it, make a safekeeping copy of your archive, then run:\n\n  npm install && npm run build && npm run deploy\n');
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	main().catch((error) => {
		if (!(error instanceof Problem)) throw error;
		say(error.message);
		if (process.env.GITHUB_ACTIONS) console.log('::error::Storywell needs a hand with this update. The run summary says what to do.');
		process.exitCode = 1;
	});
}
