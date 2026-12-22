import { error, json } from '@sveltejs/kit';
import type { Access, FileAccess } from '#lib/server/access.ts';
import { approveMany, MOST_TOGETHER, returnMany, setAccess, setSeries, submitMany } from '#lib/server/bulk.ts';
import { requireSteward } from '#lib/server/guards.ts';
import type { RequestHandler } from './$types';

interface Incoming {
	collectionId: string;
	ids: string[];
	action: 'submit' | 'approve' | 'return' | 'series' | 'access';
	answers?: Record<string, boolean>;
	/** For approving: the revision of each item when it was listed. */
	seen?: Record<string, unknown>;
	note?: string;
	series?: string;
	record?: Access;
	file?: FileAccess;
	recordCircles?: string[];
	fileCircles?: string[];
}

/** One decision about up to a hundred items. The page sends a larger group in parts. Stewards only. */
export const POST: RequestHandler = async (event) => {
	const body = (await event.request.json()) as Incoming;
	const viewer = requireSteward(event, String(body.collectionId));
	const { db } = event.locals;
	const ids = [...new Set((body.ids ?? []).map(String))];
	if (ids.length === 0 || ids.length > MOST_TOGETHER) error(400, `Choose between 1 and ${MOST_TOGETHER} items.`);
	try {
		if (body.action === 'submit') {
			const answers = { rights: false, people: false, harm: false, accuracy: false };
			for (const key of Object.keys(answers) as (keyof typeof answers)[]) answers[key] = body.answers?.[key] === true;
			if (!Object.values(answers).every(Boolean)) error(400, 'Answer all four questions first.');
			return json(await submitMany(db, viewer, body.collectionId, ids, answers));
		}
		if (body.action === 'approve') return json(await approveMany(db, viewer, body.collectionId, ids, Object(body.seen)));
		if (body.action === 'return') return json(await returnMany(db, viewer, body.collectionId, ids, String(body.note ?? '').trim().slice(0, 1000)));
		if (body.action === 'series') return json(await setSeries(db, viewer, body.collectionId, ids, String(body.series ?? '').trim().slice(0, 200)));
		if (body.action === 'access') {
			if (!['public', 'circle', 'stewards'].includes(body.record ?? '')) error(400, 'Choose who can find these.');
			if (!['public', 'circle', 'stewards', 'none'].includes(body.file ?? '')) error(400, 'Choose who can open the files.');
			const result = await setAccess(db, viewer, body.collectionId, ids, {
				record: body.record!,
				file: body.file!,
				recordCircles: (body.recordCircles ?? []).map(String),
				fileCircles: (body.fileCircles ?? []).map(String)
			});
			if ('problem' in result) error(400, result.problem);
			return json(result);
		}
	} catch (problem) {
		if (String(problem).includes('malformed JSON')) error(409, 'Something in this group changed while it was being saved, so nothing was changed. Please try again.');
		throw problem;
	}
	error(400, 'Unknown action.');
};
