import { error } from '@sveltejs/kit';
import { all } from '#lib/server/db.ts';
import { isImportId, loadImport } from '#lib/server/imports.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active || !isSteward) error(404, 'We could not find that.');
	const resume = url.searchParams.get('resume');
	const [fields, imports, unfinished] = await Promise.all([
		all<{ id: string; label: string; shown: number; standard: string }>(locals.db, 'SELECT id, label, shown, standard FROM field WHERE collection_id = ? ORDER BY sort, label', [active.id]),
		all<{ id: string; name: string; items: number; created_at: number; undone_at: number | null; who: string | null; finished: number | null; total: number }>(
			locals.db,
			`SELECT import_batch.id, import_batch.name, import_batch.items, import_batch.created_at, import_batch.undone_at, member.name AS who,
				json_extract(import_batch.mapping, '$.finished') AS finished, json_extract(import_batch.mapping, '$.total') AS total
			 FROM import_batch LEFT JOIN member ON member.id = import_batch.created_by
			 WHERE import_batch.collection_id = ? ORDER BY import_batch.created_at DESC LIMIT 50`,
			[active.id]
		),
		isImportId(resume) ? loadImport(locals.db, locals.viewer, resume) : null
	]);
	const stopped = unfinished && unfinished.collection_id === active.id && !unfinished.undone_at ? unfinished : null;
	const mapping = stopped ? (JSON.parse(stopped.mapping) as { sheet: string; plan: unknown; finished?: number }) : null;
	return {
		fields,
		imports,
		resume: stopped && mapping && !mapping.finished ? { id: stopped.id, name: stopped.name, sheet: mapping.sheet, plan: mapping.plan } : null
	};
};
