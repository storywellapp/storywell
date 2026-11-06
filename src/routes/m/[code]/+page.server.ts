import { redirect } from '@sveltejs/kit';
import { one } from '#lib/server/db.ts';
import { markerTarget, TARGETS, type Target } from '#lib/server/places.ts';
import type { PageServerLoad } from './$types';

/** A sign's QR code lands here. Nothing about the visit is recorded. */
export const load: PageServerLoad = async ({ locals, params, setHeaders }) => {
	setHeaders({ 'Cache-Control': 'no-store' });
	const code = params.code.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
	const marker = await one<{ collection_id: string; target_type: Target; target_id: string; retired_at: number | null }>(
		locals.db,
		'SELECT collection_id, target_type, target_id, retired_at FROM marker WHERE code = ?',
		[code]
	);
	const collection = marker ? await one<{ slug: string; title: string }>(locals.db, 'SELECT slug, title FROM collection WHERE id = ?', [marker.collection_id]) : null;
	if (marker && !marker.retired_at && TARGETS.includes(marker.target_type)) {
		const target = await markerTarget(locals.db, locals.viewer, marker.target_type, marker.target_id);
		if (target) redirect(302, target);
	}
	return { known: Boolean(marker), retired: Boolean(marker?.retired_at), collection };
};
