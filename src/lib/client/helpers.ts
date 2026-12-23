import { SENT_SIZE } from '../shared/helpers.ts';
import { smaller } from './handwriting.ts';
import { openScan, type Scan } from './ocr.ts';

/** Asking software for help from the Desk. Each request may cost money, so none is sent again by itself. */

export class NoHelp extends Error {
	status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
	/** Nothing further will work until a person has done something. */
	get final() {
		return [409, 429, 502, 503].includes(this.status);
	}
}

export async function ask<T>(url: string, method: string, body?: Blob | object): Promise<T> {
	let response: Response;
	try {
		response = await fetch(url, {
			method,
			headers: { 'Content-Type': body instanceof Blob ? body.type : 'application/json' },
			body: body instanceof Blob ? body : JSON.stringify(body ?? {})
		});
	} catch {
		throw new NoHelp('The archive could not be reached. Check your connection and try again.', 503);
	}
	const answer = (await response.json().catch(() => ({}))) as T & { message?: string };
	if (!response.ok) throw new NoHelp(answer.message || 'That did not work. Try again in a minute.', response.status);
	return answer;
}

/** A page as it is sent out: drawn afresh, so the picture and nothing else. */
export async function asJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
	const copy = smaller(canvas, SENT_SIZE);
	const blob = await new Promise<Blob | null>((resolve) => copy.toBlob(resolve, 'image/jpeg', 0.85));
	copy.width = 0;
	if (!blob) throw new Error('This browser cannot make a copy of this picture.');
	return blob;
}

export async function drawPage(scan: Scan, page: number): Promise<Blob> {
	const open = await openScan(scan);
	try {
		const canvas = await open.draw(page);
		if (!canvas) throw new Error('This browser cannot open this picture.');
		return await asJpeg(canvas);
	} finally {
		open.close();
	}
}

export interface HandScan extends Scan {
	/** What to call it while it is being read. */
	label: string;
	/** Not open to everyone, so a person is asked before it goes to a service. */
	asks: boolean;
}

export interface HandStep {
	words: string;
	done: number;
	total: number;
}

/**
 * Reads scans one page at a time and saves each page as it is done, so stopping,
 * or closing the tab, loses nothing. Pages that are done are passed over.
 */
export async function readHandwriting(
	scans: HandScan[],
	options: { engine: string; sure: string; only?: number; signal: AbortSignal; report: (step: HandStep) => void; read: (found: boolean) => void; failed: (message: string) => void }
) {
	const { signal, only } = options;
	let done = 0;
	let total = only ? 1 : scans.reduce((sum, scan) => sum + (scan.pages ?? 1), 0);
	const report = (words: string) => options.report({ words, done, total });
	const megabytes = (bytes: number) => Math.round(bytes / 1_000_000);
	const here =
		options.engine === 'browser'
			? await (await import('./handwriting.ts')).openHandwriting((step, bytes) => report(step === 'fetching' ? `Downloading the reading software, ${megabytes(bytes)} MB so far` : 'Starting the reading software. This can take a minute.'), signal)
			: null;
	try {
		for (const scan of scans) {
			if (signal.aborted) return;
			let open: Awaited<ReturnType<typeof openScan>> | null = null;
			const address = `/desk/api/helpers/read/${scan.id}`;
			try {
				const skip = new Set(only ? [] : (((await (await fetch(address)).json()) as { pages?: number[] }).pages ?? []));
				open = await openScan(scan);
				total += only ? 0 : open.pages - (scan.pages ?? 1);
				for (let page = 1; page <= open.pages && !signal.aborted; page++) {
					if (only && only !== page) continue;
					if (!skip.has(page)) {
						report(`Reading ${scan.label}${open.pages > 1 ? `, page ${page} of ${open.pages}` : ''}`);
						const canvas = await open.draw(page);
						if (!canvas) throw new Error('This browser cannot open this picture.');
						try {
							const { found } = here
								? await ask<{ found: boolean }>(`${address}?page=${page}`, 'POST', { body: await here.read(canvas) })
								: await ask<{ found: boolean }>(`${address}?page=${page}${scan.asks ? `&sure=${encodeURIComponent(options.sure)}` : ''}`, 'POST', await asJpeg(canvas));
							options.read(found);
						} catch (problem) {
							if (!(problem instanceof NoHelp) || problem.final) throw problem;
							options.failed(`${scan.label}${open.pages > 1 ? `, page ${page}` : ''}: ${problem.message}`);
							if (problem.status === 403) break;
						} finally {
							canvas.width = 0;
						}
					}
					done++;
					report('');
				}
			} catch (problem) {
				if (problem instanceof NoHelp && problem.final) throw problem;
				options.failed(`${scan.label}: ${(problem as Error).message || 'This scan could not be read.'}`);
			} finally {
				open?.close();
			}
		}
	} finally {
		await here?.close();
	}
}
