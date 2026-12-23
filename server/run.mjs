#!/usr/bin/env node
// Runs Storywell on an ordinary computer or server, with no Cloudflare account.
// It is the same program. Everything it keeps is in one folder:
//
//   archive.db   the catalog, the history and the settings (a SQLite database)
//   files/       every photograph, document and recording
//   snapshots/   a copy of the catalog from each of the last seven nights, and from
//                before each new version
//
//   node storywell-server.mjs                     start it, on this computer only
//   node storywell-server.mjs --port 80 --host 0.0.0.0 --data /srv/archive
//   node storywell-server.mjs recover             a one-day link when everyone is locked out
//
// The same things can be set as PORT, HOST, STORYWELL_DATA, PUBLIC_ORIGIN and
// TRUST_PROXY (1 when a web server such as Caddy stands in front).

import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase } from './database.mjs';
import { env } from './env.mjs';
import { openMeaning } from './meaning.mjs';
import { openStorage } from './storage.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
	const index = args.indexOf(`--${name}`);
	return index === -1 ? fallback : args[index + 1];
};

const data = resolve(option('data', process.env.STORYWELL_DATA ?? 'storywell-data'));
const port = Number(option('port', process.env.PORT ?? 8833));
const host = option('host', process.env.HOST ?? '127.0.0.1');
const publicOrigin = option('origin', process.env.PUBLIC_ORIGIN)?.replace(/\/$/, '');
const trustProxy = (process.env.TRUST_PROXY ?? '') === '1';
const assets = fileURLToPath(new URL('./public/', import.meta.url));

mkdirSync(join(data, 'files'), { recursive: true });
const existed = existsSync(join(data, 'archive.db'));
const database = openDatabase(join(data, 'archive.db'));
keepBeforeUpdate();
const address = publicOrigin ?? `http://localhost:${port}`;

if (args[0] === 'recover') {
	const token = randomBytes(32).toString('base64url');
	const hash = createHash('sha256').update(token).digest('hex');
	const now = Date.now();
	const { meta } = await database
		.prepare(
			`INSERT INTO invite (token_hash, id, kind, label, member_id, created_at, expires_at)
			 SELECT ?, ?, 'recover', 'Make a new passkey', id, ?, ? FROM member WHERE is_owner = 1 AND disabled_at IS NULL ORDER BY created_at LIMIT 1`
		)
		.bind(hash, hash.slice(0, 22), now, now + 86400000)
		.run();
	console.log(meta.changes ? `\nOpen this link within a day. It works once:\n\n  ${address}/join/${token}\n` : '\nThis archive has no owner yet. Start it and open /setup.\n');
	process.exit(meta.changes ? 0 : 1);
}

/** A new version may change the database on its first visit, so the catalog as it was is kept first. */
function keepBeforeUpdate() {
	const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
	const note = join(data, 'version.txt');
	const last = existsSync(note) ? readFileSync(note, 'utf8').trim() : '';
	if (last === version) return;
	if (existed) {
		mkdirSync(join(data, 'snapshots'), { recursive: true });
		const to = join(data, 'snapshots', `before-${version.replace(/[^\w.-]/g, '')}.db`);
		if (!existsSync(to)) database.snapshot(to);
	}
	writeFileSync(note, `${version}\n`);
}

/** The key that claims a new archive. Made here if nobody chose one. */
function setupKey() {
	if (process.env.SETUP_KEY) return process.env.SETUP_KEY;
	const file = join(data, 'setup-key.txt');
	if (!existsSync(file)) writeFileSync(file, `${randomBytes(18).toString('base64url')}\n`, { mode: 0o600 });
	return readFileSync(file, 'utf8').trim();
}

/** At most so many of one thing each minute from one address. */
function limiter(limit) {
	let counts = new Map();
	setInterval(() => (counts = new Map()), 60000).unref();
	return {
		async limit({ key }) {
			const count = (counts.get(key) ?? 0) + 1;
			counts.set(key, count);
			return { success: count <= limit };
		}
	};
}

// The app reads a stored file through this when it checks for damage.
crypto.DigestStream ??= class extends WritableStream {
	constructor(name) {
		const hash = createHash(name.replace('-', '').toLowerCase());
		let finish, fail;
		const digest = new Promise((done, failed) => ((finish = done), (fail = failed)));
		digest.catch(() => {});
		super({
			write: (chunk) => void hash.update(chunk),
			close: () => {
				const bytes = hash.digest();
				finish(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
			},
			abort: fail
		});
		this.digest = digest;
	}
};

const TYPES = {
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.webp': 'image/webp',
	'.woff2': 'font/woff2',
	'.wasm': 'application/wasm',
	'.gz': 'application/gzip',
	'.txt': 'text/plain; charset=utf-8'
};

/** The program's own files: styles, scripts and fonts. Nothing from the archive is here. */
function assetFor(pathname) {
	let name;
	try {
		name = decodeURIComponent(pathname).slice(1);
	} catch {
		return null;
	}
	if (!name || name.startsWith('_headers') || name.includes('\0')) return null;
	const path = resolve(assets, name);
	if (!path.startsWith(resolve(assets) + sep)) return null;
	const found = statSync(path, { throwIfNoEntry: false });
	return found?.isFile() ? { path, size: found.size, lasting: pathname.startsWith('/_app/immutable/') } : null;
}

function assetResponse(asset) {
	return new Response(Readable.toWeb(createReadStream(asset.path)), {
		headers: {
			'Content-Type': TYPES[extname(asset.path)] ?? 'application/octet-stream',
			'Content-Length': String(asset.size),
			'Cache-Control': asset.lasting ? 'public, immutable, max-age=31536000' : 'no-cache',
			'X-Content-Type-Options': 'nosniff'
		}
	});
}

Object.assign(env, {
	DB: database,
	FILES: openStorage(join(data, 'files')),
	ASSETS: {
		async fetch(input) {
			const asset = assetFor(new URL(input.url ?? input).pathname);
			return asset ? assetResponse(asset) : new Response('Not found', { status: 404 });
		}
	},
	SETUP_KEY: setupKey(),
	...(publicOrigin ? { PUBLIC_ORIGIN: publicOrigin } : {}),
	...(process.env.DEMO_MODE ? { DEMO_MODE: process.env.DEMO_MODE } : {}),
	...(process.env.RATE_LIMITS === 'off' ? {} : { RL_STRICT: limiter(10), RL_GENERAL: limiter(120) }),
	// Speech recognition, as a module with a run() of its own. Without it, the archive says it has none.
	...(process.env.STORYWELL_AI ? { AI: await import(pathToFileURL(resolve(process.env.STORYWELL_AI)).href) } : {}),
	// Search by meaning. Nothing is fetched or started until an owner turns it on. Tests put a stand-in here.
	MEANING: process.env.STORYWELL_MEANING ? await import(pathToFileURL(resolve(process.env.STORYWELL_MEANING)).href) : openMeaning(join(data, 'models', 'meaning')),
	SELF_HOSTED: '1'
});

const { default: app } = await import('../worker/index.ts');

function toRequest(incoming) {
	const forwarded = (name) => (trustProxy ? incoming.headers[name]?.split(',')[0].trim() : undefined);
	const protocol = forwarded('x-forwarded-proto') === 'https' ? 'https' : 'http';
	const url = new URL(incoming.url, `${protocol}://${forwarded('x-forwarded-host') ?? incoming.headers.host ?? `localhost:${port}`}`);
	const headers = new Headers();
	for (const [name, value] of Object.entries(incoming.headers)) {
		// Whoever is asking does not get to say what their own address is.
		if (name.startsWith(':') || name === 'cf-connecting-ip') continue;
		for (const one of [value].flat()) headers.append(name, one);
	}
	headers.set('cf-connecting-ip', forwarded('x-forwarded-for') ?? incoming.socket.remoteAddress ?? '');
	const hasBody = !['GET', 'HEAD'].includes(incoming.method);
	return new Request(url, { method: incoming.method, headers, ...(hasBody ? { body: Readable.toWeb(incoming), duplex: 'half' } : {}) });
}

async function answer(incoming, outgoing) {
	const request = toRequest(incoming);
	const asset = ['GET', 'HEAD'].includes(request.method) && assetFor(new URL(request.url).pathname);
	const response = asset ? assetResponse(asset) : await app.fetch(request, env, { waitUntil: (work) => void Promise.resolve(work).catch(console.error), passThroughOnException() {} });
	const headers = Object.fromEntries(response.headers);
	const cookies = response.headers.getSetCookie();
	outgoing.writeHead(response.status, { ...headers, ...(cookies.length ? { 'set-cookie': cookies } : {}) });
	if (!response.body || request.method === 'HEAD') return outgoing.end();
	await pipeline(Readable.fromWeb(response.body), outgoing);
}

const server = createServer((incoming, outgoing) => {
	answer(incoming, outgoing).catch((error) => {
		// A visitor who closes the tab halfway through a recording is not a fault.
		if (!['ERR_STREAM_PREMATURE_CLOSE', 'ECONNRESET', 'ABORT_ERR'].includes(error.code)) console.error(error);
		if (!outgoing.headersSent) outgoing.writeHead(500, { 'Content-Type': 'text/plain' });
		outgoing.end();
	});
});
// A recording of several gigabytes may take a slow connection hours to send.
server.requestTimeout = 0;

/** Waits for the jobs to finish, so that two never run at once. */
let working = false;
async function jobs(cron) {
	const waiting = [];
	working = true;
	try {
		await app.scheduled({ cron, scheduledTime: Date.now() }, env, { waitUntil: (work) => waiting.push(work) });
		await Promise.all(waiting);
	} finally {
		working = false;
	}
}

/** Once a day: check files for damage, tidy up, and keep a copy of the catalog. */
async function nightly() {
	await jobs('daily');
	const folder = join(data, 'snapshots');
	mkdirSync(folder, { recursive: true });
	const today = join(folder, `archive-${new Date().toISOString().slice(0, 10)}.db`);
	if (!existsSync(today)) database.snapshot(today);
	for (const old of readdirSync(folder).filter((name) => /^archive-[\d-]+\.db$/.test(name)).sort().slice(0, -7)) rmSync(join(folder, old));
	writeFileSync(join(data, 'last-check.txt'), new Date().toISOString());
}
const dueSince = () => Date.now() - (statSync(join(data, 'last-check.txt'), { throwIfNoEntry: false })?.mtimeMs ?? 0);
// Asked every half hour, so a computer that was asleep at night catches up.
const checkDue = () => {
	if (working) return;
	(dueSince() > 23.5 * 3600000 ? nightly() : jobs('hourly')).catch(console.error);
};
// `kill -USR2` does the day's work now, for whoever would rather not wait.
if (process.platform !== 'win32') process.on('SIGUSR2', () => void nightly().catch(console.error));
setInterval(checkDue, 1800000).unref();
setTimeout(checkDue, 60000).unref();

server.listen(port, host, async () => {
	await fetch(`http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/robots.txt`).catch(() => {});
	const claimed = await database.prepare('SELECT 1 FROM member LIMIT 1').first().catch(() => null);
	console.log(`\nYour archive is running at ${address}\nEverything it keeps is in ${data}`);
	if (address.startsWith('https:') && !trustProxy) console.log('\nThe address starts with https, so a web server such as Caddy has to stand in front of this one. Set TRUST_PROXY=1 as well, or nobody can sign in or save anything.');
	if (!claimed) console.log(`\nNobody has claimed it yet. Open this link to set it up, and do not share it:\n\n  ${address}/setup?key=${env.SETUP_KEY}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => {
		server.close(() => {
			database.close();
			process.exit(0);
		});
		server.closeIdleConnections();
		setTimeout(() => process.exit(0), 5000).unref();
	});
}
