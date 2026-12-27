import { error } from '@sveltejs/kit';
import { canOpenFiles, canSeeRecord, isSteward, loadItemCircles } from '#lib/server/access.ts';
import { all, one, placeholders } from '#lib/server/db.ts';
import type { ItemRow } from '#lib/server/items.ts';
import { hushWords } from '#lib/server/quotes.ts';
import { personClause } from '#lib/server/search.ts';
import { chooseFile } from '#lib/server/files.ts';
import { checkLocations, isPicture, loadScans, originalIsHeld } from '#lib/server/scans.ts';
import { noteModels } from '#lib/server/rooms.ts';
import { browsersShow } from '#lib/shared/photo.ts';
import { WEB_SIZE } from '#lib/shared/pages.ts';
import { publicFacts } from '#lib/server/item-page.ts';
import { loadInterview, loadPublicCues, narratorAllows } from '#lib/server/interviews.ts';
import { readEmbedSites } from '#lib/shared/embed.ts';
import { publicTranscript } from '#lib/shared/transcript.ts';
import { featureOn } from '#lib/server/features.ts';
import { publicFields } from '#lib/server/fields.ts';
import { linksFor } from '#lib/server/links.ts';
import { beside, related } from '#lib/server/near.ts';
import { usesOf } from '#lib/server/rights.ts';
import { basisChoice, creditOf } from '#lib/shared/basis.ts';
import { freeToUse } from '#lib/shared/vocab.ts';
import { inTheirLanguage } from '#lib/server/translations.ts';
import type { PageServerLoad } from './$types';

export interface ItemFile {
	id: string;
	name: string;
	mime: string;
	size: number;
	pages: number | null;
	width: number | null;
	height: number | null;
	/** The web-size copy, if there is one. */
	web: { width: number; height: number } | null;
	/** What a visitor sees of a picture: the original, its web copy, or nothing. */
	view: 'original' | 'web' | 'none';
	/** The original is kept by the stewards, and what downloads is the web copy. */
	held: boolean;
	/** A scanned object, and how far it is turned to show its front. */
	model: { facing: number } | null;
}

/** The files of an item as a visitor may see them. Why one is held back is not said here. */
async function visibleFiles(env: Env, itemId: string): Promise<ItemFile[]> {
	const scans = await loadScans(env.DB, itemId);
	// Other papers may have to be read from end to end, so they wait until someone opens them.
	await checkLocations(env, scans.filter((scan) => isPicture(scan.mime) || /^(audio|video)\//.test(scan.mime)));
	const models = await noteModels(env, scans);
	return scans.map((scan) => {
		const held = originalIsHeld(scan);
		if (scan.public_copy && isPicture(scan.mime)) {
			// Drawn from the original at this size, with parts of it covered. See coverPicture().
			const scale = Math.min(1, WEB_SIZE / Math.max(scan.width ?? 1, scan.height ?? 1));
			const web = scan.width && scan.height ? { width: Math.round(scan.width * scale), height: Math.round(scan.height * scale) } : null;
			return { id: scan.id, name: scan.name.replace(/\.[a-z0-9]{1,5}$/i, ''), mime: scan.copy_mime ?? 'image/jpeg', size: scan.copy_size ?? 0, pages: 1, width: web?.width ?? null, height: web?.height ?? null, web, view: 'web', held: true, model: null };
		}
		const web = scan.web_width !== null;
		return {
			id: scan.id,
			name: held && web ? scan.name.replace(/\.[a-z0-9]{1,5}$/i, '') : scan.name,
			mime: scan.mime,
			size: held && web ? scan.web_size! : scan.size,
			pages: scan.pages,
			width: held ? scan.web_width : scan.width,
			height: held ? scan.web_height : scan.height,
			web: web ? { width: scan.web_width!, height: scan.web_height! } : null,
			view: web ? 'web' : browsersShow(scan.mime) && !held ? 'original' : 'none',
			held,
			model: models.get(scan.id) ?? null
		};
	});
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const { db, viewer } = locals;
	const item = await one<ItemRow>(db, 'SELECT * FROM item WHERE accession = ?', [params.accession]);
	if (!item) error(404, 'We could not find that.');

	const steward = isSteward(viewer, item.collection_id);

	// A withdrawn item leaves a marker only if the public once saw it.
	if (item.status === 'withdrawn' && !steward) {
		if (!item.public_at || item.record_access !== 'public') error(404, 'We could not find that.');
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

	const [files, subjects, voices, mentions, findings, own, links, words, near, sides, uses] = await Promise.all([
		canOpen
			? visibleFiles(locals.env, item.id)
			: Promise.resolve([] as ItemFile[]),
		all<{ subject: string; uri: string }>(db, 'SELECT subject, uri FROM item_subject WHERE item_id = ? ORDER BY subject', [item.id]),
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
		publicFields(db, item.id),
		linksFor(db, viewer, item.id),
		canOpen
			? one<{ pages: number; unchecked: number }>(
					db,
					`SELECT COUNT(*) AS pages, SUM(passage.source = 'machine' AND file.text_checked_at IS NULL) AS unchecked
					 FROM passage JOIN file ON file.id = passage.file_id WHERE passage.item_id = ?`,
					[item.id]
				)
			: null,
		related(db, viewer, item),
		beside(db, viewer, item),
		usesOf(db, item.id, false)
	]);

	// An oral history plays with its transcript. Private lines show only as a gap.
	const interview = await loadInterview(db, item.id);
	let recording = null;
	if (interview && canOpen) {
		const media = files.find((file) => /^(audio|video)\//.test(file.mime));
		if (media) {
			const served = await chooseFile(db, viewer, media.id, { original: false, bucket: locals.env.FILES });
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
	const { checklist: _checklist, created_by: _createdBy, submitted_by: _submitted, reviewed_by: _reviewed, deposit_id: _deposit, import_id: _import, public_at: _public, basis: _basis, basis_note: _note, permission_id: _permission, open_until: _until, source_seen_at: _seen, small_only: _small, here_only: _here, ...shown } = item;
	// A description of the picture tells as much as the picture does.
	if (!canOpen) shown.alt_text = '';

	const subjectNames = subjects.map((s) => s.subject);

	return inTheirLanguage({ locals, url }, {
		item: shown,
		collection: collection && { slug: collection.slug, title: collection.title },
		facts: collection && (await publicFacts(db, item, collection, subjectNames, url.origin, locals.site.name, subjects.filter((row) => row.uri))),
		address: `${url.origin}/i/${item.accession}`,
		shareable: item.status === 'published' && item.record_access === 'public' && readEmbedSites(collection?.embed_sites).length > 0,
		files,
		words: { pages: words?.pages ?? 0, unchecked: (words?.unchecked ?? 0) > 0 },
		canOpen,
		steward,
		subjects: subjectNames,
		own,
		links,
		near,
		sides,
		voices,
		mentions: steward || !interview ? mentions : (await hushWords(db, mentions.map((row) => ({ ...row, item_id: item.id })), ['as_written'])).map(({ item_id: _item, ...row }) => row),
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
		/** Who may use this, what to print, and what became of it. The reasons behind it stay with the stewards. */
		using: {
			credit: creditOf(item, collection?.title ?? '', locals.site.name),
			free: freeToUse(item.rights),
			// Nobody reads that an owner agreed before they have, or after it ended.
			why: item.basis === 'permission' && (item.open_until ?? 0) <= Date.now() ? '' : (basisChoice(item.basis)?.visitors ?? ''),
			uses: uses.map(({ id, title, by_whom, year, url }) => ({ id, title, by_whom, year, url }))
		},
		// Its owner has not said yes, or no longer does.
		withoutPermission: !canOpen && item.file_access !== 'none' && item.open_until !== null && item.open_until <= Date.now(),
		sealedUntil: item.sealed_until && item.sealed_until > Date.now() ? item.sealed_until : null,
		query: url.searchParams.get('q') ?? ''
	});
};

