// Turns words into numbers on this computer, in a thread of its own so that the
// pages stay quick meanwhile. server/meaning.mjs starts it, sends it texts and
// stops it when nobody has searched for a while. It opens no connection: every
// file it reads is in the folder it was given.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parentPort, workerData } from 'node:worker_threads';

const { folder, threads } = workerData;
const at = (name) => join(folder, name);

// The library was built for browsers. Here it is handed the part that computes,
// and reads the model from the folder where a browser would fetch it.
// Before it starts more threads, it fetches its own program and imports it from a
// blob. Node.js cannot import a blob, so it is handed the file's own address.
const program = pathToFileURL(at('runtime/ort-wasm-simd-threaded.mjs')).href;
globalThis.fetch = async () => new Response('');
URL.createObjectURL = () => program;
const runtime = await import(pathToFileURL(at('runtime/ort.wasm.min.mjs')).href);
runtime.env.wasm.wasmBinary = readFileSync(at('runtime/ort-wasm-simd-threaded.wasm'));
runtime.env.wasm.wasmPaths = { mjs: program };
runtime.env.wasm.numThreads = threads;
globalThis[Symbol.for('onnxruntime')] = runtime;

const { AutoConfig, AutoModel, AutoTokenizer, env } = await import(pathToFileURL(at('runtime/transformers.min.js')).href);
env.allowLocalModels = false;
env.useBrowserCache = false;
env.useWasmCache = false;
env.useCustomCache = true;
env.remoteHost = 'http://files.invalid/';
env.remotePathTemplate = '';
env.customCache = {
	async match(key) {
		const name = String(key).replace(/^http:\/\/files\.invalid\/+/, '');
		try {
			return new Response(readFileSync(at(`model/${name}`)));
		} catch {
			return undefined;
		}
	},
	async put() {}
};
env.fetch = async () => new Response(null, { status: 404 });

// Words only. The parts of the model for pictures and sound are not fetched.
const config = await AutoConfig.from_pretrained('model');
config.vision_config = null;
config.audio_config = null;
const [tokenizer, model] = await Promise.all([AutoTokenizer.from_pretrained('model'), AutoModel.from_pretrained('model', { config, dtype: 'q4', device: 'auto' })]);
parentPort.postMessage({ ready: true });

parentPort.on('message', async ({ id, words }) => {
	try {
		const out = [];
		// One at a time: texts of very different lengths would otherwise be filled up to the longest.
		for (const text of words) {
			const { sentence_embedding } = await model(await tokenizer([text], { truncation: true, max_length: 2048 }));
			out.push(Float32Array.from(sentence_embedding.data));
		}
		parentPort.postMessage({ id, out });
	} catch (problem) {
		parentPort.postMessage({ id, problem: String(problem?.message ?? problem) });
	}
});
