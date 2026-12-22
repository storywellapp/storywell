// The updater, run for real against two git repositories in a temporary folder:
// one standing in for Storywell, and one for a museum's copy, made the way the
// Deploy to Cloudflare button makes it (one commit, no shared history, no
// workflow files, its own name and database id). A small server plays GitHub.

import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mergeSettings, notesBetween, parseJsonc } from '../scripts/update.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'storywell-update-test-'));
const at = (...parts) => join(work, ...parts);
const git = (cwd, ...args) =>
	execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.org', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
const write = (dir, files) => {
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
	}
};
const commit = (dir, message) => (git(dir, 'add', '-A'), git(dir, 'commit', '-qm', message));

const lines = (changes = {}) => Array.from({ length: 12 }, (_, i) => changes[i] ?? `line ${i}`).join('\n') + '\n';
const config = (extra) => ({ name: 'storywell', compatibility_date: '2026-10-01', d1_databases: [{ binding: 'DB', migrations_dir: 'migrations' }], r2_buckets: [{ binding: 'FILES' }], ...extra });

const pulls = [];
let refusePulls = false;
let server;
let api;

before(async () => {
	server = createServer(async (request, response) => {
		let body = '';
		for await (const chunk of request) body += chunk;
		const data = body && JSON.parse(body);
		const url = new URL(request.url, 'http://x');
		const answer = (status, value) => (response.writeHead(status, { 'content-type': 'application/json' }), response.end(JSON.stringify(value)));
		const number = Number(url.pathname.match(/\/pulls\/(\d+)$/)?.[1]);
		if (request.method === 'GET') {
			const head = url.searchParams.get('head')?.split(':')[1];
			return answer(200, pulls.filter((pull) => (!head || pull.head.ref === head) && (url.searchParams.get('state') === 'all' || pull.state === 'open')));
		}
		if (request.method === 'PATCH') return answer(200, Object.assign(pulls.find((pull) => pull.number === number), data));
		if (refusePulls) return answer(403, { message: 'GitHub Actions is not permitted to create or approve pull requests.' });
		pulls.push({ ...data, number: pulls.length + 1, state: 'open', head: { ref: data.head }, html_url: `https://github.example/pull/${pulls.length + 1}` });
		answer(201, pulls.at(-1));
	}).listen(0);
	await new Promise((resolve) => server.once('listening', resolve));
	api = `http://127.0.0.1:${server.address().port}`;

	// Storywell, with two releases and some unreleased work after them.
	mkdirSync(at('upstream'));
	git(at('upstream'), 'init', '-qb', 'main');
	mkdirSync(at('upstream', 'scripts'));
	cpSync(join(root, 'scripts/update.mjs'), at('upstream', 'scripts/update.mjs'));
	write(at('upstream'), {
		'package.json': { name: 'storywell', private: true, version: '0.2.0', scripts: { build: 'vite build' } },
		'wrangler.jsonc': `// Settings\n${JSON.stringify(config())}`,
		'src/lib/shared/product.ts': `export const SOURCE_URL = 'https://github.com/storywellapp/storywell';\n`,
		'CHANGELOG.md': '# Changes\n\n## 0.2.0\n\n- Old news.\n',
		'.github/workflows/ci.yml': 'name: CI\n',
		'app.txt': lines(),
		'theme.txt': lines(),
		'old.txt': 'going away\n',
		'bin.dat': '\0\x01old'
	});
	commit(at('upstream'), 'First');
	git(at('upstream'), 'tag', 'v0.2.0');
	git(at('upstream'), 'rm', '-q', 'old.txt');
	write(at('upstream'), {
		'package.json': { name: 'storywell', private: true, version: '0.3.0', scripts: { build: 'vite build', extra: 'x' } },
		'wrangler.jsonc': `// Settings\n${JSON.stringify(config({ compatibility_date: '2026-12-01', keep_vars: true, ratelimits: [{ name: 'RL', namespace_id: '1001' }] }))}`,
		'CHANGELOG.md': '# Changes\n\n## 0.3.0\n\n- Exhibits.\n\n## 0.2.0\n\n- Old news.\n',
		'.github/workflows/ci.yml': 'name: CI two\n',
		'app.txt': lines({ 10: 'new ten' }),
		'theme.txt': lines({ 5: 'new five' }),
		'new.txt': 'hello\n',
		'bin.dat': '\0\x01new'
	});
	commit(at('upstream'), 'Second');
	git(at('upstream'), 'tag', 'v0.3.0');
	write(at('upstream'), { 'app.txt': 'unreleased\n' });
	commit(at('upstream'), 'Not released');

	// The museum's copy.
	git(work, 'clone', '-q', '-b', 'v0.2.0', at('upstream'), 'copy');
	rmSync(at('copy', '.git'), { recursive: true });
	rmSync(at('copy', '.github'), { recursive: true });
	git(at('copy'), 'init', '-qb', 'main');
	write(at('copy'), {
		'package.json': { name: 'museum-archive', private: true, version: '0.2.0', scripts: { build: 'vite build' } },
		'wrangler.jsonc': { ...config(), name: 'museum-archive', d1_databases: [{ binding: 'DB', migrations_dir: 'migrations', database_name: 'museum', database_id: 'abc-123' }] }
	});
	commit(at('copy'), 'source repo import');
	write(at('copy'), {
		'.github/workflows/update.yml': 'added by hand\n',
		'app.txt': lines({ 1: 'our own line' }),
		'theme.txt': lines({ 5: 'our five' }),
		'ours.txt': 'ours\n'
	});
	commit(at('copy'), 'Our changes');
	git(work, 'clone', '-q', '--bare', 'copy', 'origin.git');
});

after(() => {
	server.close();
	rmSync(work, { recursive: true, force: true });
});

/** One run of the Action: a shallow checkout, then the script. */
let runs = 0;
function runAction(env = {}) {
	const dir = `run${++runs}`;
	git(work, 'clone', '-q', '--depth', '1', `file://${at('origin.git')}`, dir);
	const summary = at(`${dir}.md`);
	writeFileSync(summary, '');
	return new Promise((resolve) => {
		execFile(process.execPath, ['scripts/update.mjs'], {
			cwd: at(dir),
			env: {
				...process.env, GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'museum/museum-archive', GITHUB_REF_NAME: 'main', GITHUB_EVENT_NAME: 'schedule',
				GITHUB_API_URL: api, GITHUB_STEP_SUMMARY: summary, GH_TOKEN: 'none', STORYWELL_SOURCE: `file://${at('upstream')}`, ...env
			}
		}, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr, summary: readFileSync(summary, 'utf8') }));
	});
}
const show = (path, ref = 'storywell-update-0.3.0') => git(at('origin.git'), 'show', `${ref}:${path}`);

test('settings: ids stay, new bindings arrive', () => {
	const merged = mergeSettings(
		{ a: 1, date: 'old', vars: { X: '1' }, list: [{ binding: 'DB' }], flags: ['one'] },
		{ a: 2, date: 'old', vars: { X: '1', MINE: 'yes' }, list: [{ binding: 'DB', id: '9' }], flags: ['one'] },
		{ a: 1, date: 'new', vars: { X: '2' }, list: [{ binding: 'DB', dir: 'm' }, { binding: 'NEW' }], flags: ['one', 'two'] }
	);
	assert.deepEqual(merged, { a: 2, date: 'new', vars: { X: '2', MINE: 'yes' }, list: [{ binding: 'DB', id: '9', dir: 'm' }, { binding: 'NEW' }], flags: ['one', 'two'] });
	assert.deepEqual(parseJsonc('{ // note\n "a": "http://x/*y*/", /* z */ "b": [1, 2,], }'), { a: 'http://x/*y*/', b: [1, 2] });
	assert.equal(notesBetween('# T\n\n## 0.4.0\n\nd\n\n## 0.3.0\n\nc\n\n## 0.2.0\n\nb\n', '0.2.0', '0.3.0'), '### 0.3.0\n\nc');
});

test('this repository’s own settings file can be read', () => {
	assert.equal(parseJsonc(readFileSync(join(root, 'wrangler.jsonc'), 'utf8')).name, 'storywell');
});

test('the install guide shows the same workflow file that is in the repository', () => {
	const guide = readFileSync(join(root, 'docs/install.md'), 'utf8');
	assert.equal(guide.match(/```yaml\n([\s\S]*?)```/)[1], readFileSync(join(root, '.github/workflows/update.yml'), 'utf8'));
});

test('Storywell’s own repository is left alone', async () => {
	const run = await runAction({ STORYWELL_SOURCE: '', GITHUB_REPOSITORY: 'storywellapp/storywell' });
	assert.equal(run.code, 0, run.stderr);
	assert.match(run.stdout, /nothing to update from/);
	assert.equal(pulls.length, 0);
});

test('when Storywell cannot be reached, it says so', async () => {
	const run = await runAction({ STORYWELL_SOURCE: `file://${at('nowhere')}` });
	assert.equal(run.code, 1);
	assert.match(run.summary, /Could not reach/);
});

test('when GitHub refuses the pull request, the run explains what to press', async () => {
	refusePulls = true;
	const run = await runAction();
	refusePulls = false;
	assert.equal(run.code, 1);
	assert.match(run.summary, /compare\/main\.\.\.storywell-update-0\.3\.0\?quick_pull=1/);
	assert.match(run.summary, /Allow GitHub Actions to create and approve pull requests/);
	assert.equal(pulls.length, 0);
});

test('a new release becomes one pull request, with the museum’s own settings kept', async () => {
	pulls.push({ number: 1, state: 'open', head: { ref: 'storywell-update-0.2.5' }, html_url: '' });
	const main = git(at('origin.git'), 'rev-parse', 'main');
	const run = await runAction();
	assert.equal(run.code, 0, run.stderr + run.stdout);
	assert.equal(pulls.length, 2);
	assert.equal(pulls[0].state, 'closed', 'the older offer is closed');
	const { title, base, body } = pulls[1];
	assert.equal(title, 'Update Storywell from 0.2.0 to 0.3.0');
	assert.equal(base, 'main');
	assert.match(body, /Exhibits/);
	assert.doesNotMatch(body, /Old news/);
	assert.match(body, /Please check[\s\S]*theme\.txt/);

	assert.equal(git(at('origin.git'), 'rev-parse', 'main'), main, 'nothing is published yet');
	assert.equal(git(at('origin.git'), 'rev-parse', 'storywell-update-0.3.0^'), main, 'one commit on top of their own');
	assert.deepEqual(JSON.parse(show('wrangler.jsonc')), {
		...config({ compatibility_date: '2026-12-01', keep_vars: true, ratelimits: [{ name: 'RL', namespace_id: '1001' }] }),
		name: 'museum-archive',
		d1_databases: [{ binding: 'DB', migrations_dir: 'migrations', database_name: 'museum', database_id: 'abc-123' }]
	});
	assert.deepEqual(JSON.parse(show('package.json')), { name: 'museum-archive', private: true, version: '0.3.0', scripts: { build: 'vite build', extra: 'x' } });
	assert.equal(show('app.txt'), lines({ 1: 'our own line', 10: 'new ten' }).trim(), 'both changes, and nothing unreleased');
	assert.equal(show('theme.txt'), lines({ 5: 'new five' }).trim());
	assert.equal(show('ours.txt'), 'ours');
	assert.equal(show('new.txt'), 'hello');
	assert.throws(() => show('old.txt'));
	assert.equal(git(at('origin.git'), 'ls-tree', '-r', '--name-only', 'storywell-update-0.3.0', '.github'), '.github/workflows/update.yml');
	assert.equal(show('.github/workflows/update.yml'), 'added by hand');
});

test('running again changes nothing, and a closed offer is not repeated on the schedule', async () => {
	await runAction();
	assert.equal(pulls.length, 2);
	pulls[1].state = 'closed';
	const scheduled = await runAction();
	assert.match(scheduled.summary, /not offered again/);
	assert.equal(pulls.length, 2);
	await runAction({ GITHUB_EVENT_NAME: 'workflow_dispatch' });
	assert.equal(pulls.length, 3, 'asking by hand offers it again');
});

test('after merging, the archive has the newest version', async () => {
	git(at('origin.git'), 'update-ref', 'refs/heads/main', 'storywell-update-0.3.0');
	const run = await runAction();
	assert.equal(run.code, 0, run.stderr);
	assert.match(run.summary, /has the newest version of Storywell, 0\.3\.0/);
});

test('in a terminal, uncommitted settings survive and nothing is lost', () => {
	git(work, 'clone', '-q', '-b', 'v0.2.0', at('upstream'), 'terminal');
	const mine = { ...config(), name: 'my-photos' };
	write(at('terminal'), { 'wrangler.jsonc': mine, 'theme.txt': lines({ 5: 'mine' }) });
	const env = { ...process.env, STORYWELL_SOURCE: `file://${at('upstream')}` };
	delete env.GITHUB_ACTIONS;
	const output = execFileSync(process.execPath, ['scripts/update.mjs'], { cwd: at('terminal'), encoding: 'utf8', env });
	assert.match(output, /now Storywell 0\.3\.0/);
	const merged = JSON.parse(readFileSync(at('terminal', 'wrangler.jsonc'), 'utf8'));
	assert.equal(merged.name, 'my-photos');
	assert.equal(merged.compatibility_date, '2026-12-01');
	assert.equal(git(at('terminal'), 'show', 'HEAD^:theme.txt'), lines({ 5: 'mine' }).trim());
	assert.ok(existsSync(at('terminal', 'new.txt')));
	assert.equal(git(at('terminal'), 'status', '--porcelain'), '');
});
