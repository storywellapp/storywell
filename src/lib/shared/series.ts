/**
 * The address of a series is made from its name, so an artist can link to a body
 * of work. "Auburn Avenue, 1978-1984" and "Auburn Avenue 1978–1984" share one
 * address, so small differences in typing do not split a series in two.
 */
export function seriesSlug(name: string): string {
	const slug = name
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/['’]/g, '')
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-|-$/g, '');
	return slug || name.trim().toLowerCase();
}

export interface SeriesCount {
	slug: string;
	/** The spelling used most often. */
	name: string;
	/** Every spelling that shares the address. */
	names: string[];
	n: number;
}

/** Joins spellings that share an address. */
export function groupSeries(rows: { series: string; n: number }[]): SeriesCount[] {
	const groups = new Map<string, SeriesCount & { most: number }>();
	for (const { series, n } of rows) {
		const slug = seriesSlug(series);
		const group = groups.get(slug);
		if (!group) {
			groups.set(slug, { slug, name: series, names: [series], n, most: n });
			continue;
		}
		group.names.push(series);
		group.n += n;
		if (n > group.most) {
			group.name = series;
			group.most = n;
		}
	}
	return [...groups.values()].map(({ most: _most, ...group }) => group).sort((a, b) => a.name.localeCompare(b.name));
}
