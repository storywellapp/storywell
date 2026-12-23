import { error } from '@sveltejs/kit';
import { requireMember } from '#lib/server/guards.ts';
import { LIBRARY_FILES, MODEL_FILES, type ModelFile } from '#lib/shared/reading-model.ts';
import type { RequestHandler } from './$types';

const SORRY = 'The reading software could not be fetched. Try again in a few minutes.';

/** A program the browser will run. Nothing is handed on unless it is, to the byte, the one we chose. */
async function program(file: ModelFile): Promise<Response> {
	const answer = await fetch(file.from).catch(() => null);
	const bytes = answer?.ok ? await answer.arrayBuffer().catch(() => null) : null;
	if (!bytes) error(502, SORRY);
	const print = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
	if (print !== file.sha256) error(502, SORRY);
	return new Response(bytes, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'private, max-age=31536000, immutable' } });
}

/**
 * Hands on the files of the reading model, and nothing else: the address comes
 * from a fixed list, never from the request. Nothing about the person or the
 * archive is passed along. The browser checks the fingerprint of each part of
 * the model, and this server checks the programs that run it.
 */
export const GET: RequestHandler = async (event) => {
	requireMember(event);
	const { path } = event.params;
	if (Object.hasOwn(LIBRARY_FILES, path)) return program(LIBRARY_FILES[path]);
	const file = Object.hasOwn(MODEL_FILES, path) ? MODEL_FILES[path] : null;
	if (!file) error(404, 'We could not find that.');
	const from = event.request.headers.get('range')?.match(/^bytes=(\d{1,10})-$/)?.[1];
	const answer = await fetch(file.from, { headers: from ? { Range: `bytes=${from}-` } : {} }).catch(() => null);
	if (!answer?.body || answer.status !== (from ? 206 : 200)) {
		await answer?.body?.cancel();
		error(502, SORRY);
	}
	return new Response(answer.body, { status: answer.status, headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(file.size - Number(from ?? 0)) } });
};
