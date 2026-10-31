import { createSHA256 } from 'hash-wasm';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

const CHUNK = 4 * 1024 * 1024;
const SINGLE_LIMIT = 90 * 1024 * 1024;
const PART_SIZE = 50 * 1024 * 1024;

export interface Prepared {
	sha256: string;
	name: string;
	mime: string;
	size: number;
	pages: number | null;
	textState: 'none' | 'extracted' | 'needs_ocr';
	passages: { page: number; body: string }[];
	thumb: Blob | null;
	thumbSha256: string | null;
}

export type Report = (stage: string, fraction?: number) => void;

export async function hashBlob(blob: Blob, report?: Report): Promise<string> {
	const hasher = await createSHA256();
	hasher.init();
	for (let offset = 0; offset < blob.size; offset += CHUNK) {
		const chunk = await blob.slice(offset, offset + CHUNK).arrayBuffer();
		hasher.update(new Uint8Array(chunk));
		report?.('Fingerprinting', Math.min(1, (offset + CHUNK) / blob.size));
	}
	return hasher.digest('hex');
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
	return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
}

async function imageThumb(file: File): Promise<Blob | null> {
	try {
		const bitmap = await createImageBitmap(file);
		const scale = Math.min(1, 640 / bitmap.width);
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(bitmap.width * scale);
		canvas.height = Math.round(bitmap.height * scale);
		canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		bitmap.close();
		return canvasBlob(canvas);
	} catch {
		return null;
	}
}

/** Reads a PDF in the browser, so its text never needs a third-party service. */
async function readPdf(file: File, report: Report) {
	const pdfjs = await import('pdfjs-dist');
	pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
	const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
	const document = await task.promise;
	const passages: { page: number; body: string }[] = [];
	let characters = 0;
	for (let number = 1; number <= document.numPages; number++) {
		report('Reading pages', number / document.numPages);
		const page = await document.getPage(number);
		const content = await page.getTextContent();
		const body = content.items
			.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
			.join('')
			.replace(/[ \t]+/g, ' ')
			.trim();
		characters += body.length;
		if (body) passages.push({ page: number, body });
	}

	const first = await document.getPage(1);
	const base = first.getViewport({ scale: 1 });
	const viewport = first.getViewport({ scale: 640 / base.width });
	const canvas = globalThis.document.createElement('canvas');
	canvas.width = viewport.width;
	canvas.height = viewport.height;
	await first.render({ canvas, viewport }).promise;
	const thumb = await canvasBlob(canvas);
	const pages = document.numPages;
	await task.destroy();
	const textState: Prepared['textState'] = characters / pages >= 20 ? 'extracted' : 'needs_ocr';
	return { pages, passages: textState === 'extracted' ? passages : [], textState, thumb };
}

export async function prepareFile(file: File, report: Report): Promise<Prepared> {
	const sha256 = await hashBlob(file, report);
	const mime = file.type || 'application/octet-stream';
	let pages: number | null = null;
	let textState: Prepared['textState'] = 'none';
	let passages: Prepared['passages'] = [];
	let thumb: Blob | null = null;

	if (mime === 'application/pdf') {
		try {
			({ pages, passages, textState, thumb } = await readPdf(file, report));
		} catch {
			textState = 'needs_ocr';
		}
	} else if (mime.startsWith('image/') && mime !== 'image/svg+xml') {
		report('Making a preview');
		thumb = await imageThumb(file);
	}

	const thumbSha256 = thumb ? await hashBlob(thumb) : null;
	return { sha256, name: file.name, mime, size: file.size, pages, textState, passages, thumb, thumbSha256 };
}

function put(url: string, body: Blob, report?: (fraction: number) => void): Promise<string> {
	return new Promise((resolve, reject) => {
		const request = new XMLHttpRequest();
		request.open('PUT', url);
		request.upload.onprogress = (event) => report?.(event.loaded / event.total);
		request.onload = () =>
			request.status < 300 ? resolve(request.responseText) : reject(new Error(`Upload failed (${request.status}).`));
		request.onerror = () => reject(new Error('The connection dropped. Please try again.'));
		request.send(body);
	});
}

async function post(url: string, body?: unknown) {
	const response = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body ?? {})
	});
	const data = (await response.json().catch(() => ({}))) as { message?: string; uploadId?: string };
	if (!response.ok) throw new Error(data.message ?? 'Upload failed. Please try again.');
	return data;
}

/** Sends one blob to `endpoint`, in parts if it is large. */
export async function uploadBlob(endpoint: string, blob: Blob, sha256: string, mime: string, report?: Report) {
	const query = (step: string) => {
		const url = new URL(endpoint, location.href);
		url.searchParams.set('sha256', sha256);
		url.searchParams.set('mime', mime);
		url.searchParams.set('step', step);
		return url;
	};
	if (blob.size <= SINGLE_LIMIT) {
		await put(query('single').href, blob, (fraction) => report?.('Sending', fraction));
		return;
	}
	const create = query('create');
	create.searchParams.set('size', String(blob.size));
	const uploadId = (await post(create.href)).uploadId!;
	const parts: unknown[] = [];
	const total = Math.ceil(blob.size / PART_SIZE);
	for (let index = 0; index < total; index++) {
		const url = query('part');
		url.searchParams.set('uploadId', uploadId);
		url.searchParams.set('part', String(index + 1));
		const slice = blob.slice(index * PART_SIZE, (index + 1) * PART_SIZE);
		const text = await put(url.href, slice, (fraction) => report?.('Sending', (index + fraction) / total));
		parts.push(JSON.parse(text));
	}
	const url = query('complete');
	url.searchParams.set('uploadId', uploadId);
	await post(url.href, { parts, size: blob.size });
}

export function titleFromFileName(name: string): string {
	const base = name.replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
	return base ? base[0].toUpperCase() + base.slice(1) : 'Untitled';
}

export function guessKind(mime: string): string {
	if (mime.startsWith('image/')) return 'photograph';
	if (mime.startsWith('audio/')) return 'audio';
	if (mime.startsWith('video/')) return 'video';
	return 'document';
}
