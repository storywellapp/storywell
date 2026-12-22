import { error } from '@sveltejs/kit';
import { canOpenFiles, canSeeRecord, isSteward, loadItemCircles } from '#lib/server/access.ts';
import { all, one, placeholders } from '#lib/server/db.ts';
import type { ItemRow } from '#lib/server/items.ts';
import { personClause } from '#lib/server/search.ts';
import { chooseFile } from '#lib/server/files.ts';
import { publicFacts } from '#lib/server/item-page.ts';
import { loadInterview, loadPublicCues, narratorAllows } from '#lib/server/interviews.ts';
import { readEmbedSites } from '#lib/shared/embed.ts';
import { publicTranscript } from '#lib/shared/transcript.ts';
import { featureOn } from '#lib/server/features.ts';
import { publicFields } from '#lib/server/fields.ts';
import type { PageServerLoad } from './$types';

export interface ItemFile {
	id: string;
	name: string;
	mime: string;
	size: number;
	pages: number | null;
	text_state: string;
	width: number | null;
	height: number | null;
	/** The web-size copy, if there is one. */
	web: { width: number; height: number } | null;
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE accession = ?', [params.accession]);
	if (!item) error(404, 'We could not find that.');

	const steward = isSteward(viewer, item.collection_id);

	// A withdrawn item leaves a marker only if the public once saw it.
	if (item.status === 'withdrawn' && !steward) {
		if (!item.published_at || item.record_access !== 'public') error(404, 'We could not find that.');
		return {
			withdrawn: {
				accession: item.accession,
				at: item.withdrawn_at,
				note: item.tombstone
			}
		};
	}

	const circles = await loadItemCircles(db, item.id);
	if (!canSeeRecord(viewer, item, circles)) error(404, 'We could not find that.');
	const canOpen = canOpenFiles(viewer, item, circles);

	const collection = await one<{ slug: string; title: string; embed_sites: string }>(db, 'SELECT slug, title, embed_sites FROM collection WHERE id = ?', [
		item.collection_id
	]);

	const [files, subjects, voices, mentions, findings, own] = await Promise.all([
		canOpen
			? all<Omit<ItemFile, 'web'> & { web_width: number | null; web_height: number | null }>(
					db,
					`SELECT file.id, file.name, file.pages, file.text_state, file.width, file.height, blob.mime, blob.size,
						rendition.width AS web_width, rendition.height AS web_height
					 FROM file JOIN blob ON blob.sha256 = file.sha256 LEFT JOIN rendition ON rendition.file_id = file.id
					 WHERE file.item_id = ? AND file.role = 'original' ORDER BY file.sort`,
					[item.id]
				).then((rows) =>
					rows.map(({ web_width, web_height, ...file }): ItemFile => ({ ...file, web: web_width && web_height ? { width: web_width, height: web_height } : null }))
				)
			: Promise.resolve([] as ItemFile[]),
		all<{ subject: string }>(db, 'SELECT subject FROM item_subject WHERE item_id = ? ORDER BY subject', [item.id]),
		all<{ id: string; author: string; relation: string; body: string; created_at: number }>(
			db,
			`SELECT id, author, relation, body, created_at FROM voice
			 WHERE item_id = ? AND status = 'published'
				AND (access = 'public' OR ? = 1 OR (access = 'circle' AND circle_id IN (${placeholders(viewer.circles)})))
			 ORDER BY created_at`,
			[item.id, steward ? 1 : 0, ...viewer.circles]
		),
		(() => {
			const access = personClause(viewer);
			// What is written in a record is file content, so it follows file access.
			return all<{ person_id: string; name: string; page: number | null; as_written: string | null; reading: string }>(
				db,
				`SELECT person.id AS person_id, person.name, mention.reading,
					CASE WHEN ? = 1 THEN mention.page END AS page,
					CASE WHEN ? = 1 THEN mention.as_written END AS as_written
				 FROM mention JOIN person ON person.id = mention.person_id
				 WHERE mention.item_id = ? AND ${access.sql} ORDER BY person.name`,
				[canOpen ? 1 : 0, canOpen ? 1 : 0, item.id, ...access.params]
			);
		})(),
		all<{ id: string; statement: string; certainty: string; page: number | null; support: string }>(
			db,
			`SELECT finding.id, finding.statement, finding.certainty, evidence.page, evidence.support
			 FROM evidence JOIN finding ON finding.id = evidence.finding_id
			 WHERE evidence.item_id = ? AND finding.status = 'published' AND ${featureOn('finding', 'findings')}`,
			[item.id]
		),
		publicFields(db, item.id)
	]);

	// An oral history plays with its transcript. Private lines show only as a gap.
	const interview = await loadInterview(db, item.id);
	let recording = null;
	if (interview && canOpen) {
		const media = files.find((file) => /^(audio|video)\//.test(file.mime));
		if (media) {
			const served = await chooseFile(db, viewer, media.id, { original: false });
			const cues = (await loadPublicCues(db, item.id)).filter((cue) => cue.file_id === media.id);
			recording = {
				fileId: media.id,
				src: served ? `/file/${media.id}/${encodeURIComponent(served.name)}${steward ? '?copy=1' : ''}` : null,
				mime: served?.mime ?? media.mime,
				video: (served?.mime ?? media.mime).startsWith('video/'),
				captions: `/i/${item.accession}/captions/${media.id}`,
				transcript: publicTranscript(cues)
			};
		}
	}
	const seconds = Number(url.searchParams.get('t'));
	const pageParam = Number(url.searchParams.get('page'));
	const { checklist: _checklist, created_by: _createdBy, submitted_by: _submitted, reviewed_by: _reviewed, deposit_id: _deposit, import_id: _import, ...shown } = item;

	const subjectNames = subjects.map((s) => s.subject);

	return {
		item: shown,
		collection: collection && { slug: collection.slug, title: collection.title },
		facts: collection && (await publicFacts(db, item, collection, subjectNames, url.origin, locals.site.name)),
		address: `${url.origin}/i/${item.accession}`,
		shareable: item.status === 'published' && item.record_access === 'public' && readEmbedSites(collection?.embed_sites).length > 0,
		files,
		canOpen,
		steward,
		subjects: subjectNames,
		own,
		voices,
		mentions,
		findings,
		startPage: Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1,
		startAt: Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0,
		interview: interview
			? {
					narrator: interview.narrator,
					interviewer: interview.interviewer,
					recorded_on: interview.recorded_on,
					recorded_where: interview.recorded_where,
					consented: interview.consent_method !== '',
					reviewed: narratorAllows(interview.review_status)
				}
			: null,
		recording,
		sealedUntil: item.sealed_until && item.sealed_until > Date.now() ? item.sealed_until : null,
		query: url.searchParams.get('q') ?? ''
	};
};

