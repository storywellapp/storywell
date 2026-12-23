import type { ModelFile } from './reading-model.ts';

/**
 * The files that search by meaning needs on a computer of one's own, each with
 * its size and SHA-256 fingerprint. server/meaning.mjs fetches them when an owner
 * turns it on, from these addresses and no others, and keeps none whose
 * fingerprint is different.
 *
 * The model is EmbeddingGemma 2 by Google (Apache 2.0), in the form
 * onnx-community/embeddinggemma-2-ONNX, and only the part that reads words. The
 * programs that run it are transformers.js 4.3.2 by Hugging Face (Apache 2.0) and
 * ONNX Runtime Web by Microsoft (MIT), as published.
 */
const MODEL = 'https://huggingface.co/onnx-community/embeddinggemma-2-ONNX/resolve/daa72c51243991dfcaf9f9137d2c573d8f7790c0/';
const RUNTIME = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/';

export const MEANING_FILES: Record<string, ModelFile> = {
	'model/config.json': { from: `${MODEL}config.json`, size: 5031, sha256: '8d011bfe08b5e345bbe0b81e5c6fd02c381920b345b986047bc2a33ce7b90d1d' },
	'model/tokenizer.json': { from: `${MODEL}tokenizer.json`, size: 32170510, sha256: '4d777ef5bdc1aa36227abdfb77c3e49e7b9c892d16e1b6bda41c393504828be4' },
	'model/tokenizer_config.json': { from: `${MODEL}tokenizer_config.json`, size: 1599, sha256: '17bd5d6e9364ca49a534e1502076593317c298d4a663623091ed45388f004874' },
	'model/onnx/model_q4.onnx': { from: `${MODEL}onnx/model_q4.onnx`, size: 490742, sha256: 'f9eeba97acddf139b8ee2ddf04bc30dceafa88de93fadf74d7644e0d61a477a9' },
	'model/onnx/model_q4.onnx_data': { from: `${MODEL}onnx/model_q4.onnx_data`, size: 174028800, sha256: 'c3975f2d1ab7a1878ae31a7d7a9b7804a827aff3800b60dfceafce21cac3df49' },
	'runtime/ort.wasm.min.mjs': { from: `${RUNTIME}ort.wasm.min.mjs`, size: 50195, sha256: '1617c813ada08592706d29a9963ab6258864dce4299bd402d2196bd648b63bfe' },
	'runtime/ort-wasm-simd-threaded.mjs': { from: `${RUNTIME}ort-wasm-simd-threaded.mjs`, size: 24381, sha256: 'c57ca56328877353a575e51bbca6f18450027d6c9bf2307a2cb2c41363b4de9f' },
	'runtime/ort-wasm-simd-threaded.wasm': { from: `${RUNTIME}ort-wasm-simd-threaded.wasm`, size: 14264838, sha256: '06ba057753da3847e4c24f02d91ab133455b0817c69a44993a9a53a2146df9e3' },
	'runtime/transformers.min.js': { from: 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js', size: 587917, sha256: '8b5a3171f8876bab2b1820a7d65eb87628e3d30bb5ea85b9dd398e76eb34decb' }
};

export const MEANING_BYTES = Object.values(MEANING_FILES).reduce((sum, one) => sum + one.size, 0);
