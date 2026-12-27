import type { Viewer } from './access.ts';
import { one } from './db.ts';
import { readFeatures } from '../shared/features.ts';
import { isStartingKey, type StartingKey } from '../shared/starting-points.ts';

export interface Step {
	key: string;
	title: string;
	why: string;
	href: string;
	done: boolean;
	/** Something to read first. */
	more?: { label: string; href: string };
}

/** Different people start with different things. Nothing here is required. */
const ORDER: Record<StartingKey, string[]> = {
	community: ['charter', 'statement', 'language', 'steward', 'passkey', 'agreement', 'items', 'copy'],
	group: ['statement', 'charter', 'group', 'gathering', 'steward', 'passkey', 'copy'],
	museum: ['statement', 'charter', 'fields', 'import', 'steward', 'passkey', 'exhibit', 'website', 'copy'],
	'oral-history': ['charter', 'statement', 'interview', 'fields', 'steward', 'passkey', 'copy'],
	artist: ['statement', 'work', 'fields', 'credit', 'charter', 'steward', 'passkey', 'exhibit', 'website', 'copy'],
	family: ['statement', 'items', 'charter', 'steward', 'passkey', 'copy']
};

/**
 * The first things a new collection needs, worked out from what is already
 * there, so nobody has to tick a box to say they did something.
 */
export async function gettingStarted(db: D1Database, viewer: Viewer, collectionId: string): Promise<Step[]> {
	const row = await one<{
		statement: string;
		language_note: string;
		kind: string;
		features: string;
		second_review: number;
		embed_sites: string;
		charter: number;
		agreement: number;
		stewards: number;
		passkeys: number;
		items: number;
		copies: number;
		imports: number;
		fields: number;
		interviews: number;
		in_series: number;
		credited: number;
		exhibits: number;
		circles: number;
		gatherings: number;
	}>(
		db,
		`SELECT collection.statement, collection.language_note, collection.kind, collection.features, collection.second_review, collection.embed_sites,
			(collection.answers_to != '' OR collection.decides != '') AS charter,
			(SELECT COUNT(*) FROM agreement WHERE agreement.collection_id = collection.id AND agreement.version > 1) AS agreement,
			(SELECT COUNT(*) FROM collection_role WHERE collection_role.collection_id = collection.id AND role = 'steward') AS stewards,
			(SELECT COUNT(*) FROM passkey WHERE passkey.member_id = ?) AS passkeys,
			(SELECT COUNT(*) FROM item WHERE item.collection_id = collection.id) AS items,
			(SELECT COUNT(*) FROM safekeeping_copy WHERE safekeeping_copy.collection_id = collection.id) AS copies,
			(SELECT COUNT(*) FROM import_batch WHERE import_batch.collection_id = collection.id AND undone_at IS NULL) AS imports,
			(SELECT COUNT(*) FROM field WHERE field.collection_id = collection.id) AS fields,
			(SELECT COUNT(*) FROM interview JOIN item ON item.id = interview.item_id WHERE item.collection_id = collection.id) AS interviews,
			(SELECT COUNT(*) FROM item WHERE item.collection_id = collection.id AND item.series != '') AS in_series,
			(SELECT COUNT(*) FROM item WHERE item.collection_id = collection.id AND item.rights_holder != '') AS credited,
			(SELECT COUNT(*) FROM exhibit WHERE exhibit.collection_id = collection.id) AS exhibits,
			(SELECT COUNT(*) FROM circle WHERE circle.collection_id = collection.id) AS circles,
			(SELECT COUNT(*) FROM gathering WHERE gathering.collection_id = collection.id) AS gatherings
		 FROM collection WHERE collection.id = ?`,
		[viewer.memberId, collectionId]
	);
	if (!row) return [];
	const kind = isStartingKey(row.kind) ? row.kind : 'community';
	const features = readFeatures(row.features);
	const alone = row.second_review !== 1;
	const museum = kind === 'museum';

	const steps: Record<string, Omit<Step, 'key'> & { skip?: boolean }> = {
		charter: {
			title: kind === 'artist' ? 'Say how you decide' : kind === 'family' ? 'Write down how the family decides' : 'Say who the stewards answer to',
			why: 'Write down who this collection serves, what it collects, and how you decide. It appears on the public About page. There is an example to start from.',
			href: '/desk/settings#charter',
			done: row.charter > 0
		},
		statement: {
			title: kind === 'artist' ? 'Introduce yourself and your work' : 'Describe the collection',
			why: 'A few sentences on what this is and why it exists.',
			href: '/desk/settings#collection',
			done: row.statement.trim() !== ''
		},
		language: {
			title: 'Write a note on language',
			why: 'Old records use words that wound. Tell readers how you handle them.',
			href: '/desk/settings#collection',
			done: row.language_note.trim() !== ''
		},
		steward: {
			title: 'Invite a second steward',
			why:
				kind === 'artist' || kind === 'family'
					? 'You chose to have two people agree before anything is published. If you would rather publish by yourself, you can change that in Settings.'
					: 'Publishing takes two people, so one person’s judgment never decides alone.',
			href: '/desk/people',
			done: row.stewards >= 2,
			// Someone who chose to work alone is not told to find a second person.
			skip: alone
		},
		passkey: {
			title: 'Add a second passkey',
			why:
				row.stewards >= 2
					? 'If you lose your only device, another steward has to let you back in.'
					: 'If you lose your only device, your recovery code is the only way back in.',
			href: '/account',
			done: row.passkeys >= 2
		},
		agreement: {
			title: 'Make the deposit agreement yours',
			why: 'Read the starting text, change what does not fit, and save it.',
			href: '/desk/settings#agreement',
			done: row.agreement > 0
		},
		items: {
			title: 'Add the first items',
			why: alone ? 'They start as private drafts. Nothing is public until you publish it.' : 'They start as private drafts. Nothing is public until two stewards agree.',
			href: '/desk/add',
			done: row.items > 0
		},
		work: {
			title: 'Add a first body of work',
			why: 'Choose several files at once and say what they are part of, such as Auburn Avenue, 1978-1984. Each body of work gets its own address that you can share.',
			href: '/desk/add',
			done: row.in_series > 0
		},
		credit: {
			title: 'Add a credit line',
			why: 'Write who holds the rights to a picture, in the words you want printed beside it. You can fill it in once for everything you add together.',
			href: '/desk/items',
			done: row.credited > 0
		},
		fields: {
			title: museum ? 'Choose the details your catalog keeps' : kind === 'artist' ? 'Choose the details you keep' : 'Add your project and funder',
			why: museum
				? 'Medium, dimensions, credit line and location are ready to add. You decide which ones visitors can see.'
				: kind === 'artist'
					? 'Medium, dimensions, edition and price are ready to add. A price stays private unless you say otherwise.'
					: 'Your grant may ask for a credit on every interview. Add the boxes for it once, and they appear on each item.',
			href: '/desk/settings#fields',
			done: row.fields > 0
		},
		group: {
			title: 'Make a circle for your group',
			why: 'The people in it can see what you share with the group and the public cannot. It can hold your members, or people from another organization.',
			href: '/desk/people#circles',
			done: row.circles > 0
		},
		gathering: {
			title: 'Keep a first gathering',
			why: 'Start with your last meeting. Say what happened, what people learned and what comes next, and put up a code so that others can add theirs.',
			href: '/desk/gatherings',
			done: row.gatherings > 0,
			skip: !features.gatherings
		},
		import: {
			title: 'Bring in your catalog',
			why: 'From a spreadsheet, a catalog program or a folder of pictures. You see what will be brought in first, and it all arrives as private drafts. You can also add items one at a time.',
			href: '/desk/import',
			done: row.imports > 0 || row.items > 0
		},
		interview: {
			title: 'Record a test interview',
			why: 'Interview a colleague for one minute, so that you know each step before you sit down with a narrator. You can delete it afterwards.',
			href: '/desk/interviews/new',
			more: { label: 'Read the consent steps first', href: '/desk/guide#recording-an-interview' },
			done: row.interviews > 0,
			skip: !features.interviews
		},
		exhibit: {
			title: 'Make a first exhibit',
			why: 'An exhibit puts pictures, recordings and your own words in an order, like the rooms of a show.',
			href: '/desk/exhibits',
			done: row.exhibits > 0,
			skip: !features.exhibits
		},
		website: {
			title: 'Let your website show your exhibits',
			why: 'Give the address of your own website, and an exhibit can appear on its pages. No other website can show it.',
			href: '/desk/settings#other-websites',
			done: row.embed_sites !== '[]',
			skip: !features.exhibits
		},
		copy: {
			title: 'Make the first safe copy',
			why: 'Keep a full copy somewhere else, with someone you trust.',
			href: '/desk/safekeeping',
			done: row.copies > 0
		}
	};
	return ORDER[kind].filter((key) => !steps[key].skip).map((key) => {
		const { skip: _skip, ...step } = steps[key];
		return { key, ...step };
	});
}
