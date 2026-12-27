import { redirect } from '@sveltejs/kit';
import { all, one, run } from '#lib/server/db.ts';
import { gettingStarted } from '#lib/server/guide.ts';
import { requireSteward, text } from '#lib/server/guards.ts';
import { featureOn } from '#lib/server/features.ts';
import { countKeptBack } from '#lib/server/scans.ts';
import { alertsFor } from '#lib/server/alerts.ts';
import { mailFor } from '#lib/server/mail.ts';
import { UNREAD } from '#lib/server/gatherings.ts';
import { rightsWaiting } from '#lib/server/rights.ts';
import { waitingTranslations } from '#lib/server/translations.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, locals, url }) => {
	const { active, isSteward } = await parent();
	if (!active) return { queue: null, mailTrouble: null };
	if (!isSteward) redirect(303, '/desk/items');
	const db = locals.db;
	const [review, deposits, requests, drafts, steps, dismissed, keptBack, entities, guides, translations, together, rights] = await Promise.all([
		all<{ id: string; accession: string; title: string; kind: string; thumb: string | null; updated_at: number; submitted_by: string | null; submitter: string | null }>(
			db,
			`SELECT item.id, item.accession, item.title, item.kind, item.thumb_file_id AS thumb, item.updated_at, item.submitted_by, member.name AS submitter
			 FROM item LEFT JOIN member ON member.id = item.submitted_by
			 WHERE item.collection_id = ? AND item.status = 'review' ORDER BY item.updated_at`,
			[active.id]
		),
		all<{ id: string; depositor_name: string; created_at: number; items: number; message: string }>(
			db,
			`SELECT deposit.id, deposit.depositor_name, deposit.created_at, deposit.message,
				(SELECT COUNT(*) FROM item WHERE item.deposit_id = deposit.id) AS items
			 FROM deposit WHERE deposit.collection_id = ? AND deposit.status = 'received' ORDER BY deposit.created_at`,
			[active.id]
		),
		all<{ id: string; kind: string; about_me: number; name: string; body: string; created_at: number; accession: string | null; title: string | null }>(
			db,
			`SELECT request.id, request.kind, request.about_me, request.name, request.body, request.created_at, item.accession, item.title
			 FROM request LEFT JOIN item ON item.id = request.item_id
			 WHERE request.collection_id = ? AND request.status = 'open' ORDER BY request.kind IN ('removal', 'rights') DESC, request.about_me DESC, request.created_at`,
			[active.id]
		),
		all<{ id: string; accession: string; title: string; kind: string; thumb: string | null; updated_at: number }>(
			db,
			`SELECT id, accession, title, kind, thumb_file_id AS thumb, updated_at FROM item WHERE collection_id = ? AND status = 'draft'
			 ORDER BY updated_at DESC LIMIT 50`,
			[active.id]
		),
		gettingStarted(db, locals.viewer, active.id),
		one<{ guide_dismissed: number }>(db, 'SELECT guide_dismissed FROM collection WHERE id = ?', [active.id]),
		countKeptBack(db, active.id),
		all<{ kind: string; id: string; title: string; updated_at: number; submitter: string | null; collection_slug: string }>(
			db,
			`SELECT 'story' AS kind, story.id, story.title, story.updated_at, member.name AS submitter, '' AS collection_slug
			 FROM story LEFT JOIN member ON member.id = story.submitted_by WHERE story.collection_id = ? AND story.status = 'review' AND ${featureOn('story', 'stories')}
			 UNION ALL
			 SELECT 'place', place.id, place.name, place.updated_at, member.name, '' FROM place LEFT JOIN member ON member.id = place.submitted_by
			 WHERE place.collection_id = ? AND place.status = 'review' AND ${featureOn('place', 'places')}
			 UNION ALL
			 SELECT 'tour', tour.id, tour.title, tour.updated_at, member.name, '' FROM tour LEFT JOIN member ON member.id = tour.submitted_by
			 WHERE tour.collection_id = ? AND tour.status = 'review' AND ${featureOn('tour', 'places')}
			 UNION ALL
			 SELECT 'field', field.id, field.label, field.asked_at, member.name, '' FROM field LEFT JOIN member ON member.id = field.asked_by
			 WHERE field.collection_id = ? AND field.asked_at IS NOT NULL
			 UNION ALL
			 SELECT 'exhibit', exhibit.id, exhibit.title, exhibit.updated_at, member.name, '' FROM exhibit LEFT JOIN member ON member.id = exhibit.submitted_by
			 WHERE exhibit.collection_id = ? AND exhibit.status = 'review' AND ${featureOn('exhibit', 'exhibits')}
			 ORDER BY 4`,
			[active.id, active.id, active.id, active.id, active.id]
		),
		// Asked by itself, because D1 joins five lists at most.
		all<{ kind: string; id: string; title: string; updated_at: number; submitter: string | null; collection_slug: string }>(
			db,
			`SELECT 'finding_aid' AS kind, finding_aid.id, 'Guide to this collection' AS title, finding_aid.updated_at, member.name AS submitter, '' AS collection_slug
			 FROM finding_aid LEFT JOIN member ON member.id = finding_aid.submitted_by WHERE finding_aid.collection_id = ? AND finding_aid.status = 'review'`,
			[active.id]
		),
		waitingTranslations(db, active.id),
		// Work that is happening now: gatherings, what people sent, notes added after publishing, and uses to look over.
		all<{ kind: string; id: string; title: string; updated_at: number; submitter: string | null; collection_slug: string }>(
			db,
			`SELECT 'gathering' AS kind, gathering.id, gathering.title, gathering.updated_at, member.name AS submitter, '' AS collection_slug
			 FROM gathering LEFT JOIN member ON member.id = gathering.submitted_by WHERE gathering.collection_id = ?1 AND gathering.status = 'review' AND ${featureOn('gathering', 'gatherings')}
			 UNION ALL
			 SELECT 'shared', gathering.id, gathering.title, MAX(contribution.created_at), COUNT(*), '' FROM ${UNREAD} AND gathering.collection_id = ?1 GROUP BY gathering.id
			 UNION ALL
			 SELECT 'notes', gathering.id, gathering.title, MAX(gathering_note.updated_at), MAX(member.name), '' FROM gathering_note JOIN gathering ON gathering.id = gathering_note.gathering_id
			 LEFT JOIN member ON member.id = gathering_note.created_by WHERE gathering.collection_id = ?1 AND gathering_note.status = 'review' GROUP BY gathering.id
			 UNION ALL
			 SELECT 'use', used_in.id, used_in.title, used_in.created_at, member.name, '' FROM used_in LEFT JOIN member ON member.id = used_in.created_by
			 WHERE used_in.collection_id = ?1 AND used_in.status = 'review'`,
			[active.id]
		),
		rightsWaiting(db, active.id)
	]);
	const others: { kind: string; id: string; title: string; updated_at: number; submitter: string | null; collection_slug: string; href?: string }[] = [...entities, ...guides, ...translations, ...together].sort((a, b) => a.updated_at - b.updated_at);
	const tabs = ['review', 'deposits', 'requests', 'drafts'] as const;
	const counts = { review: review.length + others.length, deposits: deposits.length, requests: requests.length, drafts: drafts.length };
	const chosen = tabs.find((tab) => tab === url.searchParams.get('tab'));
	const tab = chosen ?? tabs.find((key) => counts[key] > 0) ?? 'review';
	const showGuide = dismissed?.guide_dismissed !== 1 && steps.some((step) => !step.done);
	const viewer = locals.viewer;
	const mail = viewer.isOwner ? await mailFor(db) : null;
	const mine = (await alertsFor(db, viewer))?.trouble;
	// What stops everybody's email is shown to the owner, and what stops one person's to that person.
	const mailTrouble = mine ? { reason: mine, href: '/account#alerts' } : mail?.stopped ? { reason: 'The person who connected the mailbox no longer owns the archive.', href: '/desk/settings/mail' } : mail?.trouble ? { reason: mail.trouble, href: '/desk/settings/mail' } : null;
	return { mailTrouble, queue: { review, deposits, requests, drafts, others }, counts, tab, keptBack, ending: rights.ending.map(({ id, owner, ends_at }) => ({ id, owner, ends_at })), steps: showGuide ? steps : null };
};

export const actions: Actions = {
	hideGuide: async (event) => {
		const form = await event.request.formData();
		const id = text(form, 'collection', 40);
		requireSteward(event, id);
		await run(event.locals.db, 'UPDATE collection SET guide_dismissed = 1 WHERE id = ?', [id]);
		return { hidden: true };
	}
};
