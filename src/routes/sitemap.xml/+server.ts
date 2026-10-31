import { all } from '#lib/server/db.ts';
import { PUBLIC_RECORD, xml } from '#lib/server/catalog.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const db = locals.db;
	const [collections, items] = await Promise.all([
		all<{ slug: string }>(db, 'SELECT slug FROM collection WHERE listed = 1'),
		all<{ accession: string; updated_at: number }>(db, `SELECT accession, item.updated_at FROM item JOIN collection ON collection.id = item.collection_id
			 WHERE collection.listed = 1 AND ${PUBLIC_RECORD} LIMIT 45000`)
	]);
	const entry = (path: string, stamp?: number) =>
		`<url><loc>${xml(url.origin + path)}</loc>${stamp ? `<lastmod>${new Date(stamp).toISOString()}</lastmod>` : ''}</url>`;
	const body = [
		entry('/'),
		...collections.map((c) => entry(`/c/${c.slug}`)),
		...items.map((i) => entry(`/i/${i.accession}`, i.updated_at))
	].join('');
	return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`, {
		headers: { 'Content-Type': 'application/xml' }
	});
};
