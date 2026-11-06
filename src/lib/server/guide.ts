import type { Viewer } from './access.ts';
import { one } from './db.ts';

export interface Step {
	key: string;
	title: string;
	why: string;
	href: string;
	done: boolean;
}

/**
 * The first things a new collection needs, worked out from what is already
 * there, so nobody has to tick a box to say they did something.
 */
export async function gettingStarted(db: D1Database, viewer: Viewer, collectionId: string): Promise<Step[]> {
	const row = await one<{
		statement: string;
		language_note: string;
		charter: number;
		agreement: number;
		stewards: number;
		passkeys: number;
		items: number;
		copies: number;
	}>(
		db,
		`SELECT collection.statement, collection.language_note,
			(collection.answers_to != '' OR collection.decides != '') AS charter,
			(SELECT COUNT(*) FROM agreement WHERE agreement.collection_id = collection.id AND agreement.version > 1) AS agreement,
			(SELECT COUNT(*) FROM collection_role WHERE collection_role.collection_id = collection.id AND role = 'steward') AS stewards,
			(SELECT COUNT(*) FROM passkey WHERE passkey.member_id = ?) AS passkeys,
			(SELECT COUNT(*) FROM item WHERE item.collection_id = collection.id) AS items,
			(SELECT COUNT(*) FROM safekeeping_copy WHERE safekeeping_copy.collection_id = collection.id) AS copies
		 FROM collection WHERE collection.id = ?`,
		[viewer.memberId, collectionId]
	);
	if (!row) return [];
	return [
		{
			key: 'charter',
			title: 'Say who the stewards answer to',
			why: 'Write down who this collection serves, what it collects, and how you decide. It appears on the public About page.',
			href: '/desk/settings#charter',
			done: row.charter > 0
		},
		{
			key: 'statement',
			title: 'Describe the collection',
			why: 'A few sentences on what this is and why it exists.',
			href: '/desk/settings#collection',
			done: row.statement.trim() !== ''
		},
		{
			key: 'language',
			title: 'Write a note on language',
			why: 'Old records use words that wound. Tell readers how you handle them.',
			href: '/desk/settings#collection',
			done: row.language_note.trim() !== ''
		},
		{
			key: 'steward',
			title: 'Invite a second steward',
			why: 'Publishing takes two people, so one person’s judgment never decides alone.',
			href: '/desk/people',
			done: row.stewards >= 2
		},
		{
			key: 'passkey',
			title: 'Add a second passkey',
			why: 'If you lose your only device, another steward has to let you back in.',
			href: '/account',
			done: row.passkeys >= 2
		},
		{
			key: 'agreement',
			title: 'Make the deposit agreement yours',
			why: 'Read the starting text, change what does not fit, and save it.',
			href: '/desk/settings#agreement',
			done: row.agreement > 0
		},
		{
			key: 'items',
			title: 'Add the first items',
			why: 'They start as private drafts. Nothing is public until two stewards agree.',
			href: '/desk/add',
			done: row.items > 0
		},
		{
			key: 'copy',
			title: 'Make the first safe copy',
			why: 'Keep a full copy somewhere else, with someone you trust.',
			href: '/desk/safekeeping',
			done: row.copies > 0
		}
	];
}
