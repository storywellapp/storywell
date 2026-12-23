import { rows, type Copy, type Row } from './tables.ts';
import { clock, type Placed, type Text } from './texts.ts';

/**
 * Each exhibit twice: as data with everything it names spelled out, for someone
 * who wants to rebuild it, and as one plain page that opens in any browser and
 * uses the files saved beside it.
 */
export function exhibitTexts(copy: Copy, files: Placed[]): Text[] {
	const items = new Map(rows(copy, 'items').map((item) => [item.id, item]));
	const places = new Map(rows(copy, 'places').map((place) => [place.id, place]));
	const byItem = new Map<unknown, Placed[]>();
	for (const file of files) byItem.set(file.item_id, [...(byItem.get(file.item_id) ?? []), file]);
	const fileOf = (item: Row) => {
		const own = byItem.get(item.id) ?? [];
		const showable = (file: Placed) => /^(image\/(jpeg|png|webp|gif|avif)|audio\/|video\/)/.test(String(file.mime));
		const file = own.find((one) => one.role === 'original' && showable(one)) ?? own.find((one) => one.role === 'web_copy') ?? own.find((one) => one.role === 'thumb') ?? own[0];
		return file ? { path: `../${file.path}`, mime: String(file.mime) } : null;
	};
	const used = new Set<string>();
	const sorted = (list: Row[]) => list.toSorted((a, b) => Number(a.sort) - Number(b.sort));

	return rows(copy, 'exhibits').flatMap((exhibit) => {
		const blocks = sorted(rows(copy, 'exhibit_blocks').filter((block) => block.exhibit_id === exhibit.id)).map(({ id, exhibit_id: _exhibit, sort: _sort, ...block }) => ({
			...block,
			entries: sorted(rows(copy, 'exhibit_entries').filter((entry) => entry.block_id === id)).map((entry) => {
				const item = items.get(entry.item_id);
				const place = places.get(entry.place_id);
				if (item) return { item: item.accession, title: item.title, caption: entry.caption, file: fileOf(item) };
				return { place: place?.name ?? null, lat: place?.lat ?? null, lng: place?.lng ?? null, caption: entry.caption };
			})
		})) as (Row & { entries: Entry[] })[];
		// The address comes from the archive, so it is made safe before it names a file.
		const base = String(exhibit.slug).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 80) || 'exhibit';
		let name = base;
		for (let n = 2; used.has(name); n++) name = `${base}-${n}`;
		used.add(name);
		const { title, subtitle, summary, credits, look, access, status, published_at } = exhibit;
		const cover = items.get(exhibit.cover_item_id)?.accession ?? null;
		return [
			{ path: `exhibits/${name}.json`, text: JSON.stringify({ title, subtitle, summary, credits, look, access, status, published_at, cover, blocks }, null, '\t') },
			{ path: `exhibits/${name}.html`, text: page(exhibit, blocks) }
		];
	});
}

type Entry =
	| { item: unknown; title: unknown; caption: unknown; file: { path: string; mime: string } | null }
	| { place: unknown; lat: unknown; lng: unknown; caption: unknown };

const html = (value: unknown) =>
	String(value ?? '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
const address = (path: string) => html(path.split('/').map(encodeURIComponent).join('/'));
const words = (text: unknown) => (text ? `<p>${html(text)}</p>` : '');

function shown(entry: Entry): string {
	if (!('item' in entry)) return `<li>${html(entry.place)}${entry.lat === null ? '' : ` (${html(entry.lat)}, ${html(entry.lng)})`}${entry.caption ? `. ${html(entry.caption)}` : ''}</li>`;
	const { file } = entry;
	const kind = file?.mime.slice(0, 5);
	const media = !file
		? ''
		: file.mime.startsWith('image/')
			? `<img src="${address(file.path)}" alt="${html(entry.title)}">`
			: kind === 'audio' || kind === 'video'
				? `<${kind} controls src="${address(file.path)}"></${kind}>`
				: `<a href="${address(file.path)}">Open the file</a>`;
	return `<figure>${media}<figcaption>${html(entry.item)}. ${html(entry.title)}${entry.caption ? `. ${html(entry.caption)}` : ''}</figcaption></figure>`;
}

function page(exhibit: Row, blocks: (Row & { entries: Entry[] })[]): string {
	const body = blocks.map((block) => {
		const heading = block.kind === 'section' ? `<h2>${html(block.title)}</h2>` : block.title ? `<h3>${html(block.title)}</h3>` : '';
		const text = block.kind === 'quote' ? `<blockquote>${words(block.body)}<p>${html(block.attribution)}</p></blockquote>` : words(block.body);
		const from = block.start_s === null && block.end_s === null ? '' : `<p>From ${clock(Number(block.start_s ?? 0) * 1000)}${block.end_s === null ? '' : ` to ${clock(Number(block.end_s) * 1000)}`}</p>`;
		const list = block.entries.map(shown).join('\n');
		return [heading, text, from, block.kind === 'map' ? `<ul>${list}</ul>` : list].filter(Boolean).join('\n');
	});
	return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${html(exhibit.title)}</title>
<style>body{max-width:44rem;margin:2rem auto;padding:0 1rem;font:1.1rem/1.6 Georgia,serif}p{white-space:pre-line}img,video{max-width:100%}audio{width:100%}figure{margin:2rem 0}figcaption{font-size:.9rem}</style>
<h1>${html(exhibit.title)}</h1>
${exhibit.subtitle ? `<p>${html(exhibit.subtitle)}</p>` : ''}
${words(exhibit.summary)}
${exhibit.status === 'published' && exhibit.access === 'public' ? '' : '<p><strong>This exhibit was not open to everyone when this copy was made.</strong></p>'}
${body.join('\n')}
${exhibit.credits ? `<h2>Credits</h2>${words(exhibit.credits)}` : ''}
</html>
`;
}
