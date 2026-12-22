import { error, json } from '@sveltejs/kit';
import { hasProof, isSha256 } from '#lib/server/files.ts';
import { requireContributor } from '#lib/server/guards.ts';
import { createInterview, type ConsentMethod } from '#lib/server/interviews.ts';
import { requireFeature } from '#lib/server/features.ts';
import type { RequestHandler } from './$types';

const clip = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max);

/** Saves a new interview as a private draft, with how the narrator agreed. */
export const POST: RequestHandler = async (event) => {
	const body = (await event.request.json()) as Record<string, unknown> & { file?: { sha256?: string; name?: string } };
	const collectionId = clip(body.collectionId, 40);
	const viewer = requireContributor(event, collectionId);
	const db = event.locals.db;
	await requireFeature(db, collectionId, 'interviews');
	const owner = `member:${viewer.memberId}`;

	const sha256 = clip(body.file?.sha256, 64);
	if (!isSha256(sha256) || !(await hasProof(db, sha256, owner))) error(400, 'The recording has not arrived yet.');
	const consentSha = body.consent_sha256 ? clip(body.consent_sha256, 64) : null;
	if (consentSha && (!isSha256(consentSha) || !(await hasProof(db, consentSha, owner)))) error(400, 'The consent form has not arrived yet.');

	const narrator = clip(body.narrator, 200);
	if (!narrator) error(400, 'Say who the narrator is.');
	const method = clip(body.consent_method, 20) as ConsentMethod;
	if (!['recorded', 'signed', 'link'].includes(method)) error(400, 'Say how the narrator agreed.');

	const { id, accession } = await createInterview(db, viewer, {
		collectionId,
		narrator,
		interviewer: clip(body.interviewer, 200),
		recorded_on: clip(body.recorded_on, 40),
		recorded_where: clip(body.recorded_where, 300),
		consent_method: method,
		consent_note: clip(body.consent_note, 2000),
		consent_sha256: consentSha,
		summary: clip(body.summary, 500),
		// Anything but a clear yes or no means they were not asked.
		machine_transcript: body.machine_transcript === 'yes' ? true : body.machine_transcript === 'no' ? false : undefined,
		duration_ms: Number(body.duration_ms) > 0 ? Math.min(360000000, Math.round(Number(body.duration_ms))) : null,
		file: { sha256, name: clip(body.file?.name, 200) || 'interview' }
	});
	return json({ id, accession });
};
