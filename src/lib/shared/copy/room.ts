import { kindLabel, rightsLabel, rightsUri, ACCESS_LABEL, CERTAINTY, SUPPORT_LABEL } from '../vocab.ts';
import { GUIDE_PARTS, guideDefaults } from '../finding-aid.js';
import { seriesSlug } from '../series.ts';
import { basisChoice } from '../basis.ts';
import { gatheringLabel, NOTE_KINDS } from '../gatherings.ts';
import { ROLE_LABEL } from './names.ts';
import { linksOf } from './standards.ts';
import { rows, type Copy, type Row } from './tables.ts';
import { clock, group, statusLabel, uncheckedLine, uncheckedPage, type Placed } from './texts.ts';

/**
 * What the reading room shows: the same archive as the catalog, already joined
 * up, so that the page that opens it can stay small and need nothing else. The
 * page itself is in reader.ts.
 */
export interface Room {
	everything: boolean;
	made: string;
	archive: { name: string; address: string; accent: string };
	collection: { title: string; summary: string; about: [string, string][] };
	/** The guide to the collection, part by part, then its series. */
	guide: { parts: [string, string][]; series: { name: string; under: string; about: string; items: string[] }[] } | null;
	team: string[];
	accounts: [string, string][];
	items: RoomItem[];
	exhibits: RoomPiece[];
	stories: RoomPiece[];
	gatherings: RoomPiece[];
	tours: RoomPiece[];
	places: { name: string; about: string; at: string; items: string[] }[];
	people: { name: string; others: string; years: string; about: string; items: string[] }[];
	findings: { statement: string; certainty: string; note: string; evidence: { item: string; how: string; quote: string }[] }[];
}

export interface RoomFile {
	path: string;
	/** Something every browser can show, when the original is a TIFF or an iPhone picture. */
	show: string | null;
	name: string;
	what: string;
	kind: 'image' | 'audio' | 'video' | 'pdf' | 'file';
	size: number;
}

export interface RoomItem {
	number: string;
	title: string;
	kind: string;
	date: string;
	summary: string;
	description: string;
	/** Something to read before looking. */
	warning: string;
	alt: string;
	/** Who could see it when the copy was made. Empty when anyone could. */
	closed: string;
	facts: [string, string][];
	links: { label: string; number: string }[];
	files: RoomFile[];
	thumb: string | null;
	lines: { at: number; time: string; who: string; text: string; hidden: boolean }[];
	pages: { label: string; text: string }[];
	/** Software wrote the lines or pages, and nobody had read them. */
	draft: boolean;
}

export type RoomPart =
	| { kind: 'heading'; text: string }
	| { kind: 'text'; text: string }
	| { kind: 'quote'; text: string; by: string; item: string }
	/** A recording, or part of one, in seconds. */
	| { kind: 'sound'; title: string; text: string; item: string; from: number | null; to: number | null; caption: string }
	| { kind: 'items'; title: string; text: string; items: { number: string; caption: string }[] }
	| { kind: 'places'; title: string; text: string; places: { name: string; at: string; caption: string }[] };

export interface RoomPiece {
	title: string;
	under: string;
	summary: string;
	closed: string;
	credits: string;
	parts: RoomPart[];
}

const say = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** Pictures every browser shows. TIFF and HEIC are not among them. */
const SHOWN = /^image\/(jpeg|png|webp|gif|avif)$/;

const kindOf = (mime: string): RoomFile['kind'] =>
	mime.startsWith('image/') ? 'image' : mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : mime === 'application/pdf' ? 'pdf' : 'file';

const closedTo = (row: Row): string => {
	const standing = row.status === 'published' || row.status === 'approved' ? '' : `${statusLabel(row.status)}. `;
	const access = say(row.record_access ?? row.access ?? 'public');
	return `${standing}${access === 'public' ? '' : `Seen by: ${ACCESS_LABEL[access]?.toLowerCase()}.`}`.trim();
};

const point = (place: Row) => (place.lat === null || place.lat === undefined ? '' : `${place.lat}, ${place.lng}`);

const NOTE_FOR: Record<string, string> = { group: 'For the group only.', stewards: 'For stewards only.' };
/** A note with what came of it. Who does it, and for whom it is, are only in a complete copy. */
const noteText = (note: Row): string =>
	[
		say(note.body) + (note.said_by ? ` (${note.said_by})` : ''),
		note.outcome ? `${note.kind === 'question' ? 'Answer' : 'What came of it'}: ${note.outcome}` : '',
		[note.who ? `Who: ${note.who}.` : '', note.due_on ? `By: ${note.due_on}.` : '', note.settled_at && !note.outcome ? 'Done.' : '', NOTE_FOR[say(note.access)] ?? '', note.status && note.status !== 'kept' ? 'Nobody had approved it yet.' : ''].filter(Boolean).join(' ')
	]
		.filter(Boolean)
		.join('\n');

/** `base` is the way from the page to the folder that `path` counts from. */
export function roomFrom(copy: Copy, files: Placed[], base: string): Room {
	const everything = copy.scope === 'everything';
	const items = rows(copy, 'items');
	const itemById = new Map(items.map((item) => [item.id, item]));
	const number = (id: unknown) => say(itemById.get(id as string)?.accession);
	const placeById = new Map(rows(copy, 'places').map((place) => [place.id, place]));
	const subjects = group(rows(copy, 'subjects'), 'item_id');
	const fields = new Map(rows(copy, 'fields').map((field) => [field.id, field]));
	const values = group(rows(copy, 'item_fields'), 'item_id');
	const cues = group(rows(copy, 'cues'), 'item_id');
	const passages = group(rows(copy, 'passages'), 'item_id');
	const interviews = group(rows(copy, 'interviews'), 'item_id');
	const filesOf = group(files, 'item_id') as Map<string, Placed[]>;
	const people = new Map(rows(copy, 'people').map((person) => [person.id, person]));
	const mentions = group(rows(copy, 'mentions'), 'item_id');
	const links = linksOf(copy);
	const entries = group(rows(copy, 'exhibit_entries'), 'block_id');
	const permissions = new Map(rows(copy, 'permissions').map((one) => [one.id, one]));
	const brought = group(rows(copy, 'gathering_items'), 'gathering_id');
	const said = group(rows(copy, 'gathering_notes'), 'gathering_id');

	const roomItem = (item: Row): RoomItem => {
		const id = say(item.id);
		const held = filesOf.get(id) ?? [];
		const web = new Map(held.filter((file) => file.role === 'web_copy').map((file) => [file.file_id, file]));
		const originals = held.filter((file) => file.role === 'original').toSorted((a, b) => Number(a.sort) - Number(b.sort));
		const thumb = held.find((file) => file.role === 'thumb') ?? originals.find((file) => SHOWN.test(say(file.mime)));
		const interview = interviews.get(id)?.[0];
		const fileById = new Map(held.filter((file) => file.id).map((file) => [file.id, file]));
		const said = (cues.get(id) ?? []).toSorted((a, b) => Number(a.start_ms) - Number(b.start_ms));
		const read = (passages.get(id) ?? []).toSorted((a, b) => Number(fileById.get(a.file_id)?.sort ?? 0) - Number(fileById.get(b.file_id)?.sort ?? 0) || Number(a.page) - Number(b.page));
		const facts: [string, string][] = [
			['Number', say(item.accession)],
			['Your number', say(item.local_id)],
			['Date', say(item.date_text)],
			['Made by', say(item.creator)],
			['Published by', say(item.publisher)],
			['Spoken by', say(interview?.narrator)],
			['Interviewed by', say(interview?.interviewer)],
			['Recorded', [say(interview?.recorded_on), say(interview?.recorded_where)].filter(Boolean).join(', ')],
			['Place', say(item.place)],
			['Series', say(item.series)],
			['Language', say(item.language)],
			['Title as first written', say(item.title_as_found)],
			['Subjects', (subjects.get(id) ?? []).map((row) => row.subject).join('; ')],
			['People named', [...new Set((mentions.get(id) ?? []).map((row) => say(people.get(row.person_id as string)?.name)))].filter(Boolean).join('; ')],
			...(values.get(id) ?? []).map((row): [string, string] => {
				const field = fields.get(row.field_id as string);
				return [`${say(field?.label)}${everything && field && !field.shown ? ' (kept private)' : ''}`, say(row.value)];
			}),
			['Source', [say(item.source), say(item.source_url)].filter(Boolean).join(' ')],
			['Rights', `${rightsLabel(say(item.rights))}. ${rightsUri(say(item.rights))}`],
			['Rights holder', say(item.rights_holder)],
			['About the rights', say(item.rights_note)],
			['Credit it asks for', say(item.credit_line)],
			['Why it may be here', [basisChoice(say(item.basis))?.title, say(item.basis_note)].filter(Boolean).join('. ')],
			['With permission from', say(permissions.get(item.permission_id as string)?.owner)],
			['Taken down', say(item.tombstone)]
		];
		return {
			number: say(item.accession),
			title: say(item.title),
			kind: kindLabel(say(item.kind)),
			date: say(item.date_text),
			summary: say(item.summary),
			description: say(item.description),
			warning: say(item.content_note),
			alt: say(item.alt_text) || say(item.title),
			closed: everything
				? [closedTo(item), item.file_access !== item.record_access ? `Files: ${ACCESS_LABEL[say(item.file_access)]?.toLowerCase()}.` : '', Number(item.sealed_until) > Date.parse(copy.exported_at) ? `Files closed until ${new Date(Number(item.sealed_until)).toISOString().slice(0, 10)}.` : '']
						.filter(Boolean)
						.join(' ')
				: '',
			facts: facts.filter(([, value]) => value !== ''),
			links: (links.get(id) ?? []).map((link) => ({ label: link.label, number: say(link.other.accession) })),
			files: [
				...originals.map((file): RoomFile => {
					const mime = say(file.mime);
					const other = web.get(file.id);
					return { path: base + file.path, show: SHOWN.test(mime) || !mime.startsWith('image/') ? base + file.path : other ? base + other.path : null, name: say(file.name), what: say(ROLE_LABEL.original), kind: kindOf(mime), size: Number(file.size) };
				}),
				...held
					.filter((file) => file.role === 'access_copy' || file.role === 'consent')
					.map((file): RoomFile => ({ path: base + file.path, show: base + file.path, name: say(file.name), what: ROLE_LABEL[say(file.role)], kind: kindOf(say(file.mime)), size: Number(file.size) }))
			],
			thumb: thumb ? base + thumb.path : null,
			lines: said.map((cue) => ({ at: Number(cue.start_ms) / 1000, time: clock(Number(cue.start_ms)), who: say(cue.speaker), text: say(cue.body), hidden: Boolean(cue.restricted) })),
			pages: read.map((row) => {
				const file = fileById.get(row.file_id);
				return { label: `${originals.length > 1 && file ? `${say(file.name)}, ` : ''}page ${row.page}`, text: say(row.body) };
			}),
			draft: said.some((cue) => uncheckedLine(fileById.get(cue.file_id))) || read.some((row) => uncheckedPage(row, fileById.get(row.file_id)))
		};
	};

	const piece = (row: Row, parts: RoomPart[]): RoomPiece => ({
		title: say(row.title),
		under: say(row.subtitle ?? row.length_note),
		summary: say(row.summary),
		closed: everything ? closedTo(row) : '',
		credits: say(row.credits),
		parts
	});
	const sorted = (key: string, column: string, id: unknown) => rows(copy, key).filter((row) => row[column] === id).toSorted((a, b) => Number(a.sort) - Number(b.sort));
	const placed = (id: unknown, caption: string) => {
		const place = placeById.get(id as string);
		return place ? [{ name: say(place.name), at: point(place), caption }] : [];
	};
	const listed = (id: unknown, caption: string) => (number(id) ? [{ number: number(id), caption }] : []);

	const collection = copy.collection;
	const guide = rows(copy, 'guides')[0];
	const defaults = guideDefaults({ title: say(collection.title), prefix: say(collection.prefix), summary: say(collection.summary) }, say(copy.site?.name));
	const notes = new Map(rows(copy, 'series_notes').map((note) => [say(note.slug), note]));
	const inSeries = group(items.filter((item) => item.series).map((item) => ({ ...item, slug: seriesSlug(say(item.series)) })), 'slug');
	const second = (value: unknown) => (value === null || value === undefined ? null : Number(value));
	const part = (item: unknown, from: unknown, to: unknown) => ({ item: number(item), from: second(from), to: second(to) });
	return {
		guide: guide
			? {
					parts: GUIDE_PARTS.map((part): [string, string] => [part.label, say(guide[part.key]) || (defaults[part.key] ?? '')]).filter(([, value]) => value),
					series: [...new Set([...notes.keys(), ...inSeries.keys()])].sort().map((slug) => {
						const note = notes.get(slug);
						const list = inSeries.get(slug) ?? [];
						return { name: say(note?.name) || say(list[0]?.series), under: [say(note?.dates), say(note?.extent)].filter(Boolean).join('. '), about: say(note?.description), items: list.map((item) => say(item.accession)) };
					})
				}
			: null,
		everything,
		made: copy.exported_at,
		archive: { name: say(copy.site?.name), address: say(copy.site?.address), accent: /^#[0-9a-f]{6}$/i.test(say(copy.site?.accent)) ? copy.site.accent : '#a63d2f' },
		collection: {
			title: say(collection.title),
			summary: say(collection.summary),
			about: (
				[
					['What this is', say(collection.statement)],
					['A note on language', say(collection.language_note)],
					['Who the stewards answer to', say(collection.answers_to)],
					['What it collects', say(collection.collects)],
					['What it does not collect', say(collection.declines)],
					['How the stewards decide', say(collection.decides)],
					['Contact', say(copy.site?.contact)]
				] as [string, string][]
			).filter(([, value]) => value)
		},
		team: everything ? copy.team.map((person) => `${person.name}, ${person.role}`) : [],
		accounts: everything ? (copy.accounts ?? []).map((one) => [one.label, one.value]) : [],
		items: items.map(roomItem).toSorted((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true })),
		exhibits: rows(copy, 'exhibits').map((exhibit) =>
			piece(
				exhibit,
				sorted('exhibit_blocks', 'exhibit_id', exhibit.id).flatMap((block): RoomPart[] => {
					const inside = (entries.get(say(block.id)) ?? []).toSorted((a, b) => Number(a.sort) - Number(b.sort));
					const title = say(block.title);
					const from = block.start_s === null || block.start_s === undefined ? '' : `From ${clock(Number(block.start_s) * 1000)}${block.end_s === null ? '' : ` to ${clock(Number(block.end_s) * 1000)}`}. `;
					if (block.kind === 'quote') return [{ kind: 'quote', text: say(block.body), by: say(block.attribution), item: number(inside[0]?.item_id) }];
					if (block.kind === 'map') return [{ kind: 'places', title, text: say(block.body), places: inside.flatMap((one) => placed(one.place_id, say(one.caption))) }];
					if (block.kind === 'recording' && number(inside[0]?.item_id)) return [{ kind: 'sound', title, text: say(block.body), ...part(inside[0]?.item_id, block.start_s, block.end_s), caption: say(inside[0]?.caption) }];
					const head: RoomPart[] = block.kind === 'section' && title ? [{ kind: 'heading', text: title }] : [];
					const text = from + say(block.body);
					const list = inside.flatMap((one) => listed(one.item_id, say(one.caption)));
					if (list.length) return [...head, { kind: 'items', title: head.length ? '' : title, text, items: list }];
					return [...head, ...(!head.length && title ? [{ kind: 'heading', text: title } as RoomPart] : []), ...(text ? [{ kind: 'text', text } as RoomPart] : [])];
				})
			)
		),
		stories: rows(copy, 'stories').map((story) =>
			piece(
				story,
				sorted('story_blocks', 'story_id', story.id).flatMap((block): RoomPart[] => {
					if (block.kind === 'heading' || block.kind === 'text') return [{ kind: block.kind, text: say(block.body) }];
					if (block.kind === 'quote') return [{ kind: 'quote', text: say(block.body), by: say(block.attribution), item: number(block.item_id) }];
					if (block.kind === 'item') return [{ kind: 'items', title: '', text: '', items: listed(block.item_id, say(block.caption)) }];
					return [{ kind: 'places', title: '', text: '', places: placed(block.place_id, say(block.caption)) }];
				})
			)
		),
		gatherings: rows(copy, 'gatherings')
			.toSorted((a, b) => Number(b.date_sort ?? 0) - Number(a.date_sort ?? 0))
			.map((gathering) => {
				const pictures = (brought.get(say(gathering.id)) ?? []).toSorted((a, b) => Number(a.sort) - Number(b.sort)).flatMap((row) => listed(row.item_id, ''));
				const notes = (said.get(say(gathering.id)) ?? []).toSorted((a, b) => Number(a.sort) - Number(b.sort));
				const under = [gatheringLabel(say(gathering.kind)), say(gathering.date_text), say(gathering.place), gathering.people_count === null || gathering.people_count === undefined ? '' : `${gathering.people_count} people`];
				return piece({ ...gathering, subtitle: under.filter(Boolean).join(' · ') }, [
					...(gathering.body ? [{ kind: 'text', text: say(gathering.body) } as RoomPart] : []),
					...(pictures.length ? [{ kind: 'items', title: '', text: '', items: pictures } as RoomPart] : []),
					...NOTE_KINDS.flatMap((kind): RoomPart[] => {
						const these = notes.filter((note) => note.kind === kind.key);
						return these.length ? [{ kind: 'heading', text: kind.title }, ...these.map((note): RoomPart => ({ kind: 'text', text: noteText(note) }))] : [];
					})
				]);
			}),
		tours: rows(copy, 'tours').map((tour) =>
			piece(
				tour,
				sorted('tour_stops', 'tour_id', tour.id).flatMap((stop, index): RoomPart[] => {
					const place = placeById.get(stop.place_id as string);
					const heading = say(stop.title) || say(place?.name);
					const pictures = rows(copy, 'tour_pictures').filter((row) => row.stop_id === stop.id).toSorted((a, b) => Number(a.sort) - Number(b.sort));
					const shown = [...listed(stop.item_id, ''), ...pictures.flatMap((row) => listed(row.item_id, say(row.caption)))];
					return [
						{ kind: 'heading', text: `${index + 1}. ${heading}` },
						...(number(stop.voice_item_id) ? [{ kind: 'sound', title: '', text: '', ...part(stop.voice_item_id, stop.voice_start_s, stop.voice_end_s), caption: '' } as RoomPart] : []),
						...[stop.landmark, stop.body, stop.sources, stop.onward].filter(Boolean).map((text): RoomPart => ({ kind: 'text', text: say(text) })),
						...(shown.length ? [{ kind: 'items', title: '', text: '', items: shown } as RoomPart] : []),
						{ kind: 'places', title: '', text: '', places: placed(stop.place_id, '') }
					];
				})
			)
		),
		places: rows(copy, 'places').map((place) => ({
			name: say(place.name),
			about: say(place.summary),
			at: point(place),
			items: rows(copy, 'item_places').filter((row) => row.place_id === place.id).map((row) => number(row.item_id)).filter(Boolean)
		})),
		people: rows(copy, 'people')
			.map((person) => ({
				name: say(person.name),
				others: rows(copy, 'names').filter((row) => row.person_id === person.id && row.name !== person.name).map((row) => row.name).join('; '),
				years: [say(person.born), say(person.died)].filter(Boolean).join(' to '),
				about: say(person.summary),
				items: [...new Set(rows(copy, 'mentions').filter((row) => row.person_id === person.id).map((row) => number(row.item_id)))].filter(Boolean)
			}))
			.toSorted((a, b) => a.name.localeCompare(b.name)),
		findings: rows(copy, 'findings').map((finding) => ({
			statement: say(finding.statement),
			certainty: CERTAINTY.find(([key]) => key === finding.certainty)?.[1] ?? say(finding.certainty),
			note: say(finding.note),
			evidence: rows(copy, 'evidence')
				.filter((row) => row.finding_id === finding.id)
				.map((row) => ({ item: number(row.item_id), how: SUPPORT_LABEL[say(row.support)] ?? '', quote: say(row.quote) }))
		}))
	};
}
