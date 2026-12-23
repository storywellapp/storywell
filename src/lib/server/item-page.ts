import type { CollectionRow } from './collections.ts';
import type { ItemRow } from './items.ts';
import { showsInViewer } from './iiif.ts';
import { publicFiles } from './public-files.ts';
import { creditLine } from '../shared/cite.ts';
import { exactDate } from '../shared/describe.ts';
import { isLicense, rightsUri } from '../shared/vocab.ts';

/** schema.org words for each kind. Anything else is an item in an archive, which is always true. */
const SCHEMA: Record<string, string> = {
	photograph: 'Photograph',
	map: 'Map',
	book: 'Book',
	article: 'Article',
	thesis: 'Thesis',
	report: 'Report',
	letter: 'Message',
	audio: 'AudioObject',
	video: 'VideoObject'
};

export interface PublicFacts {
	/** A picture for link previews. Null when files are closed, or a note asks people to read it before looking. */
	picture: { url: string; width: number | null; height: number | null } | null;
	manifest: string | null;
	/** JSON-LD, safe to print inside a script element. */
	data: string;
}

/**
 * What a public item's page tells search engines, link previews and viewers.
 * Null unless anyone may see the record. Call it only with what the page itself
 * shows, whoever is reading: a steward's page says no more than a visitor's.
 */
export async function publicFacts(
	db: D1Database,
	item: ItemRow,
	collection: Pick<CollectionRow, 'slug' | 'title' | 'embed_sites'>,
	subjects: string[],
	origin: string,
	archive: string,
	/** Subjects with an address at the Library of Congress. */
	terms: { subject: string; uri: string }[] = []
): Promise<PublicFacts | null> {
	if (item.status !== 'published' || item.record_access !== 'public') return null;
	const files = (await publicFiles(db, [item.id])).get(item.id) ?? [];
	const large = files.find((file) => !file.thumb && file.web);
	const thumb = files.find((file) => file.thumb);
	const picture =
		item.content_note || !(large ?? thumb)
			? null
			: large
				? { url: `${origin}/file/${large.id}/${encodeURIComponent(large.name)}?size=web`, width: large.web!.width, height: large.web!.height }
				: { url: `${origin}/file/${thumb!.id}/${encodeURIComponent(thumb!.name)}`, width: thumb!.width, height: thumb!.height };
	const url = `${origin}/i/${item.accession}`;
	const date = exactDate(item.date_text);
	const data = {
		'@context': 'https://schema.org',
		'@type': SCHEMA[item.kind] ? [SCHEMA[item.kind], 'ArchiveComponent'] : ['CreativeWork', 'ArchiveComponent'],
		'@id': url,
		url,
		name: item.title,
		identifier: item.accession,
		description: item.summary || undefined,
		// Text and not a Person, because nobody has said whether it is a person or an organization.
		creator: item.creator || undefined,
		publisher: item.publisher || undefined,
		dateCreated: date ?? undefined,
		locationCreated: item.place ? { '@type': 'Place', name: item.place } : undefined,
		keywords: subjects.length ? subjects : undefined,
		about: terms.length ? terms.map((term) => ({ '@type': 'DefinedTerm', name: term.subject, sameAs: term.uri })) : undefined,
		usageInfo: rightsUri(item.rights),
		license: isLicense(item.rights) ? rightsUri(item.rights) : undefined,
		copyrightHolder: item.rights_holder || undefined,
		creditText: creditLine({ creator: item.creator, rights_holder: item.rights_holder, collection: collection.title, archive }),
		image: picture?.url,
		holdingArchive: { '@type': 'ArchiveOrganization', name: archive, url: `${origin}/` },
		isPartOf: { '@type': 'Collection', name: collection.title, url: `${origin}/c/${collection.slug}` }
	};
	return {
		picture,
		manifest: showsInViewer(collection.embed_sites, files) ? `${origin}/iiif/${item.accession}/manifest.json` : null,
		data: JSON.stringify(data).replaceAll('<', '\\u003c')
	};
}
