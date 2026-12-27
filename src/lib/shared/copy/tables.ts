import type { ChosenLook } from '../looks.ts';
/**
 * What a copy of a collection is made of, table by table, in the order they can
 * be put back. The archive reads its own database with this list, and an archive
 * that takes a copy in writes with it.
 *
 * tests/copy.unit.test.ts fails when the database has a table that is in neither
 * list below, so a new feature cannot be forgotten.
 */
export interface CopyTable {
	name: string;
	/** What the copy calls it. */
	key: string;
	/** Picks this collection's rows. ?1 is the collection. */
	from: string;
	/** Read as well as the table's own columns, and not put back. */
	also?: string;
	/** Columns that stay behind: other people's contact details, and keys to the running archive. */
	leaveOut?: string[];
	/** Columns that name a member of the archive it came from. They are emptied when it is put back. */
	people?: string[];
	/** Columns that point at another table in the copy. */
	refs?: Record<string, string>;
}

const own = (name: string) => `${name} WHERE ${name}.collection_id = ?1`;
const under = (name: string, column: string, parent: string) =>
	`${name} JOIN ${parent} ON ${parent}.id = ${name}.${column} WHERE ${parent}.collection_id = ?1`;
/** The kind and size of a stored file are kept once for each fingerprint. */
const BLOB = 'blob.mime, blob.size';
const underFile = (name: string) =>
	`${name} JOIN blob ON blob.sha256 = ${name}.sha256 JOIN file ON file.id = ${name}.file_id JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1`;

/** Lists whose rows have a standing. They arrive as drafts, and get it back once everything is there. */
export const HELD_LISTS = ['people', 'findings', 'places', 'items', 'exhibits', 'stories', 'gatherings', 'tours', 'guides', 'translations'];

export const COPY_TABLES: CopyTable[] = [
	{ name: 'collection', key: 'collection', from: 'collection WHERE collection.id = ?1' },
	{ name: 'circle', key: 'circles', from: own('circle') },
	{ name: 'agreement', key: 'agreements', from: own('agreement'), people: ['created_by'] },
	{ name: 'field', key: 'fields', from: own('field'), people: ['asked_by'] },
	{ name: 'import_batch', key: 'imports', from: own('import_batch'), people: ['created_by'] },
	{
		name: 'deposit',
		key: 'deposits',
		from: own('deposit'),
		leaveOut: ['link_id', 'depositor_contact', 'purge_contact_at'],
		people: ['decided_by'],
		refs: { agreement_id: 'agreement' }
	},
	{
		name: 'permission',
		key: 'permissions',
		from: 'permission LEFT JOIN blob ON blob.sha256 = permission.letter_sha256 WHERE permission.collection_id = ?1',
		also: 'blob.mime AS letter_mime, blob.size AS letter_size',
		people: ['created_by']
	},
	{
		name: 'item',
		key: 'items',
		from: own('item'),
		people: ['created_by', 'submitted_by', 'reviewed_by', 'withdrawn_by'],
		refs: { deposit_id: 'deposit', import_id: 'import_batch', permission_id: 'permission' }
	},
	{ name: 'item_circle', key: 'item_circles', from: under('item_circle', 'item_id', 'item'), refs: { item_id: 'item', circle_id: 'circle' } },
	{ name: 'item_subject', key: 'subjects', from: under('item_subject', 'item_id', 'item'), refs: { item_id: 'item' } },
	{ name: 'item_field', key: 'item_fields', from: under('item_field', 'item_id', 'item'), refs: { item_id: 'item', field_id: 'field' } },
	{ name: 'import_names', key: 'import_names', from: under('import_names', 'item_id', 'item'), refs: { item_id: 'item', import_id: 'import_batch' } },
	{ name: 'item_link', key: 'links', from: under('item_link', 'item_id', 'item'), people: ['created_by'], refs: { item_id: 'item', other_id: 'item' } },
	{ name: 'finding_aid', key: 'guides', from: own('finding_aid'), people: ['submitted_by'] },
	{ name: 'series_note', key: 'series_notes', from: own('series_note') },
	{ name: 'harvested', key: 'harvested', from: own('harvested') },
	{
		name: 'interview',
		key: 'interviews',
		from: `interview LEFT JOIN blob ON blob.sha256 = interview.consent_sha256 JOIN item ON item.id = interview.item_id WHERE item.collection_id = ?1`,
		also: 'blob.mime AS consent_mime, blob.size AS consent_size',
		leaveOut: ['review_token_hash', 'review_link_by', 'review_link_at', 'narrator_contact', 'purge_contact_at'],
		refs: { item_id: 'item' }
	},
	{
		name: 'file',
		key: 'files',
		from: 'file JOIN blob ON blob.sha256 = file.sha256 JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1',
		also: BLOB,
		people: ['text_checked_by', 'added_by'],
		refs: { item_id: 'item' }
	},
	{ name: 'file_view', key: 'file_views', from: 'file_view JOIN file ON file.id = file_view.file_id JOIN item ON item.id = file.item_id WHERE item.collection_id = ?1', refs: { file_id: 'file' } },
	{ name: 'access_copy', key: 'access_copies', from: underFile('access_copy'), also: BLOB, people: ['created_by'], refs: { file_id: 'file' } },
	{ name: 'rendition', key: 'web_copies', from: underFile('rendition'), also: BLOB, refs: { file_id: 'file' } },
	{ name: 'passage', key: 'passages', from: under('passage', 'item_id', 'item'), refs: { item_id: 'item', file_id: 'file' } },
	{ name: 'cue', key: 'cues', from: under('cue', 'item_id', 'item'), refs: { item_id: 'item', file_id: 'file' } },
	{ name: 'voice', key: 'voices', from: under('voice', 'item_id', 'item'), people: ['created_by'], refs: { item_id: 'item', circle_id: 'circle' } },
	{ name: 'finding', key: 'findings', from: own('finding'), people: ['created_by', 'submitted_by', 'reviewed_by'] },
	{ name: 'evidence', key: 'evidence', from: under('evidence', 'finding_id', 'finding'), refs: { finding_id: 'finding', item_id: 'item' } },
	{ name: 'person', key: 'people', from: own('person'), people: ['submitted_by'], refs: { circle_id: 'circle' } },
	{ name: 'person_name', key: 'names', from: under('person_name', 'person_id', 'person'), refs: { person_id: 'person' } },
	{ name: 'mention', key: 'mentions', from: under('mention', 'person_id', 'person'), refs: { person_id: 'person', item_id: 'item' } },
	{ name: 'place', key: 'places', from: own('place'), people: ['created_by', 'submitted_by'], refs: { circle_id: 'circle' } },
	{ name: 'item_place', key: 'item_places', from: under('item_place', 'place_id', 'place'), refs: { item_id: 'item', place_id: 'place' } },
	{ name: 'story', key: 'stories', from: own('story'), people: ['created_by', 'submitted_by'], refs: { circle_id: 'circle', cover_item_id: 'item' } },
	{
		name: 'story_block',
		key: 'story_blocks',
		from: under('story_block', 'story_id', 'story'),
		refs: { story_id: 'story', item_id: 'item', place_id: 'place' }
	},
	{ name: 'tour', key: 'tours', from: own('tour'), people: ['created_by', 'submitted_by'], refs: { circle_id: 'circle' } },
	{
		name: 'tour_stop',
		key: 'tour_stops',
		from: under('tour_stop', 'tour_id', 'tour'),
		refs: { tour_id: 'tour', place_id: 'place', item_id: 'item', voice_item_id: 'item' }
	},
	{
		name: 'tour_picture',
		key: 'tour_pictures',
		from: 'tour_picture JOIN tour_stop ON tour_stop.id = tour_picture.stop_id JOIN tour ON tour.id = tour_stop.tour_id WHERE tour.collection_id = ?1',
		refs: { stop_id: 'tour_stop', item_id: 'item' }
	},
	{ name: 'street_map', key: 'street_maps', from: own('street_map'), people: ['drawn_by'], refs: { tour_id: 'tour' } },
	{ name: 'tour_route', key: 'tour_routes', from: under('tour_route', 'tour_id', 'tour'), people: ['drawn_by'], refs: { tour_id: 'tour' } },
	{ name: 'old_map', key: 'old_maps', from: own('old_map'), people: ['created_by'], refs: { tour_id: 'tour', item_id: 'item' } },
	{ name: 'exhibit', key: 'exhibits', from: own('exhibit'), people: ['created_by', 'submitted_by'], refs: { circle_id: 'circle', cover_item_id: 'item' } },
	{ name: 'exhibit_block', key: 'exhibit_blocks', from: under('exhibit_block', 'exhibit_id', 'exhibit'), refs: { exhibit_id: 'exhibit' } },
	{
		name: 'exhibit_entry',
		key: 'exhibit_entries',
		from: `exhibit_entry JOIN exhibit_block ON exhibit_block.id = exhibit_entry.block_id
			JOIN exhibit ON exhibit.id = exhibit_block.exhibit_id WHERE exhibit.collection_id = ?1`,
		refs: { block_id: 'exhibit_block', item_id: 'item', place_id: 'place' }
	},
	{
		name: 'translation',
		key: 'translations',
		from: own('translation'),
		people: ['created_by', 'submitted_by'],
		refs: { item_id: 'item', tour_id: 'tour', exhibit_id: 'exhibit', story_id: 'story', place_id: 'place' }
	},
	{ name: 'translation_part', key: 'translation_parts', from: under('translation_part', 'translation_id', 'translation'), refs: { translation_id: 'translation' } },
	{ name: 'marker', key: 'markers', from: own('marker'), people: ['created_by'] },
	{
		name: 'request',
		key: 'requests',
		from: own('request'),
		leaveOut: ['name', 'contact', 'purge_contact_at', 'answer_hash'],
		people: ['decided_by'],
		refs: { item_id: 'item' }
	},
	{ name: 'permit', key: 'permits', from: own('permit'), people: ['given_by'], refs: { item_id: 'item', request_id: 'request' } },
	{ name: 'used_in', key: 'uses', from: own('used_in'), people: ['created_by'], refs: { item_id: 'item' } },
	{ name: 'gathering', key: 'gatherings', from: own('gathering'), people: ['created_by', 'submitted_by'], refs: { circle_id: 'circle', cover_item_id: 'item' } },
	{ name: 'contribution', key: 'contributions', from: under('contribution', 'gathering_id', 'gathering'), leaveOut: ['link_id', 'receipt_hash'], refs: { gathering_id: 'gathering' } },
	{ name: 'gathering_item', key: 'gathering_items', from: under('gathering_item', 'gathering_id', 'gathering'), refs: { gathering_id: 'gathering', item_id: 'item', contribution_id: 'contribution' } },
	{
		name: 'gathering_note',
		key: 'gathering_notes',
		from: under('gathering_note', 'gathering_id', 'gathering'),
		people: ['created_by', 'submitted_by'],
		refs: { gathering_id: 'gathering', contribution_id: 'contribution' }
	},
	{ name: 'safekeeping_copy', key: 'safekeeping_copies', from: own('safekeeping_copy'), people: ['recorded_by'] },
	{ name: 'event', key: 'events', from: own('event') },
	{ name: 'earlier_event', key: 'earlier_events', from: own('earlier_event') }
];

/** Tables a copy does not hold, and why. */
export const NOT_COPIED: Record<string, string> = {
	setting: 'The name, tagline and colors go in the copy by themselves. The rest belongs to one installation.',
	wording: 'The owner’s corrections to translated pages belong to one installation, as the settings do.',
	schema_version: 'Belongs to one installation.',
	member: 'People sign in to one archive. The copy lists the names of the team.',
	passkey: 'A way to sign in to one archive.',
	session: 'A way to sign in to one archive.',
	challenge: 'A way to sign in to one archive.',
	invite: 'A way to sign in to one archive.',
	recovery_code: 'A way to sign in to one archive.',
	safe_key: 'A way to sign in to one archive.',
	safe_key_use: 'A way to sign in to one archive.',
	collection_role: 'The copy lists the names of the team.',
	circle_member: 'People sign in to one archive.',
	deposit_link: 'An open door to one archive.',
	gathering_link: 'An open door to one archive.',
	guest_link: 'An open door to one archive.',
	export_token: 'A key to one archive.',
	pending_upload: 'Work in progress.',
	upload_proof: 'Work in progress.',
	restore: 'Work in progress.',
	helper: 'Which software one installation uses.',
	helper_service: 'Holds the key to a service.',
	helper_use: 'What one installation has used.',
	helper_draft: 'Written by software and not checked. What a person has checked is in the item.',
	helper_suggestion: 'Written by software and not checked. What a person has accepted is in the item.',
	mail_service: 'Holds the password of a mailbox.',
	alert_choice: 'The email addresses of people who sign in to one archive.',
	alert_sent: 'What one installation has sent.',
	second_home: 'Holds the key to a storage account.',
	second_home_file: 'What the second home holds.',
	base_map: 'Today’s streets, which belong to OpenStreetMap. One press of a button brings them back.',
	meaning: 'Made again from the rest, by whichever model the new home has.',
	meaning_pack: 'Made again from the rest.',
	meaning_todo: 'Work in progress.',
	blob: 'Said again beside each file.',
	search: 'Made again from the rest.',
	search_data: 'Made again from the rest.',
	search_idx: 'Made again from the rest.',
	search_content: 'Made again from the rest.',
	search_docsize: 'Made again from the rest.',
	search_config: 'Made again from the rest.'
};

export type Row = Record<string, string | number | null>;

/** One collection, whole. Each list is named by a `key` above. */
export interface Copy {
	format: 'storywell-export';
	version: number;
	exported_at: string;
	/** 'everything' for the archive's own copy, 'public' for what any visitor can see. */
	scope: 'everything' | 'public';
	site: { name: string; tagline: string; accent: string; contact: string; address: string; look?: ChosenLook };
	/** Who looked after it when the copy was made. Names only. */
	team: { name: string; role: string }[];
	/** Who holds which account, written for whoever comes next. */
	accounts?: { label: string; value: string }[];
	collection: Row;
	[key: string]: unknown;
}

export const rows = (copy: Copy, key: string): Row[] => (Array.isArray(copy[key]) ? (copy[key] as Row[]) : []);

/**
 * Every stored file in a copy, in one list: the originals and small pictures,
 * then the copies made for visitors and the web, then signed consent forms and letters of permission.
 */
export function allFiles(copy: Copy): Row[] {
	const files = rows(copy, 'files').filter((file) => file.id);
	const byId = new Map(files.map((file) => [file.id, file]));
	const extra = (row: Row, role: string, name: string): Row => ({ sha256: row.sha256, name, file_id: row.file_id, item_id: byId.get(row.file_id)?.item_id ?? null, mime: row.mime, size: row.size, role });
	return [
		...files,
		...rows(copy, 'access_copies').map((row) => extra(row, 'access_copy', String(row.name))),
		...rows(copy, 'web_copies').map((row) =>
			extra(row, 'web_copy', `${String(byId.get(row.file_id)?.name ?? 'picture').replace(/\.[a-z0-9]{1,5}$/i, '')}.${row.mime === 'image/webp' ? 'webp' : 'jpg'}`)
		),
		...rows(copy, 'interviews')
			.filter((row) => row.consent_sha256)
			.map((row): Row => ({ sha256: row.consent_sha256, name: 'consent', file_id: null, item_id: row.item_id, mime: row.consent_mime, size: row.consent_size, role: 'consent' })),
		...rows(copy, 'permissions')
			.filter((row) => row.letter_sha256)
			.map((row): Row => ({ sha256: row.letter_sha256, name: `${row.owner}, ${row.letter_name || 'letter'}`, file_id: null, item_id: null, mime: row.letter_mime, size: row.letter_size, role: 'letter' }))
	];
}
