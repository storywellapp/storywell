import { error } from '@sveltejs/kit';
import { fetchMap } from '#lib/server/basemap.ts';
import { one } from '#lib/server/db.ts';
import { requireFeature } from '#lib/server/features.ts';
import { limitStrict, requireSteward } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

/**
 * Gets the map for a tour's or a collection's places. The answer is one line of
 * JSON at a time, so that the page can say how far it is.
 */
export const POST: RequestHandler = async (event) => {
	const asked = (await event.request.json().catch(() => ({}))) as { collection?: unknown; tour?: unknown; more?: unknown };
	const { db, env } = event.locals;
	const tour = asked.tour ? await one<{ id: string; collection_id: string }>(db, 'SELECT id, collection_id FROM tour WHERE id = ?', [String(asked.tour)]) : null;
	if (asked.tour && !tour) error(404, 'We could not find that.');
	const collectionId = tour?.collection_id ?? String(asked.collection ?? '');
	const viewer = requireSteward(event, collectionId);
	await requireFeature(db, collectionId, 'places');
	const more = typeof asked.more === 'string' ? asked.more : null;
	// The second part of a large map is not a second try.
	if (!more) await limitStrict(event, 'map');

	const stopped = new AbortController();
	const encoder = new TextEncoder();
	const body = new ReadableStream<Uint8Array>({
		async start(stream) {
			const send = (line: unknown) => {
				if (!stopped.signal.aborted) stream.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
			};
			let said = 0;
			const result = await fetchMap(env, viewer, { collectionId, tourId: tour?.id ?? null }, {
				resume: more,
				signal: stopped.signal,
				say: ({ done, of }) => {
					if (done < of && Date.now() - said < 150) return;
					said = Date.now();
					send({ done, of });
				}
			}).catch((problem) => {
				console.error(problem);
				return { ok: false, reason: 'Something went wrong on our side. Nothing was changed. Please try again.' };
			});
			send(result);
			if (!stopped.signal.aborted) stream.close();
		},
		cancel: () => stopped.abort()
	});
	return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'private, no-store, no-transform', 'X-Accel-Buffering': 'no' } });
};
