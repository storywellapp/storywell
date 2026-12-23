import { phrase } from '../i18n/say.ts';
import { error } from '@sveltejs/kit';
import { one, sha256Hex } from './db.ts';

export const DEPOSIT_FILE_LIMIT = 2 * 1024 * 1024 * 1024;
/** One link can bring in this much in total, so a leaked link cannot run up a bill. */
export const DEPOSIT_LINK_LIMIT = 10 * 1024 * 1024 * 1024;

export interface DepositLink {
	id: string;
	collection_id: string;
	label: string;
	note: string;
	max_uses: number;
	uses: number;
	expires_at: number;
	revoked_at: number | null;
}

export async function findDepositLink(db: D1Database, token: string): Promise<DepositLink | null> {
	const link = await one<DepositLink>(db, 'SELECT * FROM deposit_link WHERE token_hash = ?', [await sha256Hex(token)]);
	if (!link || link.revoked_at || link.expires_at < Date.now() || link.uses >= link.max_uses) return null;
	return link;
}

export async function requireDepositLink(db: D1Database, token: string): Promise<DepositLink> {
	const link = await findDepositLink(db, token);
	if (!link) error(410, phrase('This link has ended. Ask a steward for a new one.'));
	return link;
}

export interface DepositTerms {
	show_public: boolean;
	allow_download: boolean;
	allow_search: boolean;
	allow_ai: boolean;
	/**
	 * They were told that a no covers AI services, and that software on the archive’s own computers may still be used.
	 * Until version 0.4 the question was about all AI tools, and a no given then still means all of them.
	 */
	own_computer?: boolean;
}
