import { error } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import { engineName, helpFor } from '#lib/server/helpers.ts';
import { isImportId, loadImport } from '#lib/server/imports.ts';
import { programFor } from '#lib/shared/bring/programs.ts';
import type { LastTime } from '#lib/shared/import.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const resume = url.searchParams.get('resume');
	const from = programFor(url.searchParams.get('from'))?.key ?? null;
	const [help, fields, imports, unfinished, before] = await Promise.all([
		helpFor(locals.db, locals.env, active.id),
		all<{ id: string; label: string; shown: number; standard: string }>(locals.db, 'SELECT id, label, shown, standard FROM field WHERE collection_id = ? ORDER BY sort, label', [active.id]),
		all<{ id: string; name: string; items: number; created_at: number; undone_at: number | null; who: string | null; finished: number | null; total: number }>(
			locals.db,
			`SELECT import_batch.id, import_batch.name, import_batch.items, import_batch.created_at, import_batch.undone_at, member.name AS who,
				json_extract(import_batch.mapping, '$.finished') AS finished, json_extract(import_batch.mapping, '$.total') AS total
			 FROM import_batch LEFT JOIN member ON member.id = import_batch.created_by
			 WHERE import_batch.collection_id = ? ORDER BY import_batch.created_at DESC LIMIT 50`,
			[active.id]
		),
		isImportId(resume) ? loadImport(locals.db, locals.viewer, resume) : null,
		// The choices made for the last list from the same program, by any steward of this collection.
		from && from !== 'pictures'
			? all<{ name: string; created_at: number; plan: string }>(
					locals.db,
					`SELECT name, created_at, json_extract(mapping, '$.plan') AS plan FROM import_batch
					 WHERE collection_id = ? AND json_extract(mapping, '$.plan.program') = ? ORDER BY created_at DESC LIMIT 1`,
					[active.id, from]
				)
			: []
	]);
	const stopped = unfinished && unfinished.collection_id === active.id && !unfinished.undone_at ? unfinished : null;
	const mapping = stopped ? (JSON.parse(stopped.mapping) as { sheet: string; plan: unknown; finished?: number }) : null;
	return {
		from,
		/** Software that can suggest where a column goes, when a steward has turned it on. */
		placing: help.decide ? { name: engineName(help, help.decide), own: help.decide === 'own' } : null,
		last: before[0] ? { name: before[0].name, at: before[0].created_at, plan: JSON.parse(before[0].plan) as LastTime } : null,
		fields,
		imports,
		resume: stopped && mapping && !mapping.finished ? { id: stopped.id, name: stopped.name, sheet: mapping.sheet, plan: mapping.plan } : null
	};
};
