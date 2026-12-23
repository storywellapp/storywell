// Search by meaning on this computer. The model is fetched once, when an owner
// turns the feature on, and kept in the archive's own folder. It runs in a thread
// of its own (meaning-worker.mjs), which stops after ten quiet minutes and gives
// its memory back.

import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { MEANING_BYTES, MEANING_FILES } from '../src/lib/shared/meaning-model.ts';

const QUIET = 10 * 60 * 1000;
const PROGRAM = fileURLToPath(new URL('./storywell-meaning.mjs', import.meta.url));

export function openMeaning(folder) {
	const files = Object.entries(MEANING_FILES);
	const here = ([name, file]) => statSync(join(folder, name), { throwIfNoEntry: false })?.size === file.size;
	let ready = existsSync(folder) && files.every(here);
	let coming = null;
	let arrived = 0;
	let problem = '';
	let wanted = true;

	async function bring([name, file]) {
		const to = join(folder, name);
		mkdirSync(dirname(to), { recursive: true });
		const answer = await fetch(file.from);
		if (!answer.ok || !answer.body) throw new Error(`${file.from} answered ${answer.status}`);
		const hash = createHash('sha256');
		const count = new Transform({
			transform(part, _, next) {
				hash.update(part);
				arrived += part.length;
				next(wanted ? null : new Error('Turned off.'), part);
			}
		});
		await pipeline(Readable.fromWeb(answer.body), count, createWriteStream(`${to}.part`));
		if (hash.digest('hex') !== file.sha256) {
			rmSync(`${to}.part`, { force: true });
			throw new Error(`${name} is not the file we chose.`);
		}
		renameSync(`${to}.part`, to);
	}

	async function bringAll() {
		problem = '';
		arrived = files.filter(here).reduce((sum, [, file]) => sum + file.size, 0);
		for (const one of files) if (!here(one)) await bring(one);
		ready = true;
	}

	let thread = null;
	let quiet;
	let turn = 0;
	const asked = new Map();

	function start() {
		const worker = new Worker(PROGRAM, { workerData: { folder, threads: Math.max(1, Math.min(4, availableParallelism() - 1)) } });
		const end = (reason) => {
			if (thread === worker) thread = null;
			for (const [id, one] of asked) if (one.worker === worker) (asked.delete(id), one.fail(reason));
		};
		worker.on('message', ({ id, out, problem: said }) => {
			const one = asked.get(id);
			if (!one) return;
			asked.delete(id);
			if (said) one.fail(new Error(said));
			else one.give(out);
		});
		worker.on('error', end);
		worker.on('exit', () => end(new Error('The reader stopped.')));
		worker.unref();
		return worker;
	}

	return {
		state: () => ({ ready, got: ready ? MEANING_BYTES : arrived, of: MEANING_BYTES, problem }),
		fetch() {
			if (ready || coming) return;
			wanted = true;
			coming = bringAll()
				.catch((error) => {
					console.error(error);
					problem = String(error.message);
				})
				.finally(() => (coming = null));
		},
		read(words) {
			thread ??= start();
			const worker = thread;
			clearTimeout(quiet);
			quiet = setTimeout(() => worker.terminate(), QUIET);
			quiet.unref();
			return new Promise((give, fail) => {
				const id = ++turn;
				asked.set(id, { worker, give, fail });
				worker.postMessage({ id, words });
			});
		},
		async forget() {
			wanted = false;
			await coming;
			await thread?.terminate();
			ready = false;
			arrived = 0;
			problem = '';
			rmSync(folder, { recursive: true, force: true });
		}
	};
}
