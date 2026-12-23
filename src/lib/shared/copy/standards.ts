import { dcmiType, exactDate } from '../describe.ts';
import { dublinCoreCsv, toDublinCore } from '../dublin-core.js';
import { buildEad } from '../ead.js';
import { linkChoice, type LinkKind } from '../links.ts';
import { seriesSlug } from '../series.ts';
import { ACCESS_LABEL, kindLabel, rightsLabel } from '../vocab.ts';
import { allFiles, rows, type Copy, type Row } from './tables.ts';
import { group, type Text } from './texts.ts';

const say = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** The links of each item, read from its own side. */
export function linksOf(copy: Copy): Map<string, { label: string; dc: string; other: Row }[]> {
	const items = new Map(rows(copy, 'items').map((item) => [item.id, item]));
	const out = new Map<string, { label: string; dc: string; other: Row }[]>();
	for (const link of rows(copy, 'links')) {
		for (const [here, there, back] of [[link.item_id, link.other_id, false], [link.other_id, link.item_id, true]] as const) {
			const other = items.get(there);
			if (!other || !items.has(here)) continue;
			const { label, dc } = linkChoice(link.kind as LinkKind, back);
			out.set(say(here), [...(out.get(say(here)) ?? []), { label, dc, other }]);
		}
	}
	return out;
}

/**
 * The same catalog in the two forms other archives read: Dublin Core, one row
 * for each item, and the guide as EAD. A field the stewards keep private is in
 * neither, because these are the files most likely to be passed on.
 */
export function standardTexts(copy: Copy): Text[] {
	const everything = copy.scope === 'everything';
	const items = rows(copy, 'items').filter((item) => item.status !== 'withdrawn');
	const subjects = group(rows(copy, 'subjects'), 'item_id');
	const fields = new Map(rows(copy, 'fields').filter((field) => field.shown).map((field) => [field.id, field]));
	const values = group(rows(copy, 'item_fields'), 'item_id');
	const files = group(allFiles(copy).filter((file) => file.role === 'original'), 'item_id');
	const links = linksOf(copy);
	const address = say(copy.site?.address);
	const title = say(copy.collection.title);
	/** Says who may see a thing that is not open to everyone, so that it is not passed on by mistake. */
	const kept = (item: Row) => {
		if (!everything) return '';
		if (item.status !== 'published') return 'Not published';
		return item.record_access === 'public' ? '' : `Seen by: ${say(ACCESS_LABEL[say(item.record_access)]).toLowerCase()}`;
	};
	const facts = (id: string) =>
		(values.get(id) ?? []).flatMap((row) => {
			const field = fields.get(row.field_id as string);
			return field ? [{ label: say(field.label), value: say(row.value), standard: say(field.standard) }] : [];
		});

	const out: Text[] = [];
	if (items.length) {
		out.push({
			path: 'catalog/dublin-core.csv',
			text: dublinCoreCsv(
				items.map((item) => {
					const id = say(item.id);
					const formats = [...new Set((files.get(id) ?? []).map((file) => say(file.mime)))];
					return toDublinCore(item as never, {
						url: `${address}/i/${item.accession}`,
						collection: title,
						type: dcmiType(say(item.kind), formats) ?? undefined,
						kind: kindLabel(say(item.kind)),
						subjects: (subjects.get(id) ?? []).map((row) => say(row.subject)),
						formats,
						facts: [...facts(id), ...(kept(item) ? [{ label: 'Access', value: kept(item), standard: 'access_note' }] : [])],
						links: (links.get(id) ?? []).map((link) => ({ dc: link.dc, url: `${address}/i/${link.other.accession}` }))
					});
				})
			)
		});
	}

	const guide = rows(copy, 'guides')[0];
	if (guide) {
		const plain = (item: Row) => {
			const own = Object.fromEntries(facts(say(item.id)).filter((fact) => fact.standard).map((fact) => [fact.standard, fact.value]));
			return {
				number: say(item.local_id) || say(item.accession),
				title: say(item.title),
				date: exactDate(say(item.date_text))?.replace('/', '-') ?? say(item.date_text),
				creator: say(item.creator),
				extent: own.extent,
				dimensions: own.dimensions,
				medium: own.medium,
				language: say(item.language),
				description: say(item.summary),
				access: [own.access_note, kept(item)].filter(Boolean).join('. '),
				use: [rightsLabel(say(item.rights)), say(item.rights_note)].filter(Boolean).join('. '),
				url: `${address}/i/${item.accession}`
			};
		};
		const series = new Map(rows(copy, 'series_notes').map((note) => [say(note.slug), { name: say(note.name), description: say(note.description), dates: say(note.dates), extent: say(note.extent), items: [] as Row[] }]));
		const loose: Row[] = [];
		for (const item of items) {
			if (!item.series) loose.push(item);
			else {
				const slug = seriesSlug(say(item.series));
				if (!series.has(slug)) series.set(slug, { name: say(item.series), description: '', dates: '', extent: '', items: [] });
				series.get(slug)!.items.push(item);
			}
		}
		out.push({
			path: 'catalog/guide-ead.xml',
			text: buildEad({
				guide,
				collection: { title, prefix: say(copy.collection.prefix), summary: say(copy.collection.summary), usual_language: say(copy.collection.usual_language) },
				archive: say(copy.site?.name),
				url: `${address}/c/${copy.collection.slug}/guide`,
				made: copy.exported_at.slice(0, 10),
				series: [...series.values()].map((one) => ({ ...one, items: one.items.map(plain) })),
				items: loose.map(plain)
			})
		});
	}
	return out;
}
