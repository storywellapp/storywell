/**
 * Reads printed words from a scan, inside the person's own browser. The software
 * is Tesseract. Its program and its English data are served by this archive as
 * ordinary files, and they load only when someone asks for a page to be read, so
 * no picture and no word is sent to anyone.
 *
 * It reads print and typewriting. Handwriting is read by handwriting.ts.
 */

import englishUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import coreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import coreFastUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import type { PDFDocumentLoadingTask } from 'pdfjs-dist';
import { openPicture } from './pictures.ts';

/** About 300 dots to the inch on a letter-size page, which is what Tesseract expects. */
const READING_SIZE = 3300;

export interface Scan {
	id: string;
	name: string;
	mime: string;
	pages: number | null;
}

export interface PageWords {
	page: number;
	body: string;
	/** False when the software found marks but could not make words of them. */
	readable: boolean;
}

/** Whether the browser has the faster kind of WebAssembly. Safari has since 2023. */
const fast = () =>
	WebAssembly.validate(
		new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])
	);

export interface WordReader {
	read(canvas: HTMLCanvasElement): Promise<{ body: string; readable: boolean }>;
	close(): Promise<void>;
}

interface Line {
	text: string;
	confidence: number;
}

/**
 * Keeps the lines the software was fairly sure of. On handwriting, stains and
 * ruled edges it still offers letters, with little confidence, and those would
 * only fill the search with noise.
 */
export function keepReadable(paragraphs: Line[][], sureness = 60): { body: string; readable: boolean } {
	const lines = paragraphs.flat().filter((line) => line.text.trim());
	const kept = paragraphs
		.map((lines) =>
			lines
				.filter((line) => line.confidence >= sureness && /[\p{L}\p{N}]{2}/u.test(line.text))
				.map((line) => line.text.trim())
				.join('\n')
		)
		.filter(Boolean);
	const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '').length;
	const body = kept.join('\n\n');
	const all = letters(lines.map((line) => line.text).join(''));
	// If most of the page was guesswork, the few sure lines are probably luck.
	const readable = letters(body) >= 8 && letters(body) / all >= 0.4;
	return { body: readable ? body : '', readable: readable || all < 8 };
}

export async function openReader(report?: (fraction: number) => void): Promise<WordReader> {
	const { default: tesseract } = await import('tesseract.js/dist/tesseract.esm.min.js');
	report?.(0.5);
	const worker = await tesseract.createWorker('eng', 1, {
		workerPath: workerUrl,
		corePath: fast() ? coreFastUrl : coreUrl,
		// Tesseract adds "/eng.traineddata.gz" to this address. The # makes that a
		// fragment, so it fetches exactly this file from this archive. (Handing it the
		// data itself does not work in version 7: it takes the data for the name.)
		langPath: `${new URL(englishUrl, location.href)}#`,
		workerBlobURL: false,
		cacheMethod: 'none'
	});
	// 3 lets Tesseract find the columns. Left alone, it reads straight across them.
	await worker.setParameters({ tessedit_pageseg_mode: '3' as never });
	report?.(1);
	return {
		async read(canvas) {
			const { data } = await worker.recognize(canvas, { rotateAuto: true }, { text: false, blocks: true });
			return keepReadable((data.blocks ?? []).flatMap((block) => block.paragraphs.map((paragraph) => paragraph.lines)));
		},
		close: async () => void (await worker.terminate())
	};
}

/** Opens a stored scan so that its pages can be drawn one after another. */
export async function openScan(scan: Scan): Promise<{ pages: number; draw(page: number): Promise<HTMLCanvasElement | null>; close(): void }> {
	const address = `/file/${scan.id}/${encodeURIComponent(scan.name)}`;
	if (scan.mime === 'application/pdf') {
		const pdfjs = await import('pdfjs-dist');
		pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
		const task: PDFDocumentLoadingTask = pdfjs.getDocument({ url: address });
		const pdf = await task.promise;
		return {
			pages: pdf.numPages,
			async draw(number) {
				const page = await pdf.getPage(number);
				const base = page.getViewport({ scale: 1 });
				const viewport = page.getViewport({ scale: READING_SIZE / Math.max(base.width, base.height) });
				const canvas = document.createElement('canvas');
				canvas.width = viewport.width;
				canvas.height = viewport.height;
				await page.render({ canvas, viewport }).promise;
				page.cleanup();
				return canvas;
			},
			close: () => void task.destroy()
		};
	}
	const get = async (query: string) => {
		const response = await fetch(address + query);
		return response.ok ? openPicture(await response.blob()) : null;
	};
	// A web copy is better than nothing when the original cannot be read here.
	const picture = (await get('')) ?? (await get('?size=web'));
	return { pages: 1, draw: async () => picture?.draw(READING_SIZE) ?? null, close: () => picture?.close() };
}

export interface ReadingStep {
	scan: Scan;
	page: number;
	pages: number;
	result?: PageWords;
}

/**
 * Reads the given scans page by page and saves as it goes, so stopping, or
 * closing the tab, loses at most a few pages.
 */
export async function readScans<T extends Scan>(
	scans: T[],
	options: {
		signal: AbortSignal;
		report: (step: ReadingStep & { scan: T }) => void;
		save: (scan: T, pages: PageWords[], finished: boolean) => Promise<void>;
		/** Pages that already have words are left alone. */
		skip?: (scan: T) => Promise<Set<number>> | Set<number>;
		/** Reads this one page and no other. */
		only?: number;
		failed: (scan: T, message: string) => void;
	}
) {
	const reader = await openReader();
	try {
		for (const scan of scans) {
			if (options.signal.aborted) break;
			let open: Awaited<ReturnType<typeof openScan>> | null = null;
			let waiting: PageWords[] = [];
			try {
				open = await openScan(scan);
				const skip = (await options.skip?.(scan)) ?? new Set<number>();
				for (let page = 1; page <= open.pages && !options.signal.aborted; page++) {
					if (skip.has(page) || (options.only && options.only !== page)) continue;
					options.report({ scan, page, pages: open.pages });
					const canvas = await open.draw(page);
					if (!canvas) throw new Error('This browser cannot open this picture.');
					const words = { page, ...(await reader.read(canvas)) };
					canvas.width = 0;
					waiting.push(words);
					options.report({ scan, page, pages: open.pages, result: words });
					if (waiting.length >= 8) {
						await options.save(scan, waiting, false);
						waiting = [];
					}
				}
				await options.save(scan, waiting, !options.signal.aborted && (!options.only || open.pages === 1));
			} catch (error) {
				options.failed(scan, (error as Error).message || 'This scan could not be read.');
			} finally {
				open?.close();
			}
		}
	} finally {
		await reader.close();
	}
}
