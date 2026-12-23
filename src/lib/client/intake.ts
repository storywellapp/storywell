import { phrase } from '#lib/i18n/say.ts';
import { forScans } from '../room/scenery.ts';
import { createSHA256 } from 'hash-wasm';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { tiffPages } from '../shared/pages.ts';
import { browsersShow, findLocation, readerFor, type Location } from '../shared/photo.ts';
import { soundTitle } from '../shared/sound-title.ts';
import { GLB_MIME, isGlb, isGlbName, readGlb } from '../room/glb.ts';
import { canvasBlob, openPicture, WEB_SIZE } from './pictures.ts';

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
	/** Size of a picture as it is seen, or null for anything else. */
	width: number | null;
	height: number | null;
	/** A web-size copy, when the original is large, cannot be shown, or carries a location. */
	web: WebCopy | null;
	/** Whether the file says where it was made. */
	location: Location;
	/** True when a picture or a PDF did not open, though browsers can open its kind. */
	unopened: boolean;
	/** False for a picture that visitors will not be able to see without a JPEG copy. */
	showable: boolean;
	/** How many pages a picture file holds. Only a TIFF holds more than one, and the copies show the first. */
	inside: number;
	/** The title typed into a recording, or nothing. */
	title: string;
	/** For a scanned object: why it cannot be shown, or nothing when it can. Null for any other file. */
	scan: { problem: string } | null;
}

export interface WebCopy {
	blob: Blob;
	sha256: string;
	width: number;
	height: number;
}

export type Report = (stage: string, fraction?: number) => void;

export async function hashBlob(blob: Blob, report?: Report): Promise<string> {
	const hasher = await createSHA256();
	hasher.init();
	for (let offset = 0; offset < blob.size; offset += CHUNK) {
		const chunk = await blob.slice(offset, offset + CHUNK).arrayBuffer();
		hasher.update(new Uint8Array(chunk));
		report?.(phrase('Fingerprinting'), Math.min(1, (offset + CHUNK) / blob.size));
	}
	return hasher.digest('hex');
}

/** Large enough that a phone should not have to fetch the original to show it. */
const HEAVY = 2 * 1024 * 1024;

export interface PreparedPicture extends Pick<Prepared, 'width' | 'height' | 'web' | 'thumb' | 'location' | 'showable' | 'inside'> {}

/**
 * Draws the small copies of a picture. `always` makes the web copy even when the
 * original would do, for a copy that stands in for something else. `longSide` is
 * for a picture to look around in, where only part of it is on screen at once.
 */
export async function preparePicture(file: Blob, mime = file.type, always = false, longSide = WEB_SIZE): Promise<PreparedPicture> {
	const location = await findLocation(readerFor(file), file.size);
	// A camera's raw file holds several sizes of one photograph, and those are not pages.
	const inside = mime === 'image/tiff' ? await tiffPages(readerFor(file)) : 1;
	const picture = await openPicture(file);
	if (!picture) return { width: null, height: null, web: null, thumb: null, location, showable: browsersShow(mime) && !location, inside };
	const { width, height } = picture;
	let web: WebCopy | null = null;
	const moving = mime === 'image/gif' && !location;
	if (always || !browsersShow(mime) || location || (!moving && (Math.max(width, height) > longSide || file.size > HEAVY))) {
		const canvas = picture.draw(longSide);
		const blob = await canvasBlob(canvas);
		if (blob) web = { blob, sha256: await hashBlob(blob), width: canvas.width, height: canvas.height };
	}
	const small = picture.draw(Math.max(640, Math.round((640 * height) / width)));
	const thumb = await canvasBlob(small);
	picture.close();
	return { width, height, web, thumb, location, showable: web !== null || (browsersShow(mime) && !location), inside };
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
		report(phrase('Reading pages'), number / document.numPages);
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
	if (file.size === 0) throw new Error(EMPTY);
	const sha256 = await hashBlob(file, report);
	// Some systems do not know what a TIFF or an iPhone picture is.
	const model = isGlbName(file.name) && isGlb(new Uint8Array(await file.slice(0, 4).arrayBuffer()));
	const mime = model ? GLB_MIME : mimeOf(file);
	let pages: number | null = null;
	let textState: Prepared['textState'] = 'none';
	let passages: Prepared['passages'] = [];
	let thumb: Blob | null = null;
	let picture: PreparedPicture | null = null;
	let scan: Prepared['scan'] = null;
	let unopened = false;

	if (mime === 'application/pdf') {
		try {
			({ pages, passages, textState, thumb } = await readPdf(file, report));
		} catch {
			textState = 'needs_ocr';
			unopened = true;
		}
	} else if (model) {
		report(phrase('Making a preview'));
		const bytes = await file.arrayBuffer();
		const read = readGlb(bytes);
		scan = { problem: read.ok ? '' : read.problem };
		// Without its still picture it is still kept, and one can be made later on its page.
		if (read.ok) thumb = await forScans().then(({ stillOf }) => stillOf(bytes)).catch(() => null);
	} else if (mime.startsWith('image/') && mime !== 'image/svg+xml') {
		report(phrase('Making a preview'));
		picture = await preparePicture(file, mime);
		thumb = picture.thumb;
		unopened = browsersShow(mime) && picture.width === null;
	}

	const thumbSha256 = thumb ? await hashBlob(thumb) : null;
	return {
		sha256,
		name: file.name,
		mime,
		size: file.size,
		pages,
		textState,
		passages,
		thumb,
		thumbSha256,
		width: picture?.width ?? null,
		height: picture?.height ?? null,
		web: picture?.web ?? null,
		location: picture?.location ?? (await findLocation(readerFor(file), file.size)),
		showable: picture?.showable ?? true,
		inside: picture?.inside ?? 1,
		unopened,
		title: mime.startsWith('audio/') ? await soundTitle(readerFor(file), file.size) : '',
		scan
	};
}

/** Files out of a ZIP come without their kind, and some systems do not know all of these. */
const UNNAMED: Record<string, string> = {
	tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
	pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
	wma: 'audio/x-ms-wma', amr: 'audio/amr', aif: 'audio/aiff', aiff: 'audio/aiff', opus: 'audio/ogg', avi: 'video/x-msvideo', mkv: 'video/x-matroska', wmv: 'video/x-ms-wmv', mpg: 'video/mpeg', mpeg: 'video/mpeg', '3gp': 'video/3gpp',
	psd: 'image/vnd.adobe.photoshop', dng: 'image/x-adobe-dng', cr2: 'image/x-canon-cr2', cr3: 'image/x-canon-cr3', nef: 'image/x-nikon-nef', arw: 'image/x-sony-arw', orf: 'image/x-olympus-orf', rw2: 'image/x-panasonic-rw2', raf: 'image/x-fuji-raf', bmp: 'image/bmp', jp2: 'image/jp2', jxl: 'image/jxl', svg: 'image/svg+xml',
	txt: 'text/plain', csv: 'text/csv', eml: 'message/rfc822', zip: 'application/zip', rtf: 'application/rtf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

/** Browsers do not agree about these, and one calls a WMA recording a film. */
const MISNAMED = new Set(['wma', 'wmv', 'amr', 'avi', 'mkv']);

export const mimeOf = (file: { name: string; type: string }) => {
	const ending = file.name.split('.').pop()?.toLowerCase() ?? '';
	return (MISNAMED.has(ending) && UNNAMED[ending]) || file.type || UNNAMED[ending] || 'application/octet-stream';
};

export const EMPTY = 'This file is empty, so there is nothing in it to keep. Look for another copy of it.';
export const UNOPENED = 'It did not open here. It may be damaged or cut short, or have a password. It is kept exactly as it is, but look for a better copy.';

/** What the server needs to know about a file that has been sent. */
export function describePrepared(prepared: Prepared) {
	const { sha256, name, pages, textState, passages, thumbSha256, width, height, web } = prepared;
	return { sha256, name, pages, textState, passages, thumbSha256, width, height, web: web && { sha256: web.sha256, width: web.width, height: web.height } };
}

/** Sends the original and its small copies, then describes them for the server. */
export async function sendPrepared(endpoint: string, file: Blob, prepared: Prepared, report?: Report) {
	await uploadBlob(endpoint, file, prepared.sha256, prepared.mime, report);
	if (prepared.web) await uploadBlob(endpoint, prepared.web.blob, prepared.web.sha256, prepared.web.blob.type);
	if (prepared.thumb && prepared.thumbSha256) await uploadBlob(endpoint, prepared.thumb, prepared.thumbSha256, prepared.thumb.type);
	return describePrepared(prepared);
}

export interface StoredPicture {
	id: string;
	name: string;
	mime: string;
}

/**
 * Makes the web copy of a picture that is already in the archive. With `chosen`,
 * the steward's own JPEG stands in for an original that browsers cannot show.
 */
export async function makeWebCopy(file: StoredPicture, chosen?: File, longSide?: number): Promise<{ made: boolean; movedToReview: boolean }> {
	let source: Blob;
	if (chosen) source = chosen;
	else {
		const response = await fetch(`/file/${file.id}/${encodeURIComponent(file.name)}`);
		if (!response.ok) throw new Error(phrase('The original could not be opened. Please try again.'));
		source = await response.blob();
	}
	const picture = await preparePicture(source, chosen ? chosen.type : file.mime, Boolean(chosen || longSide), longSide);
	if (!picture.width) return { made: false, movedToReview: false };
	const thumbSha256 = picture.thumb ? await hashBlob(picture.thumb) : null;
	if (picture.web) await uploadBlob('/desk/api/blob', picture.web.blob, picture.web.sha256, picture.web.blob.type);
	if (picture.thumb && thumbSha256) await uploadBlob('/desk/api/blob', picture.thumb, thumbSha256, picture.thumb.type);
	const { movedToReview } = (await post(`/desk/api/files/${file.id}/web`, {
		width: picture.width,
		height: picture.height,
		web: picture.web && { sha256: picture.web.sha256, width: picture.web.width, height: picture.web.height },
		thumbSha256,
		chosen: Boolean(chosen)
	})) as { movedToReview?: boolean };
	return { made: true, movedToReview: movedToReview === true };
}

function put(url: string, body: Blob, report?: (fraction: number) => void): Promise<string> {
	return new Promise((resolve, reject) => {
		const request = new XMLHttpRequest();
		request.open('PUT', url);
		request.upload.onprogress = (event) => report?.(event.loaded / event.total);
		request.onload = () =>
			request.status < 300 ? resolve(request.responseText) : reject(new Error(phrase('This file could not be sent. Please try again.')));
		request.onerror = () => reject(new Error(phrase('The connection dropped. Please try again.')));
		request.send(body);
	});
}

export async function post(url: string, body?: unknown) {
	const response = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body ?? {})
	});
	const data = (await response.json().catch(() => ({}))) as { message?: string; uploadId?: string };
	if (!response.ok) throw new Error(data.message ?? phrase('This could not be sent. Please try again.'));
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
		await put(query('single').href, blob, (fraction) => report?.(phrase('Sending'), fraction));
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
		const text = await put(url.href, slice, (fraction) => report?.(phrase('Sending'), (index + fraction) / total));
		parts.push(JSON.parse(text));
	}
	const url = query('complete');
	url.searchParams.set('uploadId', uploadId);
	await post(url.href, { parts });
}

export function titleFromFileName(name: string): string {
	const base = name.replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
	return base ? base[0].toUpperCase() + base.slice(1) : 'Untitled';
}

export function guessKind(mime: string, name = ''): string {
	if (isGlbName(name)) return 'object';
	if (mime.startsWith('image/')) return 'photograph';
	if (mime.startsWith('audio/')) return 'audio';
	if (mime.startsWith('video/')) return 'video';
	return 'document';
}
