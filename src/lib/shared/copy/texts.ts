import { linkChoice, type LinkKind } from '../links.ts';
import { kindLabel, rightsLabel, ACCESS_LABEL } from '../vocab.ts';
import { ROLE_LABEL } from './names.ts';
import { rows, type Copy, type Row } from './tables.ts';

/** A file the copy writes itself, beside the archive's own files. */
export interface Text {
	path: string;
	text: string;
}

export type Placed = Row & { path: string };

export function csv(columns: string[], lines: unknown[][]): string {
	const cell = (value: unknown) => {
		const text = value === null || value === undefined ? '' : String(value);
		// A leading =, +, - or @ runs as a formula when a spreadsheet opens the file.
		const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
		return `"${safe.replaceAll('"', '""')}"`;
	};
	// The mark at the start makes Excel read accents and other alphabets correctly.
	return `\ufeff${[columns, ...lines].map((line) => line.map(cell).join(',')).join('\r\n')}\r\n`;
}

const STATUS: Record<string, string> = { draft: 'Draft', review: 'Waiting for review', published: 'Published', withdrawn: 'Taken down', approved: 'Published' };
export const statusLabel = (value: unknown) => STATUS[String(value)] ?? String(value ?? '');

export const clock = (ms: number): string => {
	const seconds = Math.floor(ms / 1000);
	const hours = Math.floor(seconds / 3600);
	const rest = `${String(Math.floor((seconds % 3600) / 60)).padStart(hours ? 2 : 1, '0')}:${String(seconds % 60).padStart(2, '0')}`;
	return hours ? `${hours}:${rest}` : rest;
};

export function group(list: Row[], column: string): Map<string, Row[]> {
	const out = new Map<string, Row[]>();
	for (const row of list) {
		const key = String(row[column] ?? '');
		const found = out.get(key);
		if (found) found.push(row);
		else out.set(key, [row]);
	}
	return out;
}

const day = (at: unknown) => (typeof at === 'number' ? new Date(at).toISOString().slice(0, 10) : '');

/** Machine-written words that nobody has read yet must say so wherever they go. */
export const uncheckedLine = (file: Row | undefined): boolean => Boolean(file && file.text_source === 'machine' && !file.text_checked_at);
export const uncheckedPage = (page: Row, file: Row | undefined): boolean => page.source === 'machine' && !file?.text_checked_at;

/** The catalog as spreadsheets and plain text, which will open when nothing else here does. */
export function catalogTexts(copy: Copy, files: Placed[]): Text[] {
	const items = rows(copy, 'items');
	const byId = new Map(items.map((item) => [item.id, item]));
	const subjects = group(rows(copy, 'subjects'), 'item_id');
	const fields = rows(copy, 'fields').toSorted((a, b) => Number(a.sort) - Number(b.sort));
	const values = group(rows(copy, 'item_fields'), 'item_id');
	const number = (id: unknown) => byId.get(id as string)?.accession ?? '';
	const everything = copy.scope === 'everything';

	const out: Text[] = [
		{ path: 'catalog/storywell-export.json', text: JSON.stringify(copy) },
		{
			path: 'catalog/items.csv',
			text: csv(
				[
					'Number', 'Your number', 'Title', 'Title as first written', 'Kind', 'Date', 'Made by', 'Published by', 'Place', 'Language', 'Series', 'Subjects',
					'Summary', 'Description', 'Source', 'Source link', 'Rights', 'Rights holder', 'Rights note', 'Read this first',
					...(everything ? ['Status', 'Who can see the record', 'Who can open the files', 'Closed until', 'Added', 'Last changed'] : []),
					...fields.map((field) => String(field.label))
				],
				items.map((item) => [
					item.accession, item.local_id, item.title, item.title_as_found, kindLabel(String(item.kind)), item.date_text, item.creator, item.publisher, item.place, item.language, item.series,
					(subjects.get(String(item.id)) ?? []).map((row) => row.subject).join('; '),
					item.summary, item.description, item.source, item.source_url, rightsLabel(String(item.rights)), item.rights_holder, item.rights_note, item.content_note,
					...(everything
						? [statusLabel(item.status), ACCESS_LABEL[String(item.record_access)], ACCESS_LABEL[String(item.file_access)], day(item.sealed_until), day(item.created_at), day(item.updated_at)]
						: []),
					...fields.map((field) => (values.get(String(item.id)) ?? []).find((row) => row.field_id === field.id)?.value ?? '')
				])
			)
		},
		{
			path: 'catalog/files.csv',
			text: csv(
				['item', 'title', 'name', 'what', 'saved_as', 'type', 'bytes', 'pages', 'sha256'],
				files.map((file) => [number(file.item_id), byId.get(file.item_id)?.title, file.name, ROLE_LABEL[String(file.role)] ?? file.role, file.path, file.mime, file.size, file.pages, file.sha256])
			)
		}
	];
	const table = (path: string, columns: string[], lines: unknown[][]) => {
		if (lines.length) out.push({ path, text: csv(columns, lines) });
	};

	const names = group(rows(copy, 'names'), 'person_id');
	table(
		'catalog/people.csv',
		['Name', 'Other names', 'Born', 'Died', 'About', 'Named in', ...(everything ? ['Living', 'Status', 'Who can see it'] : [])],
		rows(copy, 'people').map((person) => [
			person.name,
			(names.get(String(person.id)) ?? []).map((row) => row.name).filter((name) => name !== person.name).join('; '),
			person.born, person.died, person.summary,
			[...new Set(rows(copy, 'mentions').filter((row) => row.person_id === person.id).map((row) => number(row.item_id)))].join('; '),
			...(everything ? [person.living ? 'yes' : 'no', statusLabel(person.status), ACCESS_LABEL[String(person.access)]] : [])
		])
	);
	table(
		'catalog/links.csv',
		['Item', 'Title', 'How', 'Other item', 'Other title'],
		rows(copy, 'links').map((link) => [number(link.item_id), byId.get(link.item_id)?.title, linkChoice(link.kind as LinkKind, false).label, number(link.other_id), byId.get(link.other_id)?.title])
	);
	const evidence = group(rows(copy, 'evidence'), 'finding_id');
	table(
		'catalog/findings.csv',
		['Finding', 'How certain', 'Note', 'Evidence', ...(everything ? ['Status'] : [])],
		rows(copy, 'findings').map((finding) => [
			finding.statement, finding.certainty, finding.note,
			(evidence.get(String(finding.id)) ?? []).map((row) => `${row.support}: ${number(row.item_id)}${row.page ? `, page ${row.page}` : ''}${row.quote ? `, "${row.quote}"` : ''}`).join('\n'),
			...(everything ? [statusLabel(finding.status)] : [])
		])
	);
	table(
		'catalog/places.csv',
		['Place', 'Latitude', 'Longitude', 'About', ...(everything ? ['How exact on the public map', 'Status'] : [])],
		rows(copy, 'places').map((place) => [place.name, place.lat, place.lng, place.summary, ...(everything ? [place.precision, statusLabel(place.status)] : [])])
	);
	// One line for each thing written in each of the organization's own fields.
	table(
		'catalog/own-fields.csv',
		['item', 'field', 'visitors_can_see', 'value'],
		rows(copy, 'item_fields').map((row) => {
			const field = fields.find((one) => one.id === row.field_id);
			return [number(row.item_id), field?.label, field?.shown ? 'yes' : 'no', row.value];
		})
	);
	const history = [...rows(copy, 'earlier_events'), ...rows(copy, 'events')];
	if (history.length) {
		out.push({ path: 'catalog/history.jsonl', text: history.map((event) => JSON.stringify(event)).join('\n') + '\n' });
		table(
			'catalog/history.csv',
			['When', 'Who', 'What', 'Detail'],
			history.map((event) => [typeof event.at === 'number' ? new Date(event.at).toISOString() : '', event.actor_name, String(event.action).replace('.', ': ').replaceAll('_', ' '), event.detail])
		);
	}

	const cues = group(rows(copy, 'cues'), 'item_id');
	const passages = group(rows(copy, 'passages'), 'item_id');
	const fileById = new Map(files.filter((file) => file.id).map((file) => [file.id, file]));
	const DRAFT = 'Written by software. Nobody had checked it when this copy was made.\n\n';
	for (const item of items) {
		const said = cues.get(String(item.id)) ?? [];
		if (said.length) {
			const lines = said
				.toSorted((a, b) => Number(a.start_ms) - Number(b.start_ms))
				.map((cue) => {
					if (!cue.body && cue.restricted) return `[${clock(Number(cue.start_ms))}] (A part kept private)`;
					return `[${clock(Number(cue.start_ms))}]${cue.restricted ? ' (private)' : ''} ${cue.speaker ? `${cue.speaker}: ` : ''}${cue.body}`;
				});
			const draft = said.some((cue) => uncheckedLine(fileById.get(cue.file_id)));
			out.push({ path: `text/${item.accession} transcript.txt`, text: `${item.accession}. ${item.title}\n\n${draft ? DRAFT : ''}${lines.join('\n')}\n` });
		}
		const read = passages.get(String(item.id)) ?? [];
		if (read.length) {
			const several = new Set(read.map((row) => row.file_id)).size > 1;
			const pages = read
				.toSorted((a, b) => Number(fileById.get(a.file_id)?.sort ?? 0) - Number(fileById.get(b.file_id)?.sort ?? 0) || Number(a.page) - Number(b.page))
				.map((row) => {
					const file = fileById.get(row.file_id);
					return `--- ${several && file ? `${file.name}, ` : ''}page ${row.page} ---\n${row.body}`;
				});
			const draft = read.some((row) => uncheckedPage(row, fileById.get(row.file_id)));
			out.push({ path: `text/${item.accession}.txt`, text: `${item.accession}. ${item.title}\n\n${draft ? DRAFT : ''}${pages.join('\n\n')}\n` });
		}
	}
	return out;
}
