import { error } from '@sveltejs/kit';
import { verifyChain } from '#lib/server/audit.ts';
import { all } from '#lib/server/db.ts';
import { requireSteward } from '#lib/server/guards.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	// What happened in the archive this collection was brought in from.
	const origins = await all<{ origin: string; n: number; unsound: number }>(
		locals.db,
		'SELECT origin, COUNT(*) AS n, SUM(sound = 0) AS unsound FROM earlier_event WHERE collection_id = ? GROUP BY origin ORDER BY MIN(at)',
		[active.id]
	);
	const earlier = url.searchParams.has('earlier');
	const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
	const events = await all<{
		seq: number;
		at: number;
		actor_name: string;
		action: string;
		target_type: string;
		target_id: string;
		detail: string;
		hash: string;
	}>(
		locals.db,
		earlier
			? 'SELECT id AS seq, at, actor_name, action, target_type, target_id, detail, hash FROM earlier_event WHERE collection_id = ? AND id < ? ORDER BY id DESC LIMIT 100'
			: 'SELECT seq, at, actor_name, action, target_type, target_id, detail, hash FROM event WHERE collection_id = ? AND seq < ? ORDER BY seq DESC LIMIT 100',
		[active.id, before]
	);
	return { events, origins, earlier };
};

export const actions: Actions = {
	verify: async (event) => {
		const form = await event.request.formData();
		requireSteward(event, String(form.get('collection')));
		return { check: await verifyChain(event.locals.db) };
	}
};
