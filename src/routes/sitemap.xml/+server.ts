import { all } from '#lib/server/db.ts';
import { PUBLIC_RECORD, xml } from '#lib/server/catalog.ts';
import { readFeatures } from '#lib/shared/features.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db;
	const [collections, items, exhibits] = await Promise.all([
		all<{ slug: string; features: string }>(db, 'SELECT slug, features FROM collection WHERE listed = 1'),
		all<{ accession: string; updated_at: number }>(db, `SELECT accession, item.updated_at FROM item JOIN collection ON collection.id = item.collection_id
			 WHERE collection.listed = 1 AND ${PUBLIC_RECORD} LIMIT 45000`),
		all<{ slug: string; collection_slug: string; updated_at: number }>(db, `SELECT exhibit.slug, collection.slug AS collection_slug, exhibit.updated_at
			 FROM exhibit JOIN collection ON collection.id = exhibit.collection_id
			 WHERE collection.listed = 1 AND exhibit.status = 'published' AND exhibit.access = 'public' LIMIT 2000`)
	]);
	const entry = (path: string, stamp?: number) =>
		`<url><loc>${xml(url.origin + path)}</loc>${stamp ? `<lastmod>${new Date(stamp).toISOString()}</lastmod>` : ''}</url>`;
	const showing = new Set(collections.filter((c) => readFeatures(c.features).exhibits).map((c) => c.slug));
	const body = [
		entry('/'),
		...collections.map((c) => entry(`/c/${c.slug}`)),
		...exhibits.filter((e) => showing.has(e.collection_slug)).map((e) => entry(`/c/${e.collection_slug}/exhibits/${e.slug}`, e.updated_at)),
		...items.map((i) => entry(`/i/${i.accession}`, i.updated_at))
	].join('');
	return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`, {
		headers: { 'Content-Type': 'application/xml' }
	});
};
