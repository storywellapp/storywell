// What the invented Harbor Street families do now: evenings around the old papers,
// a round of the houses, and what came of it. It is written apart from the other
// sample records, so that it can be added to an archive that has them already.

const q = (value) => (value === null || value === undefined ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replaceAll("'", "''")}'`);

const SERIES = 'Kitchen table nights';
const GATHERINGS = [
	{
		slug: 'the-names-in-the-wage-book',
		title: 'The names in the wage book',
		kind: 'study',
		date: ['September 10, 2026', 20260910],
		place: 'Bethel Church hall, Alder Falls',
		series: SERIES,
		people: 17,
		cover: 'wages',
		summary: 'We read two pages of the 1893 wage book aloud, and everyone who shares a name with somebody in it stood up.',
		body: 'Seventeen people came, and four of them had never met. We passed copies around, because the book itself is too tired to be handled.\n\nEach of us took a line, read out the name and the wage, and said what we knew. Most of us knew nothing, and that was a good place to start.',
		items: ['wages', 'letter'],
		notes: [
			['learned', 'Martha Hester’s name is spelled one way on the first page and another on the second. If you look for one spelling, you miss half of her.', { topic: 'Spelling' }],
			['question', 'Who cooked, washed and minded the children while the spinners were at work? They are not in the book, because the mill never paid them.', { topic: 'Work without wages', by: 'A great-granddaughter' }],
			['hope', 'That my grandchildren can look her up without having to ask me.', { by: 'One of us, 81' }],
			['next', 'Ask the county for the tax list of Canal Row.', { who: 'Two of us', due: 'before October', done: 'They have it from 1909 on. We can read it there on Thursdays.' }]
		]
	},
	{
		slug: 'the-strike-from-both-sides',
		title: 'The strike, from both sides',
		kind: 'study',
		date: ['October 8, 2026', 20261008],
		place: 'Bethel Church hall, Alder Falls',
		series: SERIES,
		people: 23,
		cover: 'strike',
		summary: 'The handbill, the committee’s minutes and an interview, read one after the other.',
		body: 'We began with the handbill, because everybody has seen it. Then came the minutes, which count families and flour. Then we listened to Lena Sayles, who counts people by name.\n\nThe three do not agree on everything. We wrote down where.',
		items: ['strike', 'minutes', 'interview'],
		notes: [
			['learned', 'The company closed its store to strikers in the first days. The second kitchen was the answer to that.', { topic: 'Food' }],
			['learned', 'People who say little in a meeting will read aloud when they are handed a page.', { topic: 'How we meet' }],
			['question', 'Why did nobody write down who ran the second kitchen?', { topic: 'Food', done: 'The interview of 1978 answers part of it. The list was burned, so that nobody could be blamed for taking charity.' }],
			['hope', 'A sign where number nine stood, with the names of the women who cooked there.', {}],
			['plan', 'One document a night, read aloud before anyone gives an opinion. We tried two in September, and the second one was wasted.', { topic: 'How we meet', open: true }]
		]
	},
	{
		slug: 'door-to-door-on-mill-hill',
		title: 'Door to door on Mill Hill',
		kind: 'outreach',
		date: ['November 14, 2026', 20261114],
		place: 'Mill Hill, Alder Falls',
		series: 'Bring your photographs',
		people: 9,
		cover: 'photo',
		summary: 'Nine of us knocked on sixty doors, to ask who has photographs and would let us copy them.',
		body: 'We went in pairs, one older and one younger, with a card that says who we are and what happens to a copy.\n\nTwenty-two doors opened. Eleven of them had something to show us.',
		items: ['photo'],
		notes: [
			['learned', 'Nobody wants to give a photograph away. Almost everybody will let you copy it at their own table.', { topic: 'Asking people' }],
			['question', 'What do we do with a picture when the family does not agree about it?', { topic: 'Asking people' }],
			['next', 'Find a scanner that fits in a bag.', { who: 'The Saturday group', due: 'by January' }],
			['plan', 'Knock where somebody knows one of us first. The next street opens after that.', { topic: 'Asking people' }]
		]
	}
];

/** The statements that add it. `items` maps the short names above to ids. */
export function gatheringsSql({ collection, circle, items, now }) {
	const sql = [`UPDATE collection SET features = json_set(COALESCE(NULLIF(features, ''), '{}'), '$.gatherings', json('true')) WHERE id = ${q(collection)};`];
	GATHERINGS.forEach((one, place) => {
		const gathering = `demogathering${String(place + 1).padStart(7, '0')}`;
		sql.push(`INSERT INTO gathering (id, collection_id, slug, title, kind, date_text, date_sort, place, series, people_count, summary, body, cover_item_id, access, circle_id, status, created_at, updated_at, published_at)
			VALUES (${[gathering, collection, one.slug, one.title, one.kind, ...one.date, one.place, one.series, one.people, one.summary, one.body, items[one.cover] ?? null, 'public', circle, 'published', now, now, now].map(q).join(', ')});`);
		one.items.forEach((name, sort) => sql.push(`INSERT INTO gathering_item (gathering_id, item_id, sort) VALUES (${q(gathering)}, ${q(items[name])}, ${sort});`));
		one.notes.forEach(([kind, body, more], sort) => {
			const access = more.open || !['next', 'plan'].includes(kind) ? 'open' : 'group';
			sql.push(`INSERT INTO gathering_note (id, gathering_id, kind, body, topic, said_by, access, status, who, due_on, settled_at, outcome, sort, created_at, updated_at)
				VALUES (${[`demonote${place + 1}${String(sort).padStart(11, '0')}`, gathering, kind, body, more.topic ?? '', more.by ?? '', access, 'kept', more.who ?? '', more.due ?? '', more.done ? now : null, more.done ?? '', sort, now, now].map(q).join(', ')});`);
		});
	});
	return sql;
}

/** Whose things are, for the same sample: an author who said yes, a paper that is only pointed to, and a class that used the handbill. */
export function rightsSql({ collection, items, now }) {
	return [
		`INSERT INTO permission (id, collection_id, owner, contact, covers, state, asked_on, answered_on, credit_line, created_at, updated_at)
			VALUES ('demopermission000001', ${q(collection)}, 'The author of “Bread and Looms”', 'Invented, like everyone here', 'The abstract, on this website and in exhibitions', 'given', '2026-05-02', '2026-05-11', 'Shown with the kind permission of the author', ${now}, ${now});`,
		`UPDATE item SET basis = 'permission', permission_id = 'demopermission000001', credit_line = 'Shown with the kind permission of the author' WHERE id = ${q(items.thesis)};`,
		`UPDATE item SET basis = 'elsewhere' WHERE id = ${q(items.notice)};`,
		`UPDATE item SET basis = 'free', basis_note = 'Made before 1931 in the United States.' WHERE id IN (${['wages', 'flood', 'strike', 'minutes', 'map', 'letter'].map((name) => q(items[name])).join(', ')});`,
		`INSERT INTO used_in (id, collection_id, item_id, title, by_whom, year, url, status, created_at)
			VALUES ('demousedin0000000001', ${q(collection)}, ${q(items.strike)}, 'Ten hours: a play in one act', 'Alder Falls High School, history class', '2026', '', 'published', ${now});`,
		`UPDATE collection SET use_words = ${q('Please use what you find here. Say where it came from, and spell the names as the family spells them.\n\nIf something is marked “In copyright”, write to us first. We meet on the first Sunday of the month, and answer after that.')} WHERE id = ${q(collection)} AND use_words = '';`
	];
}
