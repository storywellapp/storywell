import { fail, type RequestEvent } from '@sveltejs/kit';
import { featureOn } from './features.ts';
import { record } from './audit.ts';
import { all, one, run, sha256Hex } from './db.ts';
import { requireOwner, text } from './guards.ts';
import { readLogo, saveSetting } from './site.ts';
import { readFront } from '../shared/front.ts';
import { readLook } from '../shared/looks.ts';
import { deleteLogo, storeLogo } from './files.ts';

/** How the archive presents itself: its logo, the way back to the main website, and what the home page opens with. */

const LARGEST_LOGO = 1024 * 1024;

/** Reads what the bytes are. The name and type a browser sends are not trusted, and SVG is never accepted. */
export function pictureType(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
	const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value);
	if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
	if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
	if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
	return null;
}

export function cleanHomeUrl(value: string): string | null {
	if (!value) return '';
	try {
		const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
		if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) return null;
		return url.href;
	} catch {
		return null;
	}
}

export interface FrontExhibit {
	id: string;
	title: string;
	slug: string;
	collection_slug: string;
	collection_title: string;
}

/** Only exhibits anyone may see can greet every visitor. */
const FRONT = `exhibit.status = 'published' AND exhibit.access = 'public' AND ${featureOn('exhibit', 'exhibits')}`;

const EXHIBIT = `SELECT exhibit.id, exhibit.title, exhibit.slug, collection.slug AS collection_slug, collection.title AS collection_title
	FROM exhibit JOIN collection ON collection.id = exhibit.collection_id WHERE ${FRONT}`;

export const frontExhibits = (db: D1Database) => all<FrontExhibit>(db, `${EXHIBIT} ORDER BY exhibit.title COLLATE NOCASE LIMIT 200`);

/** The address of the exhibit chosen for the home page, or null if it is no longer public. */
export async function frontAddress(db: D1Database, front: string): Promise<string | null> {
	if (!front.startsWith('exhibit:')) return null;
	const exhibit = await one<FrontExhibit>(db, `${EXHIBIT} AND exhibit.id = ?`, [front.slice('exhibit:'.length)]);
	return exhibit ? `/c/${exhibit.collection_slug}/exhibits/${exhibit.slug}` : null;
}

export async function saveLook(event: RequestEvent) {
	const viewer = requireOwner(event);
	const { db, env } = event.locals;
	const form = await event.request.formData();
	const changed: Record<string, unknown> = {};

	const homeUrl = cleanHomeUrl(text(form, 'home_url', 300));
	if (homeUrl === null) return fail(400, { problem: 'That website address does not look right. It should look like www.example.org.' });

	const front = text(form, 'front', 60) || 'wall';
	if (!['wall', 'collections'].includes(front) && !(await frontAddress(db, front))) {
		return fail(400, { problem: 'That exhibit is not open to everyone, so it cannot be the home page.' });
	}

	const before = readLogo((await one<{ value: string }>(db, "SELECT value FROM setting WHERE key = 'logo'"))?.value);
	const upload = form.get('logo');
	const alone = form.get('logo_alone') === 'on';
	let logo = before;
	if (upload instanceof File && upload.size > 0) {
		if (upload.size > LARGEST_LOGO) return fail(400, { problem: 'That logo is too large. Use a picture smaller than 1 MB.' });
		const bytes = await upload.arrayBuffer();
		const mime = pictureType(new Uint8Array(bytes));
		if (!mime) return fail(400, { problem: 'That logo is not a PNG, JPEG or WebP picture.' });
		const sha256 = await sha256Hex(bytes);
		const side = (key: string) => {
			const value = Number(form.get(key));
			return Number.isInteger(value) && value > 0 && value < 10000 ? value : null;
		};
		await storeLogo(env, sha256, mime, bytes);
		logo = { sha256, mime, size: bytes.byteLength, width: side('logo_width'), height: side('logo_height'), alone };
		changed.logo = 'changed';
	} else if (form.get('remove_logo') === 'on' && before) {
		logo = null;
		changed.logo = 'removed';
	} else if (logo) {
		logo = { ...logo, alone };
	}

	const stored = new Map((await all<{ key: string; value: string }>(db, "SELECT key, value FROM setting WHERE key IN ('home_url', 'front')")).map((r) => [r.key, r.value]));
	if ((stored.get('home_url') ?? '') !== homeUrl) changed.home_url = homeUrl;
	if ((stored.get('front') ?? 'wall') !== front) changed.front = front;
	// Only what the two readers know gets through, so nothing else can reach a page.
	if (form.has('look')) {
		const look = readLook(text(form, 'look', 2000));
		await saveSetting(db, 'look', JSON.stringify(look));
		changed.look = look.look;
	}
	if (form.has('front_page')) {
		await saveSetting(db, 'front_page', JSON.stringify(readFront(text(form, 'front_page', 6000))));
		changed.front_page = 'changed';
	}
	await saveSetting(db, 'home_url', homeUrl);
	await saveSetting(db, 'front', front);
	if (logo) await saveSetting(db, 'logo', JSON.stringify(logo));
	else await run(db, "DELETE FROM setting WHERE key = 'logo'");
	if (before && before.sha256 !== logo?.sha256) await deleteLogo(env, before.sha256);
	await record(db, { actor: viewer, action: 'archive.look_changed', detail: changed });
	return { saved: true };
}
