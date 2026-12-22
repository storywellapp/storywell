// The works hung on the website. What each label says comes from the catalogue
// records in samples/atlanta-1900/records.json; this file adds only the size
// each one is hung at, in centimeters.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SAMPLES = join(dirname(fileURLToPath(import.meta.url)), '..', 'samples', 'atlanta-1900');
const catalogue = new Map(JSON.parse(readFileSync(join(SAMPLES, 'records.json'), 'utf8')).map((record) => [record.slug, record]));

// The charts are 71 by 56 cm in the catalogue, and one photograph has a size
// there too. The rest have none, so those are measured from the Library's scans
// of the prints (300 dots to the inch) or, for scans of copy negatives, hung at
// about the size of the others.
const CHART = [56, 71];
const HUNG_AT = {
	'summit-avenue-ensemble': [23.7, 19.3],
	'nine-women-atlanta-university': [23.2, 19.6],
	'group-on-steps-atlanta-university': [22.9, 18.6],
	'band-on-steps': [23.4, 19.4],
	'lawyers-home-atlanta': [23.3, 19.2],
	'morris-brown-baseball': [25.3, 20.3],
	'first-congregational-church': [23.5, 18.6],
	'mcdougald-drug-store': [23.5, 18.3],
	'howard-family-carriage': [23.5, 18.4],
	'askew-self-portrait': [14, 20.6],
	'reverend-proctor': [14, 20.5],
	'bazoline-usher': [13.6, 19.5],
	'askew-daughter': [20, 13.8],
	'du-bois-article-1900-p576': [17, 23.4],
	'du-bois-article-1900-p577': [17, 23.4]
};
const RECORDED = { 'morris-brown-baseball': '20.3 × 25.3 cm' };

/** One work, ready to hang. The article has two pages, so `page` says which. */
export function work(slug, page = 0) {
	const record = catalogue.get(slug);
	if (!record) throw new Error(`There is no record called ${slug}.`);
	const file = record.files?.[page];
	const name = file?.name.replace(/\.jpg$/, '');
	const chart = record.kind === 'chart';
	return {
		slug,
		name,
		px: file?.width && [file.width, file.height],
		cm: chart ? CHART : HUNG_AT[name],
		number: record.call_number,
		// A chart keeps the exact title lettered on it. The catalogue's series name comes off the front.
		title: chart ? record.title_as_found.replace(/^\[[^\]]*\]\s*/, '').replace(/\.$/, '') : record.title,
		maker: record.creator,
		date: record.date_text,
		medium: chart ? 'Ink and watercolor on board' : record.kind === 'photograph' ? 'Photograph, silver print' : '',
		size: chart ? '71 × 56 cm' : (RECORDED[slug] ?? ''),
		held: record.held_by.split(',')[0],
		link: record.source_url,
		alt: record.alt || record.description
	};
}
