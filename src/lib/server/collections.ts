import { error } from '@sveltejs/kit';
import { newId, one, sha256Hex, stmt } from './db.ts';
import { DEFAULT_AGREEMENT } from '../shared/agreement.ts';
import { startingPoint } from '../shared/starting-points.ts';

export interface CollectionRow {
	id: string;
	slug: string;
	prefix: string;
	title: string;
	summary: string;
	statement: string;
	language_note: string;
	listed: number;
	second_review: number;
	next_number: number;
	created_at: number;
	answers_to: string;
	collects: string;
	declines: string;
	decides: string;
	features: string;
	guide_dismissed: number;
	kind: string;
	/** JSON list of hosts. See src/lib/shared/embed.ts. */
	embed_sites: string;
	machine_transcripts: number;
	/** The language new items start with, or empty for none. */
	usual_language: string;
	/** What people should read before they use anything from here. */
	use_words: string;
	/** The name and address for formal notices about rights. */
	legal_contact: string;
	/** Hidden details are taken out of pictures and films before they are kept. */
	clean_files: number;
}

export { readFeatures, type Features } from '../shared/features.ts';

export function slugify(title: string): string {
	return title
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, 48);
}

export function prefixFrom(title: string): string {
	const words = title
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toUpperCase()
		.split(/[^A-Z0-9]+/)
		.filter((word) => word && !['THE', 'OF', 'AND', 'A', 'AN'].includes(word));
	const initials = words.map((word) => word[0]).join('');
	return (initials.length >= 2 ? initials : (words[0] ?? 'SW').slice(0, 3)).slice(0, 6);
}

/** Statements that create a collection, its first agreement, and its first steward. */
export async function createCollectionStatements(
	db: D1Database,
	options: {
		title: string;
		summary?: string;
		prefix?: string;
		stewardId: string | null;
		createdBy: string | null;
		/** What is being kept. See src/lib/shared/starting-points.ts. */
		kind?: string;
		/** False only when one person was asked, and chose to publish alone. */
		secondReview?: boolean;
	}
) {
	const id = newId();
	const now = Date.now();
	const prefix = options.prefix || prefixFrom(options.title);
	const slug = slugify(options.title) || id;
	const start = startingPoint(options.kind);
	const alone = start.mayPublishAlone && options.secondReview === false;
	const statements = [
		stmt(
			db,
			`INSERT INTO collection (id, slug, prefix, title, summary, kind, features, second_review, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			[id, slug, prefix, options.title, options.summary ?? '', start.key, JSON.stringify(start.features), alone ? 0 : 1, now]
		),
		stmt(
			db,
			`INSERT INTO agreement (id, collection_id, version, body, body_hash, created_by, created_at)
			 VALUES (?, ?, 1, ?, ?, ?, ?)`,
			[newId(), id, DEFAULT_AGREEMENT, await sha256Hex(DEFAULT_AGREEMENT), options.createdBy, now]
		)
	];
	if (options.stewardId) {
		statements.push(
			stmt(db, `INSERT INTO collection_role (collection_id, member_id, role, added_at) VALUES (?, ?, 'steward', ?)`, [
				id,
				options.stewardId,
				now
			])
		);
	}
	return { id, slug, prefix, kind: start.key, alone, statements };
}

export async function collectionBySlug(db: D1Database, slug: string): Promise<CollectionRow> {
	const row = await one<CollectionRow>(db, 'SELECT * FROM collection WHERE slug = ?', [slug]);
	if (!row) error(404, 'We could not find that.');
	return row;
}
