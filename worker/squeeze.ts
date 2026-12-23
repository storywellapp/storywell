/**
 * Pages say that nobody may change them on their way (see `no-transform` in
 * `src/hooks.server.ts`), and Cloudflare then no longer makes them smaller
 * either. So that is done here, for every browser that takes it. A page is a
 * fifth of the size afterwards, which counts on a weak signal.
 */
export function squeeze(request: Request, response: Response): Response {
	// Cloudflare rewrites the header, and keeps what the browser asked for beside it.
	const takes = (request as { cf?: { clientAcceptEncoding?: string } }).cf?.clientAcceptEncoding ?? request.headers.get('Accept-Encoding') ?? '';
	if (!response.body || request.method === 'HEAD' || response.headers.has('Content-Encoding') || !/^text\/html/.test(response.headers.get('Content-Type') ?? '')) return response;
	const headers = new Headers(response.headers);
	headers.append('Vary', 'Accept-Encoding');
	const { status, statusText } = response;
	if (!/\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/.test(takes)) return new Response(response.body, { status, statusText, headers });
	headers.set('Content-Encoding', 'gzip');
	headers.delete('Content-Length');
	// The same page in another wrapping, so its mark is a weak one.
	const mark = headers.get('ETag');
	if (mark && !mark.startsWith('W/')) headers.set('ETag', `W/${mark}`);
	return new Response(response.body.pipeThrough(new CompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>), { status, statusText, headers, encodeBody: 'manual' } as ResponseInit);
}
