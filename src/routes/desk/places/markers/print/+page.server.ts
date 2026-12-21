import { redirect } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import { qrPath } from '#lib/server/qr.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) redirect(303, '/desk');
	await requireFeature(locals.db, active.id, 'places');
	const markers = await all<{ code: string; label: string; target_type: string; name: string | null }>(
		locals.db,
		`SELECT marker.code, marker.label, marker.target_type,
			COALESCE(place.name, tour.title, story.title, item.title, exhibit.title) AS name
		 FROM marker
		 LEFT JOIN place ON marker.target_type = 'place' AND place.id = marker.target_id
		 LEFT JOIN tour ON marker.target_type = 'tour' AND tour.id = marker.target_id
		 LEFT JOIN story ON marker.target_type = 'story' AND story.id = marker.target_id
		 LEFT JOIN item ON marker.target_type = 'item' AND item.id = marker.target_id
		 LEFT JOIN exhibit ON marker.target_type = 'exhibit' AND exhibit.id = marker.target_id
		 WHERE marker.collection_id = ? AND marker.retired_at IS NULL ORDER BY marker.created_at`,
		[active.id]
	);
	const wanted = url.searchParams.get('codes')?.split(',');
	return {
		collection: active.title,
		cards: markers
			.filter((marker) => !wanted || wanted.includes(marker.code))
			.map((marker) => {
				const address = `${url.origin}/m/${marker.code}`;
				return { ...marker, address, qr: qrPath(address) };
			})
	};
};
