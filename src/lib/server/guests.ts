import type { RequestEvent } from '@sveltejs/kit';
import { entityClause, type Viewer } from './access.ts';
import { record } from './audit.ts';
import { all, newId, one, randomToken, run, sha256Hex } from './db.ts';
import { featureOn } from './features.ts';
import { listItems, type ListedItem } from './items.ts';

/**
 * Another organization can see what one circle sees, by opening a link. They need
 * no account. The link ends by itself, a steward can end it sooner, and nothing
 * can be added or changed with it.
 */
export const GUEST_DAYS = 30;
export const LONGEST_GUEST = 365;

export interface GuestLink {
	id: string;
	collection_id: string;
	circle_id: string;
	label: string;
	ends_at: number;
	revoked_at: number | null;
	opened: number;
	last_opened_at: number | null;
	created_at: number;
}

export const guestCookieName = (url: URL) => (url.protocol === 'https:' ? '__Host-sw_guest' : 'sw_guest');

export async function findGuestLink(db: D1Database, token: string): Promise<(GuestLink & { circle: string; description: string; collection: string }) | null> {
	if (!/^[\w-]{20,100}$/.test(token)) return null;
	const link = await one<GuestLink & { circle: string; description: string; collection: string }>(
		db,
		`SELECT guest_link.*, circle.name AS circle, circle.description, collection.title AS collection FROM guest_link
		 JOIN circle ON circle.id = guest_link.circle_id JOIN collection ON collection.id = guest_link.collection_id WHERE guest_link.token_hash = ?`,
		[await sha256Hex(token)]
	);
	return !link || link.revoked_at || link.ends_at < Date.now() ? null : link;
}

/** Whoever is looking, with what the guest link in their browser opens. */
export async function withGuestLink(event: RequestEvent, viewer: Viewer): Promise<Viewer> {
	const token = event.cookies.get(guestCookieName(event.url));
	if (!token) return viewer;
	const link = await findGuestLink(event.locals.db, token);
	if (!link) {
		event.cookies.delete(guestCookieName(event.url), { path: '/' });
		return viewer;
	}
	return { ...viewer, circles: [...new Set([...viewer.circles, link.circle_id])], guest: link.label };
}

export async function openGuestLink(event: RequestEvent, token: string): Promise<boolean> {
	const link = await findGuestLink(event.locals.db, token);
	if (!link) return false;
	const now = Date.now();
	await run(event.locals.db, 'UPDATE guest_link SET opened = opened + 1, last_opened_at = ? WHERE id = ?', [now, link.id]);
	event.cookies.set(guestCookieName(event.url), token, { path: '/', httpOnly: true, secure: event.url.protocol === 'https:', sameSite: 'lax', maxAge: Math.max(60, Math.floor((link.ends_at - now) / 1000)) });
	return true;
}

export async function makeGuestLink(db: D1Database, viewer: Viewer, input: { collectionId: string; circleId: string; label: string; days: number }): Promise<string> {
	const token = randomToken();
	const id = newId();
	const now = Date.now();
	await run(db, 'INSERT INTO guest_link (id, collection_id, circle_id, label, token_hash, ends_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
		id,
		input.collectionId,
		input.circleId,
		input.label,
		await sha256Hex(token),
		now + input.days * 86400000,
		viewer.memberId,
		now
	]);
	await record(db, { actor: viewer, action: 'guest.link_made', targetType: 'circle', targetId: input.circleId, collectionId: input.collectionId, detail: { link: id, for: input.label, days: input.days } });
	return token;
}

export interface SharedThing {
	href: string;
	title: string;
	line: string;
	date: string;
	kind: 'gathering' | 'exhibit' | 'story';
}

/** Everything that this viewer's circles open, and that a stranger does not see. */
export async function sharedWith(db: D1Database, viewer: Viewer) {
	const circles = await all<{ id: string; name: string; description: string; collection_id: string; collection: string; slug: string }>(
		db,
		`SELECT circle.id, circle.name, circle.description, circle.collection_id, collection.title AS collection, collection.slug
		 FROM circle JOIN collection ON collection.id = circle.collection_id WHERE circle.id IN (SELECT value FROM json_each(?)) ORDER BY collection.title, circle.name`,
		[JSON.stringify(viewer.circles)]
	);
	if (!circles.length) return { circles, things: [] as SharedThing[], items: [] as ListedItem[] };
	// A page that anyone may open can still hold notes for the group alone.
	const forThem = "(gathering.access = 'circle' OR EXISTS (SELECT 1 FROM gathering_note WHERE gathering_note.gathering_id = gathering.id AND gathering_note.access = 'group' AND gathering_note.status = 'kept'))";
	const list = (kind: 'gathering' | 'exhibit' | 'story', date: string, feature: 'gatherings' | 'exhibits' | 'stories') => {
		const seen = entityClause(viewer, kind);
		return all<{ slug: string; title: string; summary: string; date: string; collection_id: string }>(
			db,
			`SELECT ${kind}.slug, ${kind}.title, ${kind}.summary, ${date} AS date, ${kind}.collection_id FROM ${kind}
			 WHERE ${kind}.status = 'published' AND ${kind === 'gathering' ? forThem : `${kind}.access = 'circle'`} AND ${kind}.circle_id IN (SELECT value FROM json_each(?)) AND ${featureOn(kind, feature)} AND ${seen.sql}
			 ORDER BY ${kind === 'gathering' ? 'gathering.date_sort IS NULL, gathering.date_sort DESC' : `${kind}.title`} LIMIT 300`,
			[JSON.stringify(viewer.circles), ...seen.params]
		);
	};
	const [gatherings, exhibits, stories, ids] = await Promise.all([
		list('gathering', 'gathering.date_text', 'gatherings'),
		list('exhibit', "''", 'exhibits'),
		list('story', "''", 'stories'),
		all<{ item_id: string }>(
			db,
			`SELECT DISTINCT item_circle.item_id FROM item_circle JOIN item ON item.id = item_circle.item_id
			 WHERE item_circle.circle_id IN (SELECT value FROM json_each(?)) AND item_circle.scope = 'record' AND item.record_access = 'circle' AND item.status = 'published' LIMIT 1000`,
			[JSON.stringify(viewer.circles)]
		)
	]);
	const slugs = new Map(circles.map((circle) => [circle.collection_id, circle.slug]));
	const things = (kind: SharedThing['kind'], path: string, rows: typeof gatherings): SharedThing[] => rows.map((row) => ({ kind, href: `/c/${slugs.get(row.collection_id)}/${path}/${row.slug}`, title: row.title, line: row.summary, date: row.date }));
	return {
		circles,
		things: [...things('gathering', 'gatherings', gatherings), ...things('exhibit', 'exhibits', exhibits), ...things('story', 'stories', stories)],
		items: ids.length ? await listItems(db, viewer, { ids: ids.map((row) => row.item_id), order: 'added', limit: 240 }) : []
	};
}
