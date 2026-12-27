import type { Viewer } from './access.ts';
import { readAccounts } from './accounts.ts';
import { all, one } from './db.ts';
import { safeKeyOf } from './safe-key.ts';
import { homeFor } from './second-home.ts';
import { missingAccounts } from '../shared/accounts.ts';

const DAY = 24 * 60 * 60 * 1000;
/** How old a copy on a drive may be. */
export const FRESH_DAYS = 100;

export interface Check {
	key: 'people' | 'wayin' | 'copy' | 'nightly' | 'key' | 'accounts' | 'files';
	done: boolean;
	title: string;
	/** What is so now, or what is missing. */
	note: string;
	href: string;
	action: string;
}

/**
 * The answer to "could we lose this?", as a short list. Each line is something a
 * real archive has been lost over.
 */
export async function safekeepingChecks(db: D1Database, viewer: Viewer, collectionId: string) {
	const now = Date.now();
	const [stewards, stuck, copy, home, key, accounts, blobs] = await Promise.all([
		one<{ n: number }>(
			db,
			`SELECT COUNT(*) AS n FROM collection_role JOIN member ON member.id = collection_role.member_id
			 WHERE collection_id = ? AND role = 'steward' AND member.disabled_at IS NULL AND EXISTS (SELECT 1 FROM passkey WHERE passkey.member_id = member.id)`,
			[collectionId]
		),
		all<{ name: string }>(
			db,
			`SELECT member.name FROM collection_role JOIN member ON member.id = collection_role.member_id
			 WHERE collection_id = ? AND role = 'steward' AND member.disabled_at IS NULL
			 AND (SELECT COUNT(*) FROM passkey WHERE passkey.member_id = member.id) < 2
			 AND NOT EXISTS (SELECT 1 FROM recovery_code WHERE recovery_code.member_id = member.id AND used_at IS NULL) ORDER BY member.name`,
			[collectionId]
		),
		one<{ made_at: number; location: string }>(db, 'SELECT made_at, location FROM safekeeping_copy WHERE collection_id = ? ORDER BY made_at DESC LIMIT 1', [collectionId]),
		homeFor(db, collectionId),
		safeKeyOf(db, collectionId),
		readAccounts(db),
		one<{ files: number; bytes: number; sound: number; failed: number; unread: number }>(
			db,
			`SELECT COUNT(*) AS files, COALESCE(SUM(size), 0) AS bytes, COALESCE(SUM(verified_ok = 1), 0) AS sound,
				COALESCE(SUM(verified_ok = 0), 0) AS failed, COALESCE(SUM(verified_at IS NULL AND tried_at < ?2), 0) AS unread
			 FROM blob WHERE sha256 IN (
				SELECT file.sha256 FROM file JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1
				UNION SELECT rendition.sha256 FROM rendition JOIN file ON file.id = rendition.file_id JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1
				UNION SELECT access_copy.sha256 FROM access_copy JOIN file ON file.id = access_copy.file_id JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1
				UNION SELECT interview.consent_sha256 FROM interview JOIN item ON item.id = interview.item_id WHERE item.collection_id = ?1
				UNION SELECT letter_sha256 FROM permission WHERE collection_id = ?1)`,
			[collectionId, now - DAY]
		)
	]);
	const people = stewards?.n ?? 0;
	const fresh = copy !== null && copy.made_at > now - FRESH_DAYS * DAY;
	const homeWorks = home !== null && !home.problem && home.whole_at !== null && home.whole_at > now - 3 * DAY;
	const missing = missingAccounts(accounts);
	const read = (accounts.checked_at ?? 0) > now - 365 * DAY;
	const failed = blobs?.failed ?? 0;
	const checks: Check[] = [
		{
			key: 'people',
			done: people >= 2,
			title: 'Two stewards can sign in',
			note: people >= 2 ? `${people} people can.` : 'You are the only one. If you lose your devices or move on, nobody else can look after it.',
			href: '/desk/people',
			action: 'Invite someone'
		},
		{
			key: 'wayin',
			done: stuck.length === 0,
			title: 'Each of them has a second way in',
			note: stuck.length ? `${stuck.map((one) => one.name).join(', ')} ${stuck.length === 1 ? 'has' : 'have'} one passkey and no recovery code.` : 'A second passkey, or a recovery code.',
			href: '/account',
			action: 'Your account'
		},
		{
			key: 'copy',
			done: fresh,
			title: 'There is a copy on a drive or a computer',
			note: copy ? `The last one is in “${copy.location}”${fresh ? '.' : ', and is more than three months old.'}` : 'None has been written down yet.',
			href: '#copy',
			action: 'Make a copy'
		},
		{
			key: 'nightly',
			done: homeWorks,
			title: 'A second copy is kept up to date every night',
			note: !home
				? 'At another company, in an account your organization owns.'
				: home.problem || (homeWorks ? 'It is up to date.' : home.whole_at ? 'It has not been up to date for some days.' : `Being filled: ${home.files_done} of ${home.files_total} files.`),
			href: '/desk/safekeeping/nightly',
			action: home ? 'Look at it' : 'Set it up'
		},
		{
			key: 'key',
			done: key !== null,
			title: 'The safe key is on paper',
			note: key ? `${key.kept_where ? `It is in “${key.kept_where}”.` : 'It was made, and nobody wrote down where it is.'}` : 'A code that lets your organization back in when everyone who could sign in has gone.',
			href: '/desk/safekeeping/key',
			action: key ? 'Look at it' : 'Make one'
		},
		{
			key: 'accounts',
			done: missing.length === 0 && read,
			title: 'The accounts are written down',
			note: missing.length ? `Not filled in yet: ${missing.map((field) => field.label.toLowerCase()).join(', ')}.` : read ? 'Who pays, whose card it is, and where the web address was bought.' : 'Nobody has looked at it for a year.',
			href: '/desk/safekeeping/accounts',
			action: 'Open the sheet'
		},
		{
			key: 'files',
			done: failed === 0,
			title: 'The files are sound',
			note: failed ? `${failed} no longer ${failed === 1 ? 'matches its' : 'match their'} fingerprint. Restore ${failed === 1 ? 'it' : 'them'} from a copy.` : 'They are read again and compared with their fingerprints, a few every day.',
			href: '#files',
			action: 'Look at them'
		}
	];
	return { checks, home, key, files: { files: 0, bytes: 0, sound: 0, failed: 0, unread: 0, ...blobs } };
}
