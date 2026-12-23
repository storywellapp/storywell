import { walkScript } from '#lib/tour/walk-script.ts';
import type { RequestHandler } from './$types';

/** Runs beside the page of a walk that somebody has started, so that it opens again without a signal. It holds no material from the archive. */
export const GET: RequestHandler = () => new Response(walkScript, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' } });
