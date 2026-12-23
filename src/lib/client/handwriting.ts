/**
 * Reads handwriting inside the person's own browser. The model comes once from
 * this archive's own server, is checked against its fingerprints, and stays in
 * the browser. No picture and no word leaves the computer. It needs WebGPU, the
 * way a browser reaches the graphics chip.
 */
import { MODEL_FILES, RUNTIME_FILE } from '../shared/reading-model.ts';

const SHELF = 'storywell-reading-model-1';
const ROUTE = '/desk/api/helpers/model/';
const LIBRARY = `${ROUTE}library/`;
/** As accurate as larger pictures in our tests, in half the time. */
const PAGE_SIZE = 1120;
const MOST_TOKENS = 1500;
/** Memory the model needs while it reads, in gigabytes. */
export const MEMORY_GB = 4;

interface Graphics {
	requestAdapter(): Promise<{ limits: { maxBufferSize: number } } | null>;
}

/** Why this browser cannot do it, in words, or null when it can. */
export async function whyNotHere(): Promise<string | null> {
	const advice = 'Use Chrome or Edge on a recent computer, or choose another way in Settings, under Help from software.';
	const gpu = (navigator as unknown as { gpu?: Graphics }).gpu;
	if (!gpu || !('caches' in window)) return `This browser cannot read handwriting by itself. ${advice}`;
	const adapter = await gpu.requestAdapter().catch(() => null);
	if (!adapter) return `This computer’s graphics chip cannot be used by the browser, so it cannot read handwriting here. ${advice}`;
	const memory = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
	if ((memory && memory < 8) || adapter.limits.maxBufferSize < 256 * 1024 * 1024) return `This computer does not have enough memory to read handwriting. ${advice}`;
	return null;
}

/** Whether every file of the model is already in this browser. */
export async function isHere(): Promise<boolean> {
	if (!('caches' in window)) return false;
	const shelf = await caches.open(SHELF);
	const kept = new Set((await shelf.keys()).map((request) => new URL(request.url).pathname));
	return Object.keys(MODEL_FILES).every((path) => kept.has(ROUTE + path));
}

export const forgetModel = () => caches.delete(SHELF);

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** Fetches what is missing. A download that breaks off goes on from there. */
async function fetchModel(report: (bytes: number) => void, signal: AbortSignal) {
	const shelf = await caches.open(SHELF);
	await navigator.storage?.persist?.().catch(() => false);
	let before = 0;
	for (const [path, file] of Object.entries(MODEL_FILES)) {
		if (!(await shelf.match(ROUTE + path))) {
			const bytes = new Uint8Array(file.size);
			let got = 0;
			for (let attempt = 0; got < file.size; attempt++) {
				signal.throwIfAborted();
				try {
					const response = await fetch(ROUTE + path, { signal, headers: got ? { Range: `bytes=${got}-` } : {} });
					if (!response.ok || !response.body) throw new Error();
					const reader = response.body.getReader();
					for (let part = await reader.read(); !part.done; part = await reader.read()) {
						if (got + part.value.length > file.size) throw new Error();
						bytes.set(part.value, got);
						got += part.value.length;
						report(before + got);
					}
				} catch (problem) {
					if (signal.aborted) throw problem;
					if (attempt >= 5) throw new Error('The reading software could not be downloaded. Check your connection and try again. What has arrived is kept.');
					await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
				}
			}
			if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== file.sha256) throw new Error('A part of the reading software arrived damaged, so it was thrown away. Try again.');
			try {
				await shelf.put(ROUTE + path, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(file.size) } }));
			} catch {
				throw new Error('There is not enough free space on this computer to keep the reading software.');
			}
		}
		before += file.size;
		report(before);
	}
	return shelf;
}

/** A smaller copy on white, so that a see-through picture does not turn black. */
export function smaller(canvas: HTMLCanvasElement, longSide: number): HTMLCanvasElement {
	const scale = Math.min(1, longSide / Math.max(canvas.width, canvas.height));
	const copy = document.createElement('canvas');
	copy.width = Math.max(1, Math.round(canvas.width * scale));
	copy.height = Math.max(1, Math.round(canvas.height * scale));
	const context = copy.getContext('2d', { willReadFrequently: true })!;
	context.fillStyle = '#fff';
	context.fillRect(0, 0, copy.width, copy.height);
	context.imageSmoothingQuality = 'high';
	context.drawImage(canvas, 0, 0, copy.width, copy.height);
	return copy;
}

export interface HandwritingReader {
	read(canvas: HTMLCanvasElement): Promise<string>;
	close(): Promise<void>;
}

/** Downloads the model if it is not here yet, and gets it ready. */
export async function openHandwriting(report: (step: 'fetching' | 'starting', bytes: number) => void, signal: AbortSignal): Promise<HandwritingReader> {
	const shelf = await fetchModel((bytes) => report('fetching', bytes), signal);
	report('starting', 0);
	// Handed on by this archive's own server, which checks it first. Vite has no part in it.
	const library = new URL(`${LIBRARY}transformers.min.js`, location.href).href;
	const { AutoProcessor, AutoModelForImageTextToText, RawImage, env } = await import(/* @vite-ignore */ library).catch((problem) => {
		throw new Error('The reading software could not be downloaded. Check your connection and try again.', { cause: problem });
	});
	env.allowRemoteModels = false;
	env.allowLocalModels = true;
	env.localModelPath = ROUTE;
	env.useBrowserCache = false;
	env.useCustomCache = true;
	env.customCache = { match: async (key: string) => shelf.match(new URL(key, location.href).pathname), put: async () => {} };
	// Its own way of keeping the runtime makes a blob: script, which the security policy refuses.
	env.useWasmCache = false;
	const runtime = await shelf.match(ROUTE + RUNTIME_FILE);
	env.backends.onnx.wasm.wasmBinary = await runtime!.arrayBuffer();
	env.backends.onnx.wasm.wasmPaths = { mjs: new URL(`${LIBRARY}ort-wasm-simd-threaded.asyncify.mjs`, location.href).href };
	env.backends.onnx.wasm.numThreads = 1;
	let processor: any;
	let model: any;
	try {
		processor = await AutoProcessor.from_pretrained('model');
		model = await AutoModelForImageTextToText.from_pretrained('model', { device: 'webgpu', dtype: 'q4', use_external_data_format: true });
	} catch (problem) {
		throw new Error('The reading software did not start. This computer may be short of memory. Close other programs and try again.', { cause: problem });
	}
	const text = processor.apply_chat_template([{ role: 'user', content: [{ type: 'image' }] }], { add_generation_prompt: true });
	return {
		async read(canvas) {
			const page = smaller(canvas, PAGE_SIZE);
			const { data } = page.getContext('2d')!.getImageData(0, 0, page.width, page.height);
			const inputs = await processor(new RawImage(data, page.width, page.height, 4).rgb(), text);
			page.width = 0;
			const out = await model.generate({ ...inputs, max_new_tokens: MOST_TOKENS, do_sample: false });
			return processor.batch_decode(out.slice(null, [inputs.input_ids.dims.at(-1), null]), { skip_special_tokens: true })[0] ?? '';
		},
		close: async () => void (await model.dispose())
	};
}
