import { all } from '#lib/server/db.ts';
import { PUBLIC_RECORD, xml } from '#lib/server/catalog.ts';
import { readFeatures } from '#lib/shared/features.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db;
	const [collections, items, exhibits, stories, tours] = await Promise.all([
		all<{ slug: string; features: string }>(db, 'SELECT slug, features FROM collection WHERE listed = 1'),
		all<{ accession: string; updated_at: number }>(db, `SELECT accession, item.updated_at FROM item JOIN collection ON collection.id = item.collection_id
			 WHERE collection.listed = 1 AND ${PUBLIC_RECORD} LIMIT 45000`),
		all<{ slug: string; collection_slug: string; updated_at: number }>(db, `SELECT exhibit.slug, collection.slug AS collection_slug, exhibit.updated_at
			 FROM exhibit JOIN collection ON collection.id = exhibit.collection_id
			 WHERE collection.listed = 1 AND exhibit.status = 'published' AND exhibit.access = 'public' LIMIT 2000`),
		all<{ slug: string; collection_slug: string; updated_at: number }>(db, `SELECT story.slug, collection.slug AS collection_slug, story.updated_at
			 FROM story JOIN collection ON collection.id = story.collection_id
			 WHERE collection.listed = 1 AND story.status = 'published' AND story.access = 'public' LIMIT 2000`),
		all<{ slug: string; collection_slug: string; updated_at: number }>(db, `SELECT tour.slug, collection.slug AS collection_slug, tour.updated_at
			 FROM tour JOIN collection ON collection.id = tour.collection_id
			 WHERE collection.listed = 1 AND tour.status = 'published' AND tour.access = 'public' LIMIT 500`)
	]);
	const entry = (path: string, stamp?: number) =>
		`<url><loc>${xml(url.origin + path)}</loc>${stamp ? `<lastmod>${new Date(stamp).toISOString()}</lastmod>` : ''}</url>`;
	const using = (feature: 'exhibits' | 'stories' | 'places') => new Set(collections.filter((c) => readFeatures(c.features)[feature]).map((c) => c.slug));
	const [showing, telling, walking] = [using('exhibits'), using('stories'), using('places')];
	const body = [
		entry('/'),
		...collections.map((c) => entry(`/c/${c.slug}`)),
		...exhibits.filter((e) => showing.has(e.collection_slug)).map((e) => entry(`/c/${e.collection_slug}/exhibits/${e.slug}`, e.updated_at)),
		...stories.filter((s) => telling.has(s.collection_slug)).map((s) => entry(`/c/${s.collection_slug}/stories/${s.slug}`, s.updated_at)),
		...tours.filter((t) => walking.has(t.collection_slug)).map((t) => entry(`/c/${t.collection_slug}/tours/${t.slug}`, t.updated_at)),
		...items.map((i) => entry(`/i/${i.accession}`, i.updated_at))
	].join('');
	return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`, {
		headers: { 'Content-Type': 'application/xml' }
	});
};
